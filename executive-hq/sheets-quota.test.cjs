'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {isSheetsQuota, protectSheetsLoader} = require('./sheets-quota.cjs');
const {installHQ} = require('./owner-route.cjs');

const req = { url:'/executive-hq', method:'GET' };
const res = () => ({statusCode:200, headers:{}, setHeader(k,v){this.headers[k]=v}, end(v){this.body=v}});
const hit = async handler => { const out=res(); assert.equal(await handler(req,out),true); return out; };

test('classifies quota responses without conflating missing permission', () => {
  assert.equal(isSheetsQuota({response:{status:429}}),true);
  assert.equal(isSheetsQuota({response:{status:403,data:{error:{errors:[{reason:'userRateLimitExceeded'}]}}}}),true);
  assert.equal(isSheetsQuota({response:{data:{error:{status:'RESOURCE_EXHAUSTED'}}}}),true);
  assert.equal(isSheetsQuota({response:{status:403,data:{error:{status:'PERMISSION_DENIED'}}}}),false);
  assert.equal(isSheetsQuota({status:404}),false);
});

test('simultaneous reads and cooldown do not hammer the provider; a later verified zero recovers', async () => {
  let now=0, calls=0;
  const read=protectSheetsLoader(async()=>{
    if (++calls===1) throw {code:429,message:'private provider details'};
    return { revenue:{value:0,source:'test ledger',asOf:'2026-12-18'} };
  }, {now:()=>now,cooldownMs:1000});
  const first=await Promise.all([read(),read(),read()]);
  assert.deepEqual(first,Array(3).fill({evidence:null,quotaLimited:true}));
  now=999;
  assert.equal((await read()).quotaLimited,true);
  assert.equal(calls,1);
  now=1000;
  assert.deepEqual(await read(),{evidence:{revenue:{value:0,source:'test ledger',asOf:'2026-12-18'}},quotaLimited:false});
  assert.equal(calls,2);
});

test('quota errors render an owner-only degraded page without fake totals or private error details', async () => {
  let calls=0;
  const handler=installHQ({enabled:true,isOwner:r=>r===req,loadEvidence:async()=>{
    calls++; throw Object.assign(new Error('private range and account details'),{code:429});
  }});
  const first=await hit(handler), second=await hit(handler);
  assert.equal(first.statusCode,200);
  assert.match(first.body,/temporarily rate-limited/);
  assert.match(first.body,/Verified revenue: Unknown/);
  assert.match(first.body,/Paid orders: Unknown/);
  assert.doesNotMatch(first.body,/private range|revenue: 0/);
  assert.equal(first.headers['Cache-Control'],'private, no-store');
  assert.equal(second.body,first.body);
  assert.equal(calls,1);
});

test('unwired or incomplete evidence remains unknown; source-backed numeric zero stays zero', async () => {
  const empty=await hit(installHQ({enabled:true,isOwner:()=>true}));
  assert.match(empty.body,/Business data is unavailable/);
  const loaded=await hit(installHQ({enabled:true,isOwner:()=>true,loadEvidence:()=>({
    revenue:{value:0,source:'test ledger',asOf:'2026-12-18'},
    orders:{value:'  ',source:'test ledger',asOf:'2026-12-18'},
    completed:{value:0,source:'  ',asOf:'2026-12-18'},
    promotions:{value:0,source:'test ledger'},
    oversight:{value:NaN,source:'test ledger',asOf:'2026-12-18'}
  })}));
  assert.match(loaded.body,/Verified revenue: 0<small>/);
  for(const label of ['Paid orders','Completed queue assignments','Published promotions recorded','Verification']) {
    assert.match(loaded.body,new RegExp(label+': Unknown'));
  }
});

test('non-quota data failures still fail closed; unauthorized requests never invoke the loader', async () => {
  const load=()=>{throw {status:403,message:'private provider details'}};
  assert.equal((await hit(installHQ({enabled:true,isOwner:()=>true,loadEvidence:load}))).statusCode,503);
  let calls=0;
  const guarded=await hit(installHQ({enabled:true,isOwner:()=>false,loadEvidence:()=>{calls++;throw {status:429}}}));
  assert.equal(guarded.statusCode,403);
  assert.equal(calls,0);
});
