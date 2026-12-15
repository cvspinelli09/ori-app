import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCloudflareCandidate as norm,statusClass} from './cloudflareCandidate.mjs';
import {validateCandidateRows} from './contractValidator.mjs';
import {readFileSync} from 'node:fs';
const registry=JSON.parse(readFileSync(new URL('./compiled-contracts.v1.json',import.meta.url),'utf8'));
const win={from:'2026-12-14T00:00:00Z',to:'2026-12-15T00:00:00Z',kind:'day',timeZone:'UTC'};
const base={dimensions:{clientRequestHTTPHost:'catalogo.ori.com.br',requestSource:'eyeball'},count:42,avg:{sampleInterval:1.2},sum:{edgeResponseBytes:0},quantiles:{originResponseDurationMsP50:20,originResponseDurationMsP95:75}};
const row=(d={},over={})=>({...structuredClone(base),dimensions:{...base.dimensions,...d},...over});
const volume='catalog_edge_volume';
const perf='catalog_edge_performance';
const cases=[
 [volume,{}, {requests:42,responseBytes:0}],
 ['catalog_edge_territory',{clientCountryName:'BR'},{requests:42}],
 ['catalog_edge_hourly',{datetimeHour:'2026-12-14T23:00:00Z'},{requests:42}],
 ['catalog_edge_cache',{cacheStatus:'hit'},{requests:42,responseBytes:0}],
 ['catalog_edge_technology',{clientDeviceType:'desktop',clientRequestHTTPProtocol:'HTTP/3'},{requests:42}],
 [perf,{}, {originResponseDurationMsP50:20,originResponseDurationMsP95:75}],
];
test('six candidate reports match E03 structural contracts',()=>{
 for(const [r,d,m] of cases){const out=norm(r,[row(d)],win);assert.deepEqual(out.rows,[{dimensions:d,metrics:m}]);assert.equal(validateCandidateRows(registry,'cloudflare',r,out.rows),true);assert.equal(out.activationAuthorized,false);assert.equal(out.diagnostics.scopeAttested,false);assert.equal(out.diagnostics.complete,false);}
});
test('scope fail closed: exact host and external requestSource required',()=>{
 for(const d of [{clientRequestHTTPHost:'ori.com.br'},{clientRequestHTTPHost:'catalogo.ori.com.br.example'},{requestSource:'earlyHintsCache'},{requestSource:'edgeWorkerFetch'},{requestSource:''},{requestSource:null}]) assert.throws(()=>norm(volume,[row(),row(d)],win),/SCOPE_UNPROVEN/);
});
test('actual C03 aggregate sample without requestSource is not S1',()=>{
 // Exact aggregate catalog row from C03 audit output, not a raw request.
 const sample={avg:{sampleInterval:1},count:363,dimensions:{clientRequestHTTPHost:'catalogo.ori.com.br'},sum:{edgeRequestBytes:2720424,edgeResponseBytes:11312376,visits:115}};
 assert.throws(()=>norm(volume,[sample],win),/SCOPE_UNPROVEN/);
});
test('actual C03 performance sample without requestSource is not S1',()=>{
 const sample={avg:{sampleInterval:1,originResponseDurationMs:43.990610328638496},count:363,dimensions:{clientRequestHTTPHost:'catalogo.ori.com.br'},quantiles:{originResponseDurationMsP50:20,originResponseDurationMsP95:75},ratio:{status4xx:0.162534435261708,status5xx:0.0881542699724518}};
 assert.throws(()=>norm(perf,[sample],win),/SCOPE_UNPROVEN/);
});
test('unexpected dimensions never projected into S1',()=>{
 for(const k of ['clientIP','clientRequestPath','verifiedBotCategory','securityAction','originResponseStatus'])assert.throws(()=>norm(volume,[row({[k]:'fixture'})],win),/DIMENSIONS_UNEXPECTED/);
});
test('dimension enum, UTC day and hour boundaries',()=>{
 for(const [r,d] of [['catalog_edge_territory',{clientCountryName:'Brazil'}],['catalog_edge_cache',{cacheStatus:'constructor'}],['catalog_edge_technology',{clientDeviceType:'desktop',clientRequestHTTPProtocol:'unknown'}],['catalog_edge_hourly',{datetimeHour:'2026-12-15T00:00:00Z'}],['catalog_edge_hourly',{datetimeHour:'2026-12-14T23:10:00Z'}]]) assert.throws(()=>norm(r,[row(d)],win),/DIMENSION_INVALID/);
 for(const w of [{...win,timeZone:'America/Sao_Paulo'},{...win,to:'2026-12-16T00:00:00Z'},{...win,from:'2026-12-14T01:00:00Z'},{...win,kind:'month'}])assert.throws(()=>norm(volume,[row()],w),/WINDOW_INVALID/);
});
test('sampling preserved without multiplying counts or bytes',()=>{
 const out=norm(volume,[row({}, {count:42.5,avg:{sampleInterval:2},sum:{edgeResponseBytes:100}})],win);
 assert.deepEqual(out.rows[0].metrics,{requests:42.5,responseBytes:100});assert.equal(out.diagnostics.sampleIntervals[0].sampleInterval,2);
 for(const v of [null,0,0.9,'2',Infinity])assert.throws(()=>norm(volume,[row({},{avg:{sampleInterval:v}})],win),/SAMPLING_INVALID/);
});
test('zero is not missing, unknown fields not emitted',()=>{
 const out=norm(volume,[row({}, {count:0,sum:{edgeResponseBytes:0,visits:4},secret:'fixture'})],win);
 assert.deepEqual(out.rows[0].metrics,{requests:0,responseBytes:0});assert.ok(!JSON.stringify(out).includes('secret'));assert.ok(!JSON.stringify(out).includes('visits'));
 for(const v of [null,-1,'0',Infinity,NaN,undefined])assert.throws(()=>norm(volume,[row({},{sum:{edgeResponseBytes:v}})],win),/METRIC_INVALID/);
 assert.equal(norm(volume,[],win).diagnostics.empty,true);
});
test('duplicate dimensions, cap and unknown reports rejected',()=>{
 assert.throws(()=>norm(volume,[row(),row()],win),/DUPLICATE/);assert.throws(()=>norm(volume,Array(1000).fill(row()),win),/CAP_REACHED/);assert.throws(()=>norm('security',[row()],win),/REPORT_UNKNOWN/);
});
test('quantiles preserved, never averaged or fabricated',()=>{
 assert.deepEqual(norm(perf,[row()],win).rows[0].metrics,{originResponseDurationMsP50:20,originResponseDurationMsP95:75});
 assert.throws(()=>norm(perf,[row({},{quantiles:{originResponseDurationMsP50:80,originResponseDurationMsP95:20}})],win),/QUANTILES_INVALID/);
 assert.throws(()=>norm(perf,[row({},{count:0})],win),/QUANTILES_INVALID/);
 assert.throws(()=>norm(perf,[row({},{quantiles:{originResponseDurationMsP95:75}})],win),/METRIC_INVALID/);
});
test('edge status distinct from origin and never uptime',()=>{
 assert.deepEqual(statusClass(504,0),{edgeClass:'5xx',originClass:'not_observed'});assert.deepEqual(statusClass(403,200),{edgeClass:'4xx',originClass:'2xx'});assert.throws(()=>statusClass(0,0),/STATUS_INVALID/);
});
