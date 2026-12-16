import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeClarity} from './clarityCandidate.mjs';
const url='https://catalogo.ori.com.br/catalogo';
const run=r=>normalizeClarity([{metricName:'Traffic',information:[{...r,totalSessionCount:10}]}],'URL');
test('URL aliases accepted',()=>{for(const r of [{URL:url},{Url:url},{URL:url,Url:url}]){assert.equal(run(r).groups.Traffic.length,1);assert.equal(run(r).rejectedRows,0);}});
test('URL conflicts and privacy protected',()=>{for(const r of [{URL:url,Url:'https://ori.com.br/catalogo'},{Url:'https://ori.com.br/catalogo'},{Url:url+'?private=1'}]){assert.equal(run(r).groups.Traffic.length,0);assert.equal(run(r).rejectedRows,1);}});
