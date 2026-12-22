import test from 'node:test';
import assert from 'node:assert/strict';
import {planCatalog,collectCatalog,CATALOG_REPORTS,PERIOD_GROUPS,reportBody} from '../worker/catalog.js';
import {scheduledCollection} from '../worker/index.js';

const time=Date.parse('2026-12-17T10:30:00Z');
const fixtureDimension=(name,request,i)=>({
  date:request.dateRanges[0].startDate.replaceAll('-',''),
  region:'São Paulo',city:'São Paulo',cityId:'123',countryId:'BR',country:'Brazil',
  sessionDefaultChannelGroup:'Direct',deviceCategory:'desktop',newVsReturning:'new',
  itemId:String(1000+i),eventName:'view_item',pagePath:'/catalogo',hour:'8',
})[name];
function mock({damage,zero=false}={}){
 let calls=0,pages=0;
 return {get calls(){return calls;},get pages(){return pages;},api:async(method,body)=>{
  calls++;
  if(method==='checkCompatibility') return {
    dimensionCompatibilities:body.dimensions.map(({name})=>({dimensionMetadata:{apiName:name},compatibility:'COMPATIBLE'})),
    metricCompatibilities:body.metrics.map(({name})=>({metricMetadata:{apiName:name},compatibility:'COMPATIBLE'}))};
  assert.equal(method,'batchRunReports');assert.ok(body.requests.length<=5);
  return {reports:body.requests.map(r=>{
    const names=r.dimensions.map(d=>d.name),ms=r.metrics.map(m=>m.name);
    const product=names.includes('itemId'),offset=Number(r.offset);
    if(offset)pages++;
    const n=zero?0:product?1862:1;
    const result={rowCount:n,...(names.length?{dimensionHeaders:r.dimensions}:{}),metricHeaders:r.metrics,metadata:{timeZone:'America/Sao_Paulo'},
      rows:Array.from({length:Math.max(0,Math.min(n-offset,1000))},(_,idx)=>({
       ...(names.length?{dimensionValues:names.map(name=>({value:fixtureDimension(name,r,offset+idx)}))}:{}),
       metricValues:ms.map(name=>({value:name==='engagementRate'?'0.5':'1'}))})),
      propertyQuota:{tokensPerHour:{remaining:10000}}};
    return damage?.(r,result)??result;
  })};
 }};
}
test('each period has exact current and preceding closed civil windows, independent of UTC midnight',()=>{
 const jobs=planCatalog('short',time);
 assert.equal(jobs.length,78);
 const seven=jobs.filter(j=>j.period===7);
 assert.deepEqual(seven[0].window,{startDate:'2026-12-10',endDate:'2026-12-16'});
 assert.deepEqual(seven[13].window,{startDate:'2026-12-03',endDate:'2026-12-09'});
 const sao=planCatalog('short',Date.parse('2026-12-17T01:00:00Z'));
 assert.equal(sao[0].window.endDate,'2026-12-15');
 assert.equal(planCatalog('long',time).length,78);
});
test('13 exact report contracts, including host/path and event/BR filter',()=>{
 assert.equal(CATALOG_REPORTS.length,13);
 const cities=reportBody(CATALOG_REPORTS.find(s=>s.id==='catalog_cities'));
 assert.deepEqual(cities.dimensions.map(x=>x.name),['region','cityId','city']);
 assert.equal(cities.dimensionFilter.andGroup.expressions[1].filter.stringFilter.value,'BR');
 const products=reportBody(CATALOG_REPORTS.find(s=>s.id==='catalog_products'));
 assert.deepEqual(products.metrics.map(x=>x.name),['itemsViewed','itemsViewedInList']);
 assert.equal(products.dimensionFilter.orGroup.expressions[0].andGroup.expressions[0].filter.stringFilter.value,'catalogo.ori.com.br');
});
test('156 reports by two independent jobs; each pair publishes once, product pagination is complete',async()=>{
 for(const group of ['short','long']){
  const m=mock(), writes=[];
  const result=await collectCatalog({group,scheduledTime:time,api:m.api,persist:async(...a)=>writes.push(a)});
  assert.equal(result.status,'success');assert.deepEqual(result.published,PERIOD_GROUPS[group]);
  assert.equal(writes.length,3);assert.equal(m.pages,6);
  assert.ok(m.calls+1<=36, 'provider budget with OAuth');
  for(const [period,end,reports] of writes){
   assert.equal(end,'2026-12-16');assert.equal(reports.length,26);
   assert.equal(reports.filter(r=>r.report==='catalog_products').length,2);
   assert.equal(reports.find(r=>r.report==='catalog_products').rows.length,1862);
   assert.equal(reports.filter(r=>r.complete).length,26);
  }
 }
});
test('no-data is complete only with validated metadata and zero rows',async()=>{
 const m=mock({zero:true}),writes=[];
 const result=await collectCatalog({group:'short',scheduledTime:time,api:m.api,persist:async(...a)=>writes.push(a)});
 assert.equal(result.status,'success');
 assert.ok(writes.every(w=>w[2].every(r=>r.state==='no_data'&&r.rows.length===0)));
});
test('one damaged report cannot promote a pair; other periods remain eligible',async()=>{
 const m=mock({damage:(req,r)=>{if(req.dateRanges[0].startDate==='2026-12-10'&&req.dimensions.some(d=>d.name==='itemId'))r.metadata.subjectToThresholding=true;return r;}}),writes=[];
 const result=await collectCatalog({group:'short',scheduledTime:time,api:m.api,persist:async(...a)=>writes.push(a)});
 assert.deepEqual(result.published,[15,30]);assert.equal(result.status,'partial');
});
test('duplicate rows across product pages fail closed',async()=>{
 const m=mock({damage:(req,r)=>{if(req.dimensions.some(d=>d.name==='itemId')&&Number(req.offset)>0)r.rows[0].dimensionValues[0].value='1000';return r;}}),writes=[];
 const result=await collectCatalog({group:'short',scheduledTime:time,api:m.api,persist:async(...a)=>writes.push(a)});
 assert.equal(result.status,'failed');assert.equal(writes.length,0);
});
test('disabled catalog schedule does not touch providers or storage',async()=>{
 let requests=0;
 assert.equal(await scheduledCollection({cron:'30 9 * * *',scheduledTime:time},{ANALYTICS_COLLECTION_ENABLED:'true',CATALOG_COLLECTION_ENABLED:'false',CATALOG_SHORT_CRON_UTC:'30 9 * * *'},{fetcher:async()=>{requests++;throw Error('unexpected');}}),'disabled');
 assert.equal(requests,0);
});
test('quota exhaustion never publishes incomplete pairs',async()=>{
 const m=mock({damage:(_req,r)=>{r.propertyQuota.tokensPerHour.remaining=0;return r;}}),writes=[];
 const result=await collectCatalog({group:'short',scheduledTime:time,api:m.api,persist:async(...a)=>writes.push(a)});
 assert.equal(result.status,'failed');assert.equal(writes.length,0);
});

test('hour accepts actual unpadded GA4 values and padded equivalents without altering representation',async()=>{
 const hours=['0','4','6','8','09','10','23'];
 const m=mock({damage:(req,r)=>{
  if(req.dimensions.some(d=>d.name==='hour')){
   r.rowCount=hours.length;
   r.rows=hours.map(value=>({...r.rows[0],dimensionValues:[{value}]}));
  }
  return r;
 }}),writes=[];
 const result=await collectCatalog({group:'short',scheduledTime:time,api:m.api,persist:async(...a)=>writes.push(a)});
 assert.equal(result.status,'success');
 assert.deepEqual(writes[0][2].find(r=>r.report==='catalog_hours').rows.map(r=>r.dimensions.hour),hours);
});
test('out-of-range hours and duplicate padded aliases cannot promote a pair',async()=>{
 for(const hours of [['24'],['000'],['0','00']]){
  const m=mock({damage:(req,r)=>{
   if(req.dimensions.some(d=>d.name==='hour')){
    r.rowCount=hours.length;
    r.rows=hours.map(value=>({...r.rows[0],dimensionValues:[{value}]}));
   }
   return r;
  }}),writes=[];
  const result=await collectCatalog({group:'short',scheduledTime:time,api:m.api,persist:async(...a)=>writes.push(a)});
  assert.equal(result.status,'failed');
  assert.equal(writes.length,0);
 }
});

test('empty audience reports without headers can be published with verified coverage',async()=>{
 const m=mock({damage:(req,r)=>{
  if(req.dimensions.length===0){
   delete r.dimensionHeaders; delete r.metricHeaders; delete r.rowCount; delete r.rows;
  }
  return r;
 }}),writes=[];
 const result=await collectCatalog({group:'long',scheduledTime:time,api:m.api,persist:async(...a)=>writes.push(a)});
 assert.equal(result.status,'success');
 assert.equal(writes.length,3);
 assert.ok(writes.every(w=>w[2].filter(r=>r.report==='catalog_audience')
  .every(r=>r.state==='no_data'&&r.coverage.reportedRows===0&&r.coverage.timeZoneVerified)));
});
test('missing headers with data, unverified empty response, or conflicting empty headers reject with safe diagnostics',async()=>{
 for(const [change,reason] of [
  [r=>{delete r.metricHeaders;},'metric_headers'],
  [r=>{r.rows=[];r.rowCount=0;delete r.metadata;},'timezone_unverified'],
  [r=>{r.rows=[];r.rowCount=0;r.metricHeaders=[{name:'unexpected'}];},'metric_headers'],
 ]){
  const m=mock({damage:(req,r)=>{if(req.dimensions.length===0)change(r);return r;}}),writes=[],logs=[];
  const result=await collectCatalog({group:'long',scheduledTime:time,api:m.api,persist:async(...a)=>writes.push(a),trace:e=>logs.push(e)});
  assert.equal(result.status,'failed');assert.equal(writes.length,0);
  assert.equal(logs.length,6);
  assert.ok(logs.every(e=>e.report==='catalog_audience'&&e.reason===reason));
 }
});

test('dimensionless non-empty audience accepts an omitted dimension header',async()=>{
 const m=mock(),writes=[];
 const result=await collectCatalog({group:'short',scheduledTime:time,api:m.api,persist:async(...a)=>writes.push(a)});
 assert.equal(result.status,'success');
 assert.ok(writes.every(w=>w[2].filter(r=>r.report==='catalog_audience')
   .every(r=>r.state==='ok'&&r.rows.length===1&&Object.keys(r.rows[0].dimensions).length===0)));
});
