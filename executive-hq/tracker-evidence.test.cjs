'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {generateKeyPairSync} = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {configureTrackerReader,evidenceFromRows,SHEET_ID,QUEUE,TRACKER} = require('./tracker-evidence.cjs');
const {installHQ} = require('./owner-route.cjs');
const {isBossSsoSession,makeSessionTicket} = require('../ai-boss-owner-sso.js');

const queueHeader=['ASSIGNMENT ID','','','','STATUS IN QUEUE','','','','FINISHED UTC'];
const publicationHeader=['CURRENT STATE','PROOF / TEST'];
const row=(id,status,date)=>[id,'','','',status,'','','',date];
const date='2026-12-18 11:00:00', now=Date.parse('2026-12-18T19:06:49Z');
const queue=[queueHeader,row('1','completed',date),row('1','completed',date),
  row('2','failed',date),row('3','completed',''),row('4','completed',date),row('4','failed',date)];
const publications=[publicationHeader,
  ['PUBLISHED — confirmed','https://www.youtube.com/shorts/abcdefghijk https://youtu.be/abcdefghijk'],
  ['VERIFIED PUBLISHED — confirmed','https://facebook.com/papalife/posts/123. https://papalifecoach.com/shop'],
  ['NOT PUBLISHED','https://www.youtube.com/watch?v=11111111111'],
  ['PUBLISHED — removed','https://www.youtube.com/watch?v=22222222222'],
  ['SCHEDULED','https://www.youtube.com/watch?v=33333333333']];

test('counts proof-backed, distinct publications and completed queue items only',()=>{
 const x=evidenceFromRows(queue,publications,now);
 assert.equal(x.completed.value,1);
 assert.equal(x.promotions.value,2);
 assert.equal(x.promotions.asOf,'2026-12-18T19:06:49.000Z');
 assert.equal(x.revenue,undefined); assert.equal(x.orders,undefined);
});

test('missing or unexpectedly changed headers never become zero; actual empty valid input can',()=>{
 assert.deepEqual(evidenceFromRows([], [['NOT THE TRACKER']], now),{});
 assert.equal(evidenceFromRows([queueHeader], [publicationHeader], now).promotions.value,0);
});

test('runtime token uses only Sheets read scope, fetches two fixed ranges with GET, and caches',async()=>{
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const credentialJson=JSON.stringify({type:'service_account',client_email:'hq@staging.iam.gserviceaccount.com',
   private_key:privateKey.export({format:'pem',type:'pkcs8'}),token_uri:'https://not-used.example/'});
 let requests=0, timestamp=now;
 const read=configureTrackerReader({credentialJson,now:()=>timestamp,fetcher:async(url, opts)=>{
   requests++;
   assert.equal(opts.redirect,'error');
   if (requests===1) {
     assert.equal(String(url),'https://oauth2.googleapis.com/token');
     assert.equal(opts.method,'POST');
     const payload=JSON.parse(Buffer.from(opts.body.get('assertion').split('.')[1],'base64url'));
     assert.equal(payload.scope,'https://www.googleapis.com/auth/spreadsheets.readonly');
     assert.equal(payload.sub,undefined);
     return {ok:true,json:async()=>({access_token:'fixture-only',expires_in:3600})};
   }
   assert.equal(url.host,'sheets.googleapis.com');
   assert.equal(url.pathname,'/v4/spreadsheets/'+SHEET_ID+'/values:batchGet');
   assert.deepEqual(url.searchParams.getAll('ranges'),[QUEUE,TRACKER]);
   assert.equal(opts.method,'GET');
   assert.equal(opts.headers.Authorization,'Bearer fixture-only');
   return {ok:true,json:async()=>({spreadsheetId:SHEET_ID,valueRanges:[
     {range:"'LIVE ASSIGNMENT STATES'!A1:I1000",values:queue},
     {range:"'ASSIGNMENT TRACKER'!D1:E1000",values:publications}]})};
 }});
 assert.equal((await read()).promotions.value,2);
 timestamp+=59_999;
 assert.equal((await read()).completed.value,1);
 assert.equal(requests,2);
 timestamp++;
 await read();
 assert.equal(requests,3);
 assert.equal(configureTrackerReader({}),undefined);
});

test('staged route uses the existing signed owner session; rejects anonymous, altered, and expired cookies',async()=>{
 const volume=fs.mkdtempSync(path.join(os.tmpdir(),'hq-staging-test-'));
 const old=process.env.RAILWAY_VOLUME_MOUNT_PATH;
 process.env.RAILWAY_VOLUME_MOUNT_PATH=volume;
 try {
   let calls=0;
   const enabled=installHQ({enabled:true,isOwner:isBossSsoSession,loadEvidence:()=>{calls++;return evidenceFromRows(queue,publications,now)}});
   const signed=makeSessionTicket(Date.now(),volume);
   const expired=makeSessionTicket(Date.now()-9*3600*1000,volume);
   const attempt=async(handler, token)=>{
     const req={url:'/executive-hq',method:'GET',headers:token?{cookie:'__Host-ai-boss-sso-session='+token}:{}};
     const res={statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v},end(body){this.body=body}};
     assert.equal(await handler(req,res),true);
     return res;
   };
   assert.equal((await attempt(enabled)).statusCode,403);
   assert.equal((await attempt(enabled,signed+'x')).statusCode,403);
   assert.equal((await attempt(enabled,expired)).statusCode,403);
   assert.equal(calls,0);
   const owner=await attempt(enabled,signed);
   assert.equal(owner.statusCode,200);
   assert.match(owner.body,/Completed queue assignments: 1<small>/);
   assert.match(owner.body,/Published promotions recorded: 2<small>/);
   assert.match(owner.body,/Verified revenue: Unknown/);
   assert.equal(owner.headers['Cache-Control'],'private, no-store');
   assert.equal(owner.headers['X-Robots-Tag'],'noindex, nofollow');
   assert.equal(calls,1);
   const disabled=installHQ({isOwner:isBossSsoSession,loadEvidence:()=>{throw Error('unexpected')}});
   assert.equal((await attempt(disabled,signed)).statusCode,404);
 } finally {
   if(old===undefined) delete process.env.RAILWAY_VOLUME_MOUNT_PATH;
   else process.env.RAILWAY_VOLUME_MOUNT_PATH=old;
   fs.rmSync(volume,{recursive:true,force:true});
 }
});
