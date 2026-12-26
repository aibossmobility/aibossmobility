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

test('additional profiles are separate, source-backed, optional, and strict',()=>{
 const {validSocial}=require('./marketing-snapshot.cjs');
 const social={version:1,checked:'2026-12-26T16:38:00Z',instagramAiBoss:{followers:42,source:'public-profile'},linkedinAiBoss:{followers:900,source:'public-profile+buffer',sampleFrom:'2026-11-26',sampleThrough:'2026-12-25',samplePosts:3,likes:5,comments:1,likesReported:3,commentsReported:3},linkedinPapa:{followers:12,source:'public-page'}};
 const header=['CURRENT STATE','PROOF / TEST'], row=['HQ MARKETING SNAPSHOT V1',JSON.stringify(fixture)], extra=['HQ SOCIAL COVERAGE V1',JSON.stringify(social)];
 assert.equal(validSocial(social,now),true);
 for(const x of [{...social,unknown:'data'},{...social,checked:'2030-01-01T00:00:00Z'},{...social,linkedinAiBoss:{...social.linkedinAiBoss,commentsReported:4}},{...social,instagramAiBoss:{...social.instagramAiBoss,followers:-1}}])assert.equal(validSocial(x,now),false);
 const combined=marketingFromRows([header,row,extra],now);assert.deepEqual(combined.additionalChannels,social);assert.equal(validMarketing(combined,now),true);
 assert.equal(marketingFromRows([header,row,extra,extra],now).additionalChannels,undefined);
 assert.equal(marketingFromRows([header,row],now).additionalChannels,undefined);
 const html=renderMarketing(combined,String,now);
 for(const tag of ['AI Boss Instagram (@aibossmobility)','AI Boss LinkedIn (brian-hill-bossmobility)','Papa Life LinkedIn (papalifecoach Page)','Not complete profile analytics'])assert.ok(html.includes(tag));
});

test('YouTube native rolling and separate lifetime metrics, deduplicated and strict',()=>{
 const {validYoutube}=require('./marketing-snapshot.cjs');
 const studio={id:'UCabcdefghijklmnopqrstuv',name:'Fixture Papa',handle:'@FixturePapa',brand:'Papa Life',subscribers:4,views28d:'2.1K',watchHours28d:4.2};
 const pub={name:'Fixture Boss',handle:'@FixtureBoss',brand:'AI Boss Mobility',subscribers:3,videos:2,lifetimeViews:10,checked:'2026-12-26T16:38:00Z',source:'YouTube public channel'};
 const yt={version:1,checked:'2026-12-26T16:38:00Z',channels:[studio],source:'YouTube Studio native channel dashboard',windowDays:28,publicChannels:[pub]};
 const header=['CURRENT STATE','PROOF / TEST'], row=['HQ MARKETING SNAPSHOT V1',JSON.stringify(fixture)], extra=['HQ YOUTUBE COVERAGE V1',JSON.stringify(yt)];
 assert.equal(validYoutube(yt,now),true);
 for(const x of [{...yt,windowDays:7},{...yt,checked:'2030-01-01T00:00:00Z'},{...yt,channels:[{...studio,watchHours28d:-1}]},{...yt,channels:[{...studio,views28d:'<bad>'}]},{...yt,publicChannels:[{...pub,handle:'@fixturepapa'}]},{...yt,publicChannels:[{...pub,lifetimeViews:-1}]},{...yt,publicChannels:[{...pub,views28d:'4'}]}])assert.equal(validYoutube(x,now),false);
 const combined=marketingFromRows([header,row,extra],now);
 assert.deepEqual(combined.youtubeChannels,yt);assert.equal(validMarketing(combined,now),true);
 assert.equal(marketingFromRows([header,row,extra,extra],now).youtubeChannels,undefined);
 assert.equal(marketingFromRows([header,row],now).youtubeChannels,undefined);
 const html=renderMarketing(combined,String,now);
 for(const tag of ['@FixturePapa','@FixtureBoss','28-day views: 2.1K','Lifetime views: 10','Private 28-day analytics unverified','Engagement does not establish conversions or revenue'])assert.ok(html.includes(tag));
});
