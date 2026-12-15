// DIG04 E06: candidate-only planning and offline normalization.
// No fetch, credentials, storage, or operational authorization.
const HOST='catalogo.ori.com.br';
const EVENTS=['view_item','view_item_list','search','catalog_filter_applied','family_viewed','selection_saved','pdf_requested','pdf_ready','pdf_print_requested','contact_clicked','contact_submitted','lead_registered'];
const filters={catalog_events_daily:EVENTS,catalog_contacts:['contact_clicked','contact_submitted','lead_registered'],catalog_search:['search'],catalog_filters:['catalog_filter_applied'],catalog_pdf:['pdf_requested','pdf_ready','pdf_print_requested']};
const known=new Set(['catalog_audience','catalog_territory','catalog_technology','catalog_acquisition','catalog_engagement','catalog_pages','catalog_products','catalog_product_territory','catalog_product_daily','catalog_events_daily','catalog_search','catalog_filters','catalog_pdf','catalog_contacts','catalog_hourly']);
const enums={deviceCategory:['desktop','mobile','tablet','smart tv','other'],browser:['Chrome','Safari','Edge','Firefox','Samsung Internet','Opera','Android Webview','Safari (in-app)','(not set)'],operatingSystem:['Windows','Android','iOS','Macintosh','Linux','Chrome OS','(not set)'],sessionDefaultChannelGroup:['Direct','Organic Search','Paid Search','Organic Social','Paid Social','Referral','Email','Display','Cross-network','Organic Shopping','Paid Shopping','Organic Video','Paid Video','Paid Other','Audio','SMS','Mobile Push Notifications','Affiliates','Unassigned'],pagePath:['/','/catalogo','/catalogo/pdf','/politica-de-privacidade']};
const fail=(code)=>{throw new Error(code)};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function civil(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;}
function getSpec(registry,report){const s=registry?.reports?.['ga4/'+report];if(!known.has(report)||!s||s.legacy||s.validationMode!=='candidate_shape_only')fail('REPORT_UNKNOWN');return s;}
export function planCandidate(registry,report,day,{closedThrough}={}){
 const spec=getSpec(registry,report);
 if(!civil(day)||!civil(closedThrough)||day>closedThrough)fail('CIVIL_DAY_INVALID');
 const metrics=Object.keys(spec.metrics);
 const host={filter:{fieldName:'hostName',stringFilter:{matchType:'EXACT',value:HOST,caseSensitive:true}}};
 const event=filters[report];
 const dimensionFilter=event?{andGroup:{expressions:[host,{filter:{fieldName:'eventName',inListFilter:{values:event,caseSensitive:true}}}]}}:host;
 const dimensions=['hostName',...spec.dimensions];
 return {report,day,propertyTimeZone:'America/Sao_Paulo',blocked:metrics.some(m=>m.startsWith('customEvent:'))?'CUSTOM_METRICS_PENDING':report==='catalog_products'?'CADENCE_OVERLAP_PENDING':null,request:{dateRanges:[{startDate:day,endDate:day}],dimensions:dimensions.map(name=>({name})),metrics:metrics.map(name=>({name})),dimensionFilter,orderBys:dimensions.map(dimensionName=>({dimension:{dimensionName},desc:false})),limit:'250',offset:'0',keepEmptyRows:false},activationAuthorized:false};
}
function dimensionValid(name,v,report,geo){
 if(typeof v!=='string'||v.length===0||[...v].length>128)return false;
 if(name==='itemId')return /^[0-9]{1,8}[A-Z]{0,2}$/.test(v);
 if(name==='countryId')return /^[A-Z]{2}$/.test(v);
 if(name==='hour')return /^(?:[01][0-9]|2[0-3])$/.test(v);
 if(name==='eventName')return (filters[report]??EVENTS).includes(v);
 if(name==='region'||name==='city')return Array.isArray(geo?.[name])&&geo[name].includes(v)&&/^[\p{L}\p{M} .'-]{1,100}$/u.test(v);
 return Object.hasOwn(enums,name)&&enums[name].includes(v);
}
function numeric(value,rule){
 if(typeof value!=='string'||!/^(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value))fail('METRIC_INVALID');
 const n=Number(value);if(!Number.isFinite(n)||n<rule.minimum||n>rule.maximum||(rule.integerRequired&&!Number.isInteger(n)))fail('METRIC_INVALID');return n;
}
export function normalizeCandidate(registry,report,day,pages,{closedThrough,approvedGeography={},validateRows}={}){
 const plan=planCandidate(registry,report,day,{closedThrough});
 if(plan.blocked)fail(plan.blocked);
 const spec=getSpec(registry,report);
 if(typeof validateRows!=='function')fail('VALIDATOR_REQUIRED');
 if(!Array.isArray(pages)||!pages.length||pages.length>4)fail('PAGE_COUNT_INVALID');
 const dimNames=plan.request.dimensions.map(d=>d.name),metricNames=plan.request.metrics.map(m=>m.name);
 let expectedTotal,offset=0,rows=[],seen=new Set();
 for(const page of pages){
  const expectedRequest={...plan.request,offset:String(offset)};
  if(!same(page?.request,expectedRequest))fail('REQUEST_CONTRACT_MISMATCH');
  const r=page.response;
  if(!r||r.error||!same(r.dimensionHeaders?.map(d=>d.name),dimNames)||!same(r.metricHeaders?.map(m=>m.name),metricNames))fail('HEADER_MISMATCH');
  const md=r.metadata;
  if(!md||md.timeZone!=='America/Sao_Paulo'||md.subjectToThresholding===true||md.dataLossFromOtherRow===true||md.samplingMetadatas?.length||md.schemaRestrictionResponse?.activeMetricRestrictions?.length)fail('COVERAGE_UNPROVEN');
  if(!Number.isSafeInteger(r.rowCount)||r.rowCount<0||r.rowCount>1000)fail('ROW_COUNT_INVALID');
  if(expectedTotal===undefined)expectedTotal=r.rowCount;
  if(r.rowCount!==expectedTotal)fail('ROW_COUNT_CHANGED');
  const input=r.rows??[];
  if(!Array.isArray(input)||input.length!==Math.min(250,expectedTotal-offset))fail('PAGE_COVERAGE_INCOMPLETE');
  for(const row of input){
   if(row.dimensionValues?.length!==dimNames.length||row.metricValues?.length!==metricNames.length)fail('ROW_SHAPE_INVALID');
   if(row.dimensionValues[0]?.value!==HOST)fail('HOST_SCOPE_INVALID');
   const dimensions={},metrics={};
   for(let i=1;i<dimNames.length;i++){const name=dimNames[i],v=row.dimensionValues[i]?.value;if(!dimensionValid(name,v,report,approvedGeography))fail('DIMENSION_INVALID');dimensions[name]=v;}
   const key=JSON.stringify(dimensions);if(seen.has(key))fail('DUPLICATE_ROW');seen.add(key);
   for(let i=0;i<metricNames.length;i++){const name=metricNames[i];metrics[name]=numeric(row.metricValues[i]?.value,spec.metrics[name]);}
   rows.push({dimensions,metrics});
  }
  offset+=input.length;
  if(offset===expectedTotal&&page!==pages.at(-1))fail('EXTRA_PAGE');
 }
 if(offset!==expectedTotal)fail('PAGE_COVERAGE_INCOMPLETE');
 if(!validateRows(registry,'ga4',report,rows))fail('E03_STRUCTURE_INVALID');
 return {report,day,rows,diagnostics:{rowCount:offset,pages:pages.length,scopeEvidence:'request_and_row_host_checked_not_provider_attested',empty:offset===0,nonAdditive:true},activationAuthorized:false};
}
