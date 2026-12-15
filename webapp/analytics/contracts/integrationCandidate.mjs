import {normalizeClarity} from './clarityCandidate.mjs';
import {normalizeCloudflareCandidate} from './cloudflareCandidate.mjs';
import {normalizeCandidate} from './ga4Candidate.mjs';
import {validateCandidateRows} from './contractValidator.mjs';
import {planBudget,attemptGate,deriveOffline,inspectFinishCandidate} from './orchestrationCandidate.mjs';
// Offline only: never returns a persistence authorization or calls a provider.
export function simulateCandidate({registry,source,report,response,day,window,options={},budget,gate}) {
 const plan=planBudget({...budget,source,requests:[{id:report,pages:source==='ga4'?4:1,retries:0}]});
 if(!plan.accepted.length)return {state:'deferred',activationAuthorized:false};
 if(attemptGate({...gate,source})!=='allowed_in_simulation')return {state:'deferred',activationAuthorized:false};
 const [derived]=deriveOffline(response,[{id:report,run:input=>{
  if(source==='clarity')return normalizeClarity(input,options.dimension);
  if(source==='ga4')return normalizeCandidate(registry,report,day,input,{...options,validateRows:validateCandidateRows});
  if(source==='cloudflare')return normalizeCloudflareCandidate(report,input,window);
  throw Error('SOURCE_UNKNOWN');
 }}]);
 if(derived.state==='failed')return {state:'failed',activationAuthorized:false};
 const result=derived.result;
 // Clarity groups have unresolved units/denominators; do not fabricate unified rows.
 if(source==='clarity')return {state:'diagnostic_only',result,activationAuthorized:false};
 if(!validateCandidateRows(registry,source,report,result.rows))throw Error('CONTRACT_INVALID');
 const screening=inspectFinishCandidate([{key:report,state:result.rows.length?'ok':'no_data',rows:result.rows}],[report]);
 return {state:'candidate_only',result,screening,activationAuthorized:false};
}
