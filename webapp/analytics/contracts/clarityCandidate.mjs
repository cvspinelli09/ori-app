// Offline candidate only. No network, storage or authorization.
const groups = ['Traffic','ScrollDepth','DeadClickCount','RageClickCount','QuickbackClick','ScriptErrorCount','ErrorClickCount','ExcessiveScroll','EngagementTime'];
const fields = {
 Traffic:['totalSessionCount','distinctUserCount','totalBotSessionCount','pagesPerSessionPercentage'],
 ScrollDepth:['averageScrollDepth'], EngagementTime:['activeTime','totalTime']
};
const friction = ['pagesViews','sessionsCount','sessionsWithMetricPercentage','sessionsWithoutMetricPercentage','subTotal'];
const publicPaths = new Set(['/','/catalogo','/catalogo/pdf','/politica-de-privacidade']);
function number(v) {
 if(typeof v !== 'number' && (typeof v !== 'string' || !/^\d+(?:\.\d+)?$/.test(v))) return null;
 const n=Number(v); return Number.isFinite(n)&&n>=0&&n<=1e15?n:null;
}
export function catalogUrl(v){
 if(typeof v!=='string'||!/^https:\/\/catalogo\.ori\.com\.br(?:\/[^?#@\\\s]*)?$/i.test(v)) return null;
 const u=new URL(v); const raw=v.slice('https://catalogo.ori.com.br'.length)||'/';
 return raw===u.pathname&&publicPaths.has(raw)?{Host:'catalogo.ori.com.br',Path:raw}:null;
}
export function device(v){const map=new Map([['pc','desktop'],['desktop','desktop'],['mobile','mobile'],['tablet','tablet']]);return typeof v==='string'?map.get(v.toLowerCase())??null:null;}
export function normalizeClarity(input, dimension){
 if(!['URL','Device'].includes(dimension)||!Array.isArray(input)) throw Error('INVALID_INPUT');
 const result={dimension,groups:{},missingGroups:[],rejectedRows:0,duplicateGroups:0,duplicateRows:0,activationAuthorized:false};
 for(const name of groups){
  const found=input.filter(x=>x?.metricName===name);
  if(found.length!==1){if(found.length>1)result.duplicateGroups++; result.missingGroups.push(name);continue;}
  const rows=found[0].information;
  if(!Array.isArray(rows)||rows.length>1000){result.missingGroups.push(name);continue;}
  const accepted=new Map(), collisions=new Set();
  for(const row of rows){
   const dims=dimension==='URL'?catalogUrl(row?.URL!==undefined&&row?.Url!==undefined&&row.URL!==row.Url?null:(row?.URL??row?.Url)):device(row?.Device);
   if(!dims){result.rejectedRows++;continue;}
   const key=JSON.stringify(dims);
   if(accepted.has(key)||collisions.has(key)){accepted.delete(key);collisions.add(key);result.duplicateRows++;continue;}
   const metrics={};
   for(const f of fields[name]??friction){const n=number(row[f]);if(n!==null&&(!(f.includes('Percentage')&&f!=='pagesPerSessionPercentage')&&f!=='averageScrollDepth'||n<=100))metrics[f]=n;}
   accepted.set(key,{dimensions:dimension==='URL'?dims:{Device:dims},metrics});
  }
  result.groups[name]=[...accepted.values()];
 }
 return result;
}
