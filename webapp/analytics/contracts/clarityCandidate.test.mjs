import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeClarity,catalogUrl,device} from './clarityCandidate.mjs';
const u='https://catalogo.ori.com.br/catalogo';
const group=(metricName,information)=>({metricName,information});
test('device PC normalization',()=>{assert.equal(device('PC'),'desktop');assert.equal(device('unknown'),null);});
test('host and privacy boundary',()=>{assert.deepEqual(catalogUrl(u),{Host:'catalogo.ori.com.br',Path:'/catalogo'});for(const x of ['https://ori.com.br/catalogo',u+'?x=1',u+'#x',u+'/../catalogo',u+'/123','https://catalogo.ori.com.br.evil.test/catalogo'])assert.equal(catalogUrl(x),null);});
test('zero, missing, invalid and no unknown fields',()=>{const r=normalizeClarity([group('DeadClickCount',[{URL:u,subTotal:'0',sessionsCount:'3',pagesViews:-1,sessionsWithMetricPercentage:101,secret:'x'}])],'URL');assert.deepEqual(r.groups.DeadClickCount[0].metrics,{sessionsCount:3,subTotal:0});assert.equal(r.activationAuthorized,false);});
test('duplicate canonical keys discarded',()=>{const r=normalizeClarity([group('Traffic',[{Device:'PC',totalSessionCount:3},{Device:'desktop',totalSessionCount:4}])],'Device');assert.deepEqual(r.groups.Traffic,[]);assert.equal(r.duplicateRows,1);});
test('duplicate groups fail closed',()=>{const g=group('Traffic',[{URL:u,totalSessionCount:1}]);const r=normalizeClarity([g,g],'URL');assert.equal(r.groups.Traffic,undefined);assert.equal(r.duplicateGroups,1);});
test('new metrics preserved separately without inferred units',()=>{const r=normalizeClarity([group('EngagementTime',[{URL:u,activeTime:'12',totalTime:'15'}]),group('ErrorClickCount',[{URL:u,subTotal:'2'}]),group('ExcessiveScroll',[{URL:u,subTotal:'1'}])],'URL');assert.equal(r.groups.EngagementTime[0].metrics.activeTime,12);assert.equal(r.groups.ErrorClickCount[0].metrics.subTotal,2);assert.equal(r.groups.ExcessiveScroll[0].metrics.subTotal,1);});

test('prototype names are not devices',()=>{for(const v of ['constructor','__proto__','toString'])assert.equal(device(v),null);});
