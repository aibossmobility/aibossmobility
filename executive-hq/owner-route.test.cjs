'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {installHQ}=require('./owner-route.cjs');
function response(){return {headers:{},setHeader(k,v){this.headers[k]=v},end(v){this.body=v}}}
test('disabled route never reads evidence',async()=>{let r=response();assert.equal(await installHQ({isOwner:()=>true,loadEvidence:()=>{throw Error('unexpected')}})({url:'/executive-hq',method:'GET'},r),true);assert.equal(r.statusCode,404)});
test('unrelated route untouched',async()=>{let r=response();assert.equal(await installHQ({enabled:true})({url:'/shop',method:'GET'},r),false);assert.deepEqual(r.headers,{})});
test('non-GET rejected',async()=>{let r=response();await installHQ({enabled:true})({url:'/executive-hq',method:'POST'},r);assert.equal(r.statusCode,405)});
test('non-owner cannot read evidence',async()=>{let r=response(),reads=0;await installHQ({enabled:true,isOwner:()=>false,loadEvidence:()=>{reads++;return {}}})({url:'/executive-hq',method:'GET'},r);assert.equal(r.statusCode,403);assert.equal(reads,0)});
test('owner gets private no-store page',async()=>{let r=response();await installHQ({enabled:true,isOwner:()=>true,loadEvidence:()=>({})})({url:'/executive-hq?x=1',method:'GET'},r);assert.match(r.body,/AI BOSS/);assert.equal(r.headers['Cache-Control'],'private, no-store');assert.equal(r.headers['X-Robots-Tag'],'noindex, nofollow')});
