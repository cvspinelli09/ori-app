import test from 'node:test';
import assert from 'node:assert/strict';
import {windowFor,emptyData,delta,sparkPath,summarizeLeads,summarizeReps,loadOri,verifyAdmin} from './data.mjs';
const now=Date.parse('2026-12-16T12:00:00Z'),w=windowFor('7d',now);
test('closed civil dates and equal prior period',()=>{assert.equal(w.from,'2026-12-09T03:00:00.000Z');assert.equal(w.to,'2026-12-16T03:00:00.000Z');assert.equal(w.previousFrom,'2026-12-02T03:00:00.000Z');assert.equal(w.dates.length,7);assert.equal(windowFor('custom',now),null)});
test('pending does not fabricate a value or sparkline',()=>{const d=emptyData();assert.deepEqual(d.current,{});assert.deepEqual(d.sparks,{});assert.equal(sparkPath([]),null);assert.equal(sparkPath([{value:0},{value:null}]),null);assert.equal(delta('leads',10,0),null)});
test('leads daily counts conserve the exact period total',()=>{const d=summarizeLeads([{created_at:'2026-12-09T03:00:00Z'},{created_at:'2026-12-02T03:00:00Z'}],w);assert.equal(d.value,1);assert.equal(d.previous,1);assert.equal(d.points.length,7);assert.equal(d.points[1].value,0);assert.ok(sparkPath(d.points));assert.throws(()=>summarizeLeads([{created_at:w.to}],w))});
test('representatives count distinct selection owners, never attributed leads as activity',()=>{
 const p=[{id:'r1',nome:'R1'},{id:'r2',nome:'R2'}],s=[{user_id:'r1',updated_at:w.from},{user_id:'r1',updated_at:w.from}],l=[{vendedor_id:'r2',created_at:w.from}];
 const d=summarizeReps(p,s,l,w);assert.equal(d.value,1);assert.equal(d.enabled,2);
 assert.equal(d.ranking[0].selections,2);assert.equal(d.ranking[1].leads,1);assert.equal(d.ranking[1].selections,0);assert.equal(d.ranking[0].pdfs,null);assert.equal(d.points,undefined);assert.equal(d.previous,undefined)
});
test('no session => no database queries',async()=>{let n=0;const c={auth:{getSession:async()=>({data:{session:null}})},from(){n++}};await assert.rejects(()=>loadOri(c,'7d',now));assert.equal(n,0)});
test('active admin required',async()=>{const c={auth:{getSession:async()=>({data:{session:{user:{id:'a'}}}}),getUser:async()=>({data:{user:{id:'a'}}})},from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:{id:'a',role:'cliente',ativo:true}})})};await assert.rejects(()=>verifyAdmin(c),/access/)});
function fakeClient(tables,{badCount=false}={}){
 const admin={id:'a',role:'admin',ativo:true};
 return {auth:{getSession:async()=>({data:{session:{user:{id:'a'}}}}),getUser:async()=>({data:{user:{id:'a'}}})},from(table){
  let filtered=[...(tables[table]||[])];
  return {select(){return this},eq(k,v){filtered=filtered.filter(r=>r[k]===v);return this},neq(k,v){filtered=filtered.filter(r=>r[k]!=null&&r[k]!==v);return this},gte(k,v){filtered=filtered.filter(r=>r[k]>=v);return this},lt(k,v){filtered=filtered.filter(r=>r[k]<v);return this},order(){return this},range:async(a,b)=>({data:filtered.slice(a,b+1),count:badCount&&table==='leads'?10001:filtered.length}),maybeSingle:async()=>({data:admin})};
 }};
}
test('catalog metrics exclude leads from other origins', async () => {
  const c = fakeClient({
    profiles: [
      { id: 'c', role: 'cliente' },
      { id: 'r', role: 'vendedor', ativo: true, nome: 'R' }
    ],

    catalogo_selecoes: [
      { id: 's', user_id: 'c', updated_at: w.from },
      { id: 's2', user_id: 'r', updated_at: w.from }
    ],

    leads: [
      {
        id: 'l1',
        vendedor_id: 'r',
        origem: 'catalogo_pdf',
        created_at: w.from
      },
      {
        id: 'l2',
        vendedor_id: null,
        origem: 'catalogo_pdf',
        created_at: w.from
      },
      {
        id: 'l3',
        vendedor_id: 'r',
        origem: 'contato',
        created_at: w.from
      },
      {
        id: 'l4',
        vendedor_id: 'r',
        origem: 'catalogo_pdf',
        created_at: w.previousFrom
      }
    ]
  });

  const d = await loadOri(c, '7d', now);

  assert.equal(d.current.leads, 3);
  assert.equal(d.current.catalogs, 2);
  assert.equal(d.current.repCatalogs, 1);

  assert.equal(d.previous.catalogs, 1);
  assert.equal(d.previous.repCatalogs, 1);

  assert.equal(d.current.active, 1);
  assert.equal(d.current.reps, 1);

  assert.equal(d.representatives[0].leads, 1);

  assert.equal(d.sparks.catalogs.length, 7);
  assert.equal(d.sparks.catalogs[0].value, 2);
  assert.equal(d.sparks.repCatalogs[0].value, 1);

  assert.equal(d.sparks.active, undefined);
  assert.equal(d.sparks.reps, undefined);

  assert.equal(d.status.visitors, 'unavailable');
  assert.equal(d.current.pdfs, undefined);
});
test('incomplete catalog coverage is not displayed as zero', async () => {
  const d = await loadOri(
    fakeClient({}, { badCount: true }),
    '7d',
    now
  );

  assert.equal(d.status.catalogs, 'unavailable');
  assert.equal(d.status.repCatalogs, 'unavailable');

  assert.equal(d.current.catalogs, undefined);
  assert.equal(d.current.repCatalogs, undefined);

  assert.equal(d.sparks.catalogs, undefined);
  assert.equal(d.sparks.repCatalogs, undefined);

  assert.equal(d.current.active, 0);
});
test('missing lead coverage does not erase observed selections or show fabricated lead count',async()=>{
 const c=fakeClient({profiles:[{id:'r',role:'vendedor',ativo:true,nome:'R'}],catalogo_selecoes:[{id:'s',user_id:'r',updated_at:w.from}]},{badCount:true});
 const d=await loadOri(c,'7d',now);assert.equal(d.current.reps,1);assert.equal(d.representatives[0].leads,null);assert.equal(d.representatives[0].pdfs,null)
});
