// E07: offline planning only. No fetch, storage, token issuance or activation.
export const policy = Object.freeze({ga4:36,cloudflare:36,clarity:10,storage:10,maxOutcomes:40,maxRows:1000,maxCandidateBytes:1500000});
const check=(ok,code)=>{if(!ok) throw new Error(code)};
const uint=v=>Number.isSafeInteger(v)&&v>=0;
const sources=['ga4','cloudflare','clarity'];
export function clarityAllowance({now,attempts,ledgerComplete,reserveProduction=3}) {
  check(uint(now)&&uint(reserveProduction)&&reserveProduction<=10,'INVALID_LEDGER');
  if(ledgerComplete!==true)return 0;
  check(Array.isArray(attempts)&&attempts.every(t=>uint(t)&&t<=now),'INVALID_LEDGER');
  // Failed attempts count; keep boundary inclusive as conservative safeguard.
  return Math.max(0,10-attempts.filter(t=>t>=now-86400000).length-reserveProduction);
}
export function planBudget({source,used,legacyRemaining,requests,clarityAvailable=0}) {
  check(sources.includes(source)&&uint(used)&&uint(legacyRemaining)&&uint(clarityAvailable)&&clarityAvailable<=10,'INVALID_BUDGET');
  check(Array.isArray(requests),'INVALID_REQUESTS');
  // Reserve every possible page and retry, not just successful calls.
  let remaining=Math.max(0,policy[source]-used-legacyRemaining);
  if(source==='clarity')remaining=Math.min(remaining,clarityAvailable);
  const seen=new Set(),accepted=[],deferred=[];
  for(const r of requests){
    check(r&&typeof r.id==='string'&&/^[a-z][a-z_]{0,39}$/.test(r.id)&&!seen.has(r.id),'INVALID_REQUEST_ID');seen.add(r.id);
    check(uint(r.pages)&&r.pages>=1&&r.pages<=4&&uint(r.retries)&&r.retries<=1,'INVALID_REQUEST_COST');
    const cost=r.pages*(1+r.retries);
    if(cost<=remaining){accepted.push({id:r.id,cost});remaining-=cost;}else deferred.push({id:r.id,reason:'budget'});
  }
  return {accepted,deferred,remaining,activationAuthorized:false};
}
export function attemptGate({now,jwtExpires,leaseExpires,providerUsed,source,storageUsed,timeoutMs=8000,finalizeReserveMs=60000}) {
  check([now,jwtExpires,leaseExpires,providerUsed,storageUsed,timeoutMs,finalizeReserveMs].every(uint)&&sources.includes(source)&&timeoutMs>0&&finalizeReserveMs>=60000,'INVALID_GATE');
  if(providerUsed>=policy[source])return 'provider_budget';
  // One storage call reserved for finish; no automatic renewal.
  if(storageUsed>=policy.storage-1)return 'storage_budget';
  if(now+timeoutMs+finalizeReserveMs>=Math.min(jwtExpires,leaseExpires))return 'deadline';
  return 'allowed_in_simulation';
}
export function deriveOffline(response,derivers){
  check(Array.isArray(derivers)&&derivers.every(d=>typeof d.run==='function'&&typeof d.id==='string')&&new Set(derivers.map(d=>d.id)).size===derivers.length,'INVALID_DERIVERS');
  return derivers.map(d=>{try{return {id:d.id,state:'candidate',result:d.run(structuredClone(response)),activationAuthorized:false}}catch{return {id:d.id,state:'failed',error:'normalization_failed',activationAuthorized:false}}});
}
export function inspectFinishCandidate(outcomes,expectedKeys){
  check(Array.isArray(outcomes)&&Array.isArray(expectedKeys)&&expectedKeys.every(k=>typeof k==='string')&&new Set(expectedKeys).size===expectedKeys.length,'INVALID_BATCH');
  check(outcomes.length<=policy.maxOutcomes&&expectedKeys.length===outcomes.length,'OUTCOME_LIMIT_OR_GAP');
  const keys=new Set();
  for(const o of outcomes){
    check(o&&typeof o.key==='string'&&!keys.has(o.key)&&expectedKeys.includes(o.key),'OUTCOME_DUPLICATE_OR_UNKNOWN');keys.add(o.key);
    check(['ok','partial','no_data','failed','unavailable','not_configured'].includes(o.state)&&Array.isArray(o.rows)&&o.rows.length<=policy.maxRows,'INVALID_OUTCOME');
    check(o.state==='ok'?o.rows.length>0:o.state==='partial'?true:o.rows.length===0,'STATE_ROW_MISMATCH');
  }
  // Local screening only: not a proof of PostgreSQL JSONB serialized size.
  const bytes=new TextEncoder().encode(JSON.stringify(outcomes)).byteLength;
  check(bytes<=policy.maxCandidateBytes,'PAYLOAD_BUDGET');
  return {bytes,outcomes:outcomes.length,activationAuthorized:false,sqlByteLimitVerified:false};
}
