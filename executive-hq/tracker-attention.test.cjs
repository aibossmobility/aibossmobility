'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {collectAttention,validAttention}=require('./tracker-attention.cjs');
const {createTrackerBridge,INTAKE,publishEvidence}=require('./tracker-bridge.cjs');
const {renderHQ}=require('./render.cjs');
const now=Date.parse('2025-06-13T12:00:00Z');
const identities=[['ASSIGNMENT','OWNER WORKER'],['ITEM-20250612 | Example lesson','Example operator'],['IDEA-20250612',''],['ORACLE-BRIDGE-20250612-1100PT | Daily report','Oracle'],['HOLD-20250512','Example owner'],['TASK-20250612 | Example decision','Example owner'],['DUP-20250612','Example owner'],['DUP-20250612','Example owner']];
const states=[['CURRENT STATE'],['LIVE — Example evidence; AUDIO QA FAILED — corrective release required'],['DISCOVERY TARGET'],['BLOCKED — this is a routine report'],['BLOCKED — this is stale'],['OWNER APPROVAL REQUIRED — verify at https://example.org/send and private@example.org'],['BLOCKED'],['RESOLVED']];
const items=collectAttention(identities,states,now);
function res(){return {setHeader(){},end(x){this.body=x}};}
test('uses recent affirmative blockers and separates owner decisions from routine reports',()=>{
 assert.equal(collectAttention([],states,now),undefined);
 assert.deepEqual(items.map(x=>[x.row,x.ownerDecision]),[[6,true],[2,false]]);
 assert.ok(items[0].blocker.includes('[redacted]'));
 assert.doesNotMatch(items[0].blocker,/example.org/);
 assert.equal(validAttention(items),true);
 assert.equal(validAttention([{...items[0],rawRows:['not permitted']}]),false);
});
test('legacy and attention snapshots share the private channel; unsupported payloads fail closed',async()=>{
 const token='part.body.sig';
 const b=createTrackerBridge({verifyPublisher:async t=>t===token,now:()=>now});
 const fetcher=async(url,o)=>{
  assert.equal(new URL(url).pathname,INTAKE);
  const r=res(),body=Buffer.from(o.body);
  assert.equal(await b.receive({url:INTAKE,method:'POST',headers:{authorization:o.headers.Authorization,'content-type':'application/json','content-length':String(body.length)},async *[Symbol.asyncIterator](){yield body;}},r),true);
  return {status:r.statusCode};
 };
 await publishEvidence({idToken:token,evidence:{completed:{value:3},attention:{items}},readAt:now,now:()=>now,fetcher});
 const proof=await b.loadEvidence();assert.deepEqual(proof.attention.items,items);
 const denied=res();await renderHQ({},denied,{isOwner:()=>false,loadEvidence:async()=>proof});
 assert.equal(denied.statusCode,403);assert.doesNotMatch(denied.body,/Example lesson/);
 const owner=res();await renderHQ({},owner,{isOwner:()=>true,loadEvidence:async()=>proof});
 assert.match(owner.body,/Needs your attention/);assert.match(owner.body,/Example lesson/);
 assert.match(owner.body,/range=A2:F2/);assert.match(owner.body,/No owner decision recorded/);
 const old=res();await renderHQ({},old,{isOwner:()=>true,loadEvidence:async()=>({completed:proof.completed})});
 assert.match(old.body,/Tracker attention data is unavailable/);
});
