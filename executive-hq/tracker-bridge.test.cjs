'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {INTAKE,createTrackerBridge,publishEvidence}=require('./tracker-bridge.cjs');
const key='fixture.payload.signature';
const verifyPublisher=async token=>token===key;
const t0=Date.now();
const snap=(readAt=t0,metrics={completed:3,promotions:0})=>({version:1,readAt,metrics});
function request(obj,{method='POST',secret=key,url=INTAKE,type='application/json'}={}) {
 const data=Buffer.from(JSON.stringify(obj));
 return {url,method,headers:{authorization:'Bearer '+secret,'content-type':type,'content-length':String(data.length)},
  async *[Symbol.asyncIterator](){yield data;}};
}
async function send(b,obj,opt){
 const r={out:{},setHeader(k,v){this.out[k]=v;},end(){}};
 const handled=await b.receive(request(obj,opt),r);
 return {status:r.statusCode,handled,headers:r.out};
}
test('starts dark without a workload verifier',()=>assert.equal(createTrackerBridge(),null));
test('guests cannot submit or retrieve tracker totals',async()=>{
 const b=createTrackerBridge({verifyPublisher,now:()=>t0});
 assert.equal((await send(b,snap(),{method:'GET'})).status,404);
 assert.equal((await send(b,snap(),{secret:'different.payload.signature'})).status,404);
 assert.equal((await send(b,snap(),{url:'/executive-hq'})).handled,false);
 assert.equal(await b.loadEvidence(),null);
});
test('accepts only fresh aggregate metrics and preserves a verified zero',async()=>{
 let now=t0; const b=createTrackerBridge({verifyPublisher,now:()=>now});
 assert.equal((await send(b,snap(t0,{transactions:4}))).status,422);
 assert.equal((await send(b,snap(t0,{completed:3,rawRows:[1,2]}))).status,422);
 assert.equal((await send(b,snap(t0-300000))).status,422);
 assert.equal((await send(b,snap(t0+30000))).status,422);
 assert.equal((await send(b,snap())).status,204);
 assert.equal((await send(b,snap())).status,409);
 const e=await b.loadEvidence();
 assert.equal(e.completed.value,3); assert.equal(e.promotions.value,0);
 assert.equal(e.completed.asOf,new Date(t0).toISOString());
 now=t0+75*60_000; assert.equal(await b.loadEvidence(),null);
});
test('publisher transfers only totals to the fixed HTTPS origin',async()=>{
 await publishEvidence({idToken:key,readAt:t0,now:()=>t0,evidence:{completed:{value:2,rows:['private']},revenue:{value:9}},
  fetcher:async(u,o)=>{
    assert.equal(u,'https://hq.bossmobilelifecoach.com'+INTAKE);
    assert.equal(o.redirect,'error');
    assert.deepEqual(JSON.parse(o.body),snap(t0,{completed:2}));
    assert.equal(o.headers.Authorization,'Bearer '+key);
    return {status:204};
  }});
});
test('publisher rejects unavailable metrics instead of fabricating zeros',async()=>{
 await assert.rejects(publishEvidence({idToken:key,readAt:t0,now:()=>t0,evidence:{},fetcher:()=>assert.fail('no fetch')}));
});
