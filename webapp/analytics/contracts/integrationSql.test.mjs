import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(process.env.ORI_PG_ENGINE).href);
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const migration=n=>read('../../../supabase/migrations/'+n);
const rollback=read('../activation/0019_pre_activation_rollback.sql');
const prior=read('../activation/0017_0018_pre_activation_rollback.sql');
const uid='10000000-0000-4000-8000-000000000099';
const run='20000000-0000-4000-8000-000000000001';
test('E08 SQL real finish: candidates denied, legacy preserved, rollback and reapply',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon; create role authenticated; create role service_role; create role authenticator noinherit; create role supabase_auth_admin;
 create schema auth; revoke usage,create on schema public from public; grant usage on schema public to anon,authenticated,service_role,supabase_auth_admin; grant usage on schema auth to anon,authenticated,service_role,supabase_auth_admin;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create function public.is_admin() returns boolean language sql stable as $$ select false $$;`);
 for(const n of ['0015_analytics_history.sql','0017_analytics_report_classification.sql','0018_catalog_analytics_authorization.sql','0019_analytics_contract_registry.sql'])await db.exec(migration(n));
 await db.exec(`insert into ori_analytics.collector_policy(subject,enabled,ga4_scope,clarity_scope,cloudflare_scope) values ('${uid}',true,'123','fixture',repeat('a',32)); set role ori_analytics_collector;`);
 try{
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
 const claim=await db.query("select ori_analytics_ingest.analytics_claim($1,'ga4','123',now()) as accepted",[run]);assert.equal(claim.rows[0].accepted,true);
 const item={report:'daily',state:'ok',coverage:{},window:{from:new Date(Date.now()-172800000).toISOString(),to:new Date(Date.now()-86400000).toISOString(),kind:'day',timeZone:'UTC'},rows:[{dimensions:{},metrics:{sessions:7}}]};
 await assert.rejects(db.query("select ori_analytics_ingest.analytics_finish($1,'success',$2::jsonb)",[run,JSON.stringify([{...item,report:'catalog_audience'}])]),{code:'22023'});
 const finish=await db.query("select ori_analytics_ingest.analytics_finish($1,'success',$2::jsonb) as accepted",[run,JSON.stringify([item])]);assert.equal(finish.rows[0].accepted,true);
 }finally{await db.exec('reset role')}
 const capture=async()=> (await db.query('select to_jsonb(s) as data from ori_analytics.snapshots s order by report')).rows;
 const original=await capture();assert.equal(original.length,1);
 const registry=async()=> (await db.query('select * from ori_analytics.contract_registry order by source,report')).rows;
 const contracts=await registry();assert.equal(contracts.length,46);
 await db.exec("update ori_analytics.contract_registry set contract=contract || '{\"scopeAttested\":true}'::jsonb where source='ga4' and report='catalog_audience'");
 await assert.rejects(db.exec(rollback),/registry changed/);await db.exec('rollback');
 await db.exec("update ori_analytics.contract_registry set contract=contract || '{\"scopeAttested\":false}'::jsonb where source='ga4' and report='catalog_audience'");
 await db.exec(rollback);assert.deepEqual(await capture(),original);
 await db.exec(prior);assert.deepEqual(await capture(),original);
 for(const n of ['0017_analytics_report_classification.sql','0018_catalog_analytics_authorization.sql','0019_analytics_contract_registry.sql'])await db.exec(migration(n));
 assert.deepEqual(await registry(),contracts);assert.deepEqual(await capture(),original);
 const acl=await db.query("select ori_analytics.collector_isolated() as isolated, has_function_privilege('authenticated','public.analytics_read(text,text,text,timestamptz,timestamptz,integer,integer)','EXECUTE') as reader");assert.deepEqual(acl.rows[0],{isolated:true,reader:false});
 console.log('E08_SQL_LEGACY_FINISH_CANDIDATE_DENIAL_ROLLBACK: PASS');
 }finally{await db.close()}
});
