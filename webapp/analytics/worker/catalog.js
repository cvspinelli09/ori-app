// Exact scope and report definitions from the homologated desktop extractor.
import { CollectionError, jsonClient, jsonPost, DAY_MS } from './core.js';
import { serviceAccountToken } from './ga4.js';
import { supabaseStorage } from './storage.js';
export const PROPERTY = '567368701';
export const TZ = 'America/Sao_Paulo';
export const PERIOD_GROUPS = Object.freeze({ short: [7,15,30], long: [90,180,365] });
const exact = (fieldName, value) => ({
  filter: {
    fieldName,
    stringFilter: {
      matchType: 'EXACT',
      value,
      caseSensitive: true,
    },
  },
});

const inList = (fieldName, values) => ({
  filter: {
    fieldName,
    inListFilter: {
      values,
      caseSensitive: true,
    },
  },
});

const and = (...expressions) => ({
  andGroup: { expressions },
});

const or = (...expressions) => ({
  orGroup: { expressions },
});

export const CATALOG_FILTER = or(
  and(
    exact('hostName', 'catalogo.ori.com.br'),
    inList('pagePath', ['/', '/catalogo', '/catalogo/pdf'])
  ),
  and(
    exact('hostName', 'ori.com.br'),
    inList('pagePath', ['/catalogo', '/catalogo/pdf'])
  )
);

const BRAZIL = exact('countryId', 'BR');

const AUDIENCE = [
  'totalUsers',
  'activeUsers',
  'newUsers',
  'sessions',
  'engagedSessions',
  'engagementRate',
  'screenPageViews',
  'userEngagementDuration',
];

export const CATALOG_EVENTS = [
  'view_item',
  'view_item_list',
  'search',
  'catalog_filter_applied',
  'family_viewed',
  'selection_saved',
  'pdf_requested',
  'pdf_ready',
  'pdf_print_requested',
  'contact_clicked',
  'contact_submitted',
  'lead_registered',
];

export const CATALOG_REPORTS = [
  {
    id: 'catalog_audience',
    dimensions: [],
    metrics: AUDIENCE,
  },
  {
    id: 'catalog_daily',
    dimensions: ['date'],
    metrics: AUDIENCE,
  },
  {
    id: 'catalog_regions',
    dimensions: ['region'],
    metrics: ['activeUsers', 'sessions'],
    filter: BRAZIL,
  },
  {
    id: 'catalog_cities',
    dimensions: ['region', 'cityId', 'city'],
    metrics: ['activeUsers', 'sessions'],
    filter: BRAZIL,
  },
  {
    id: 'catalog_countries',
    dimensions: ['countryId', 'country'],
    metrics: ['activeUsers', 'sessions'],
  },
  {
    id: 'catalog_acquisition',
    dimensions: ['sessionDefaultChannelGroup'],
    metrics: ['sessions', 'engagedSessions'],
  },
  {
    id: 'catalog_devices',
    dimensions: ['deviceCategory'],
    metrics: ['activeUsers', 'sessions'],
  },
  {
    id: 'catalog_recurrence',
    dimensions: ['newVsReturning'],
    metrics: ['activeUsers', 'sessions'],
  },
  {
    id: 'catalog_products',
    dimensions: ['itemId'],
    metrics: ['itemsViewed', 'itemsViewedInList'],
  },
  {
    id: 'catalog_events',
    dimensions: ['eventName'],
    metrics: ['eventCount'],
    filter: inList('eventName', CATALOG_EVENTS),
  },
  {
    id: 'catalog_events_daily',
    dimensions: ['date', 'eventName'],
    metrics: ['eventCount'],
    filter: inList('eventName', CATALOG_EVENTS),
  },
  {
    id: 'catalog_pages',
    dimensions: ['pagePath'],
    metrics: ['screenPageViews', 'eventCount'],
  },
  {
    id: 'catalog_hours',
    dimensions: ['hour'],
    metrics: ['eventCount'],
  },
];

export function reportBody(spec) {
  return {
    dimensions: spec.dimensions.map(name => ({ name })),
    metrics: spec.metrics.map(name => ({ name })),
    dimensionFilter: spec.filter
      ? and(CATALOG_FILTER, spec.filter)
      : CATALOG_FILTER,
  };
}

// Independent daily job; existing legacy schedules/contract remain unchanged.
const PAGE_SIZE = 1000;
const MAX_ROWS = 10000;
const MAX_BATCH = 5;
const isoDay = n => new Date(n).toISOString().slice(0,10);
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const fail = (reason='invalid_response') => {
  const error=new CollectionError('invalid_response');
  error.validationReason=reason;
  throw error;
};

export function planCatalog(group, scheduledTime) {
  if (!Object.hasOwn(PERIOD_GROUPS, group) || !Number.isFinite(scheduledTime)) {
    throw new CollectionError('configuration');
  }
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ,
    year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(scheduledTime));
  const part = name => Number(parts.find(p => p.type === name)?.value);
  const end = Date.UTC(part('year'), part('month')-1, part('day')) - DAY_MS;
  if (!Number.isFinite(end)) throw new CollectionError('configuration');
  return PERIOD_GROUPS[group].flatMap(period => ['current','previous'].flatMap(position => {
    const to = end - (position === 'previous' ? period * DAY_MS : 0);
    const window = {startDate:isoDay(to-(period-1)*DAY_MS),endDate:isoDay(to)};
    return CATALOG_REPORTS.map(spec=>({period,position,window,spec,rows:[],keys:new Set(),
      coverage:{reportedRows:null,receivedRows:0,sampled:false,thresholded:false,
        otherRow:false,schemaRestricted:false,stableRowCount:true,duplicateRows:0,
        invalidRows:0,timeZone:TZ,timeZoneVerified:true,tokensRemaining:null},
      next:0,done:false,failed:false}));
  }));
}

function requestFor(job) {
  return {...reportBody(job.spec),dateRanges:[job.window],limit:String(PAGE_SIZE),
    offset:String(job.next),keepEmptyRows:false,returnPropertyQuota:true,
    ...(job.spec.dimensions.length ? {orderBys:job.spec.dimensions.map(dimensionName=>({dimension:{dimensionName}}))}: {})};
}

function dimensionValid(name,value,window) {
  if(typeof value!=='string' || !value.length || [...value].length>128 || /[\x00-\x1f\x7f@<>]/.test(value) || /:\/\/|\bwww\./i.test(value)) return false;
  if(name==='date') return /^\d{8}$/.test(value) && value>=window.startDate.replaceAll('-','') &&
    value<=window.endDate.replaceAll('-','') && new Date(value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6,8)+'T00:00:00Z').toISOString().slice(0,10).replaceAll('-','')===value;
  if(name==='eventName') return CATALOG_EVENTS.includes(value);
  if(name==='pagePath') return ['/','/catalogo','/catalogo/pdf'].includes(value);
  if(name==='hour') return /^(?:[0-9]|[01][0-9]|2[0-3])$/.test(value);
  if(name==='itemId') return /^(?:[A-Za-z0-9_-]{1,64}|\(not set\))$/.test(value);
  if(name==='countryId') return /^(?:[A-Z]{2}|\(not set\))$/.test(value);
  if(name==='cityId') return /^(?:\d{1,20}|\(not set\))$/.test(value);
  return true; // provider dimensions only; no custom text dimensions or raw URLs
}
function metricValue(name,value) {
  if(typeof value!=='string' || !/^(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value)) fail('metric_format:'+name);
  const n=Number(value);
  if(!Number.isFinite(n)||n<0||n>Number.MAX_SAFE_INTEGER||
    (name==='engagementRate'? n>1 : name!=='userEngagementDuration'&&!Number.isSafeInteger(n))) fail('metric_range:'+name);
  return n;
}

function acceptPage(job,response) {
  const s=job.spec,c=job.coverage;
  if(!response || typeof response!=='object' || Array.isArray(response)) fail('response_shape');
  const batch=response.rows??[], total=response.rowCount??0, md=response.metadata;
  if(!Array.isArray(batch)||!Number.isSafeInteger(total)||total<0||total>MAX_ROWS||
    total<job.next||batch.length!==Math.min(PAGE_SIZE,total-job.next)) fail('row_coverage');
  if(!md||md.timeZone!==TZ) fail('timezone_unverified');
  if(md.subjectToThresholding===true) fail('thresholded');
  if(md.dataLossFromOtherRow===true) fail('other_row');
  if(md.samplingMetadatas?.length) fail('sampled');
  if(md.schemaRestrictionResponse?.activeMetricRestrictions?.length) fail('restricted');
  // GA4 can omit headers for an empty report. The desktop collector already
  // accepts empty reports after verifying coverage and property timezone.
  const empty=total===0&&batch.length===0&&job.next===0;
  const matchesHeaders=(headers,expected)=>{
    if((empty||expected.length===0)&&(headers===undefined||Array.isArray(headers)&&headers.length===0)) return true;
    return Array.isArray(headers)&&same(headers.map(x=>x?.name),expected);
  };
  if(!matchesHeaders(response.dimensionHeaders,s.dimensions)) fail('dimension_headers');
  if(!matchesHeaders(response.metricHeaders,s.metrics)) fail('metric_headers');
  if(c.reportedRows!==null&&c.reportedRows!==total) fail('unstable_row_count');
  c.reportedRows=total;
  for(const row of batch) {
    if((row.dimensionValues??[]).length!==s.dimensions.length||row.metricValues?.length!==s.metrics.length) fail('row_shape');
    const dimensions={},metrics={};
    for(let i=0;i<s.dimensions.length;i++){
      const name=s.dimensions[i],v=row.dimensionValues[i]?.value;
      if(!dimensionValid(name,v,job.window)) fail('dimension_invalid:'+name);
      dimensions[name]=v;
    }
    const key=JSON.stringify(s.id==='catalog_hours'
      ? {hour:String(Number(dimensions.hour))} : dimensions);
    if(job.keys.has(key)) fail('duplicate_dimensions');
    job.keys.add(key);
    for(let i=0;i<s.metrics.length;i++) metrics[s.metrics[i]]=metricValue(s.metrics[i],row.metricValues[i]?.value);
    job.rows.push({dimensions,metrics});
  }
  job.next+=batch.length; c.receivedRows=job.next;
  c.tokensRemaining=response.propertyQuota?.tokensPerHour?.remaining??null;
  job.done=job.next===total;
  if(!job.done&&(!batch.length||job.next>=MAX_ROWS)) fail('pagination_incomplete');
  return ['tokensPerHour','tokensPerDay','tokensPerProjectPerHour'].some(k=>response.propertyQuota?.[k]?.remaining===0);
}

export function snapshot(job) {
  if(!job.done||job.failed||job.rows.length!==job.coverage.reportedRows) fail();
  return {report:job.spec.id,windowFrom:job.window.startDate,windowTo:job.window.endDate,
    state:job.rows.length?'ok':'no_data',complete:true,
    scopeFilter:reportBody(job.spec).dimensionFilter,coverage:job.coverage,rows:job.rows};
}

async function compatibility(api,spec) {
  const r=await api('checkCompatibility',{...reportBody(spec),compatibilityFilter:'COMPATIBLE'});
  if(!spec.dimensions.every(name=>r.dimensionCompatibilities?.some(x=>x.dimensionMetadata?.apiName===name&&x.compatibility==='COMPATIBLE'))||
     !spec.metrics.every(name=>r.metricCompatibilities?.some(x=>x.metricMetadata?.apiName===name&&x.compatibility==='COMPATIBLE'))) throw new CollectionError('incompatible_report');
}

// Testable collection with bounded requests; no persistent storage until the pair is complete.
export async function collectCatalog({group,scheduledTime,api,persist,trace=()=>{}}) {
  const jobs=planCatalog(group,scheduledTime);
  for(const spec of CATALOG_REPORTS) await compatibility(api,spec);
  let stop=false;
  while(!stop){
    const pending=jobs.filter(j=>!j.done&&!j.failed);
    if(!pending.length) break;
    for(let i=0;i<pending.length&&!stop;i+=MAX_BATCH){
      const batch=pending.slice(i,i+MAX_BATCH);
      const result=await api('batchRunReports',{requests:batch.map(requestFor)});
      if(!Array.isArray(result?.reports)||result.reports.length!==batch.length) fail();
      for(let k=0;k<batch.length;k++){
        try {stop=acceptPage(batch[k],result.reports[k])||stop;}
        catch(error) {
          batch[k].failed=true;
          trace({stage:'catalog_report_incomplete',report:batch[k].spec.id,period:batch[k].period,
            position:batch[k].position,reason:error instanceof CollectionError
              ? error.validationReason??'invalid_response' : 'unexpected_validation_error'});
        }
      }
    }
  }
  const published=[];
  for(const period of PERIOD_GROUPS[group]){
    const pair=jobs.filter(j=>j.period===period);
    if(pair.length!==2*CATALOG_REPORTS.length||pair.some(j=>!j.done||j.failed)) continue;
    const end=pair.find(j=>j.position==='current').window.endDate;
    await persist(period,end,pair.map(snapshot)); published.push(period);
    trace({stage:'catalog_pair_published',period,windowTo:end});
  }
  return {status:published.length===PERIOD_GROUPS[group].length?'success':published.length?'partial':'failed',published};
}
export async function runCatalogCollection(group,scheduledTime,env,{fetcher=fetch,now=Date.now,trace=()=>{}}={}){
  if(env.GA4_PROPERTY_ID!==PROPERTY||env.GA4_PROPERTY_TIME_ZONE!==TZ||
     !env.GOOGLE_SERVICE_ACCOUNT_EMAIL||!env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY||
     !Number.isFinite(scheduledTime)||scheduledTime<now()-DAY_MS||scheduledTime>now()+300000) throw new CollectionError('configuration');
  const request=jsonClient(fetcher,{maxRequests:36,timeout:30000});
  const token=await serviceAccountToken(env,request,now());
  const endpoint='https://analyticsdata.googleapis.com/v1beta/properties/'+PROPERTY;
  const store=supabaseStorage(env,fetcher,trace);
  const api=(method,body)=>request(endpoint+':'+method,jsonPost(body,token),0);
  const result=await collectCatalog({group,scheduledTime,api,persist:(p,end,reports)=>store.finishCatalog(p,end,reports),trace});
  if(result.status!=='success') throw new CollectionError('collector_failure');
  return result.status;
}
