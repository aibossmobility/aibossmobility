'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {validMarketing,marketingFromRows,renderMarketing}=require('./marketing-snapshot.cjs');
const {createTrackerBridge,publishEvidence,INTAKE}=require('./tracker-bridge.cjs');
const now=Date.parse('2026-12-26T16:39:00Z');
const fixture={version:1,checked:'2026-12-26T16:38:00Z',from:'2026-12-01',through:'2026-12-25',facebook:{content:8,interactions:4,feedClicks:2,followers:100,followersDate:'2026-12-24',rows:24,contentDays:11,interactionDays:5,clickDays:3},instagram:{content:3,interactions:5,followers:200,followersDate:'2026-12-24',rows:23,contentDays:5,interactionDays:4},tiktok:{views:0,profileViews:0,followers:50,followersDate:'2026-12-24',rows:9,viewDays:1,profileViewDays:1},stripe:{intents:0,charges:0,refunds:0,grossUsdCents:0,refundUsdCents:0},crm:{status:'unverified'},attribution:{status:'unverified'}};
test('strict source schema, one canonical row, unknown vs zero',()=>{
 assert.equal(validMarketing(fixture,now),true);
 for(const x of [{...fixture,private:'data'},{...fixture,checked:'2030-01-01T00:00:00Z'},{...fixture,tiktok:{...fixture.tiktok,viewDays:26}},{...fixture,stripe:{...fixture.stripe,grossUsdCents:100}},{...fixture,crm:{status:'verified'}}])assert.equal(validMarketing(x,now),false);
 const row=['HQ MARKETING SNAPSHOT V1',JSON.stringify(fixture)],header=['CURRENT STATE','PROOF / TEST'];
 assert.deepEqual(marketingFromRows([header,row],now),fixture);assert.equal(marketingFromRows([header,row,row],now),null);
 const h=renderMarketing(fixture,String,now);assert.match(h,/Marketing intelligence/);assert.match(h,/one connected live account/);assert.match(h,/channel revenue attribution/);assert.match(h,/1 reported days/);
});
test('authorized bridge transport and denial of extra data',async()=>{
 const key='fixture.payload.signature',b=createTrackerBridge({verifyPublisher:async token=>token===key,now:()=>now});
 await publishEvidence({idToken:key,readAt:now,now:()=>now,evidence:{completed:{value:2},marketing:{snapshot:fixture}},fetcher:async(url,o)=>{
  const data=Buffer.from(o.body);const res={setHeader(){},end(){}};
  await b.receive({url:INTAKE,method:'POST',headers:{authorization:o.headers.Authorization,'content-type':'application/json','content-length':String(data.length)},async *[Symbol.asyncIterator](){yield data;}},res);
  return {status:res.statusCode};
 }});
 assert.deepEqual((await b.loadEvidence()).marketing.snapshot,fixture);
});
