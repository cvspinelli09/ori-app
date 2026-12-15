// DIG-04/E.05 - offline candidate normalization only.
// Inputs must be aggregate rows, never raw request events.
// Row dimensions are not an attestation of provider-side filtering.
const HOST = 'catalogo.ori.com.br';
const SOURCE = 'eyeball';
const REPORTS = new Map([
  ['catalog_edge_volume', {dims: [], metrics: ['requests','responseBytes']}],
  ['catalog_edge_territory', {dims: ['clientCountryName'], metrics: ['requests']}],
  ['catalog_edge_hourly', {dims: ['datetimeHour'], metrics: ['requests']}],
  ['catalog_edge_cache', {dims: ['cacheStatus'], metrics: ['requests','responseBytes']}],
  ['catalog_edge_technology', {dims: ['clientDeviceType','clientRequestHTTPProtocol'], metrics: ['requests']}],
  ['catalog_edge_performance', {dims: [], metrics: ['originResponseDurationMsP50','originResponseDurationMsP95']}],
]);
const CACHE = new Set(['hit','miss','none','dynamic','revalidated','expired','stale','bypass','updating']);
const DEVICE = new Set(['desktop','mobile','tablet','other']);
const PROTOCOL = new Set(['HTTP/1.0','HTTP/1.1','HTTP/2','HTTP/3']);
const obj = x => x !== null && typeof x === 'object' && !Array.isArray(x) && [Object.prototype,null].includes(Object.getPrototypeOf(x));
const own = (x,k) => Object.hasOwn(x,k);
const finite = (x,min=0,max=1e15) => typeof x === 'number' && Number.isFinite(x) && x>=min && x<=max;
const fail = code => { throw new Error(code); };
function field(x,k) { return obj(x) && own(x,k) ? x[k] : undefined; }
function exact(x,keys) { return obj(x) && Object.keys(x).length===keys.length && keys.every(k=>own(x,k)); }
function stamp(x) {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.000)?Z$/.test(x)) return NaN;
  const n=Date.parse(x); if (!Number.isFinite(n)) return NaN;
  return new Date(n).toISOString()===x.replace(/(?:\.000)?Z$/,'.000Z') ? n : NaN;
}
function validateWindow(w) {
  if (!exact(w,['from','to','kind','timeZone']) || w.kind!=='day' || w.timeZone!=='UTC') fail('WINDOW_INVALID');
  const a=stamp(w.from), b=stamp(w.to);
  if (!Number.isFinite(a)||!Number.isFinite(b)||a%86400000!==0||b-a!==86400000||b>Date.now()) fail('WINDOW_INVALID');
  return {from:new Date(a).toISOString(),to:new Date(b).toISOString(),kind:'day',timeZone:'UTC'};
}
function dimValue(name,v,w) {
  if (typeof v!=='string') fail('DIMENSION_INVALID');
  if (name==='clientCountryName' && /^[A-Z]{2}$/.test(v)) return v;
  if (name==='cacheStatus' && CACHE.has(v)) return v;
  if (name==='clientDeviceType' && DEVICE.has(v)) return v;
  if (name==='clientRequestHTTPProtocol' && PROTOCOL.has(v)) return v;
  if (name==='datetimeHour') { const n=stamp(v); if(Number.isFinite(n)&&n%3600000===0&&n>=Date.parse(w.from)&&n<Date.parse(w.to)) return new Date(n).toISOString().replace('.000Z','Z'); }
  fail('DIMENSION_INVALID');
}
export function normalizeCloudflareCandidate(report, rows, window) {
  const spec=REPORTS.get(report); if(!spec) fail('REPORT_UNKNOWN');
  const w=validateWindow(window);
  if(!Array.isArray(rows)||rows.length>=1000) fail('ROWS_INVALID_OR_CAP_REACHED');
  const out=[], sampling=[], seen=new Set();
  for(const row of rows) {
    if(!obj(row)) fail('ROW_INVALID');
    const d=field(row,'dimensions');
    // Reject the entire result if scope is missing or mixed. No post-hoc claim of scope.
    if(field(d,'clientRequestHTTPHost')!==HOST || field(d,'requestSource')!==SOURCE) fail('SCOPE_UNPROVEN_OR_MIXED');
    if(!exact(d,['clientRequestHTTPHost','requestSource',...spec.dims])) fail('DIMENSIONS_UNEXPECTED');
    const dims=Object.fromEntries(spec.dims.map(k=>[k,dimValue(k,d[k],w)]));
    const key=JSON.stringify(dims); if(seen.has(key)) fail('DUPLICATE_DIMENSIONS'); seen.add(key);
    const count=field(row,'count'), interval=field(field(row,'avg'),'sampleInterval');
    if(!finite(count)||!finite(interval,1)) fail('COUNT_OR_SAMPLING_INVALID');
    const metrics={};
    for(const m of spec.metrics) {
      const v=m==='requests'?count:m==='responseBytes'?field(field(row,'sum'),'edgeResponseBytes'):field(field(row,'quantiles'),m);
      if(!finite(v)) fail('METRIC_INVALID'); metrics[m]=v;
    }
    if(report==='catalog_edge_performance' && (count===0||metrics.originResponseDurationMsP50>metrics.originResponseDurationMsP95)) fail('QUANTILES_INVALID');
    out.push({dimensions:dims,metrics}); sampling.push({dimensions:dims,sampleInterval:interval});
  }
  return {report,window:w,rows:out,diagnostics:{dataset:'httpRequestsAdaptiveGroups',sampling:'adaptive',sampleIntervals:sampling,empty:out.length===0,scopeAttested:false,complete:false},activationAuthorized:false};
}
// Diagnostics only: this preserves the distinction between edge status and origin status.
// It does not measure uptime or infer causes, actors, or availability.
export function statusClass(edge,origin) {
  if(!Number.isInteger(edge)||edge<100||edge>599||!Number.isInteger(origin)||!(origin===0||(origin>=100&&origin<=599))) fail('STATUS_INVALID');
  return {edgeClass:Math.floor(edge/100)+'xx',originClass:origin===0?'not_observed':Math.floor(origin/100)+'xx'};
}
