'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {renderHQ}=require('./render.cjs');
function response(){return {headers:{},statusCode:200,body:'',setHeader(k,v){this.headers[k]=v},end(v){this.body=v}}}
test('default deny and no evidence access',async()=>{const res=response();let calls=0;await renderHQ({},res,{loadEvidence:()=>{calls++;return {}}});assert.equal(res.statusCode,403);assert.equal(calls,0);assert.equal(res.headers['Cache-Control'],'private, no-store')});
test('false or nonboolean owner denied',async()=>{for(const value of [false,1,'true',null]){const res=response();await renderHQ({},res,{isOwner:()=>value,loadEvidence:()=>{throw Error('must not run')}});assert.equal(res.statusCode,403)}});
test('authorized rendering preserves unknown and evidenced zero',async()=>{const res=response();await renderHQ({},res,{isOwner:()=>true,loadEvidence:()=>({revenue:{value:0,source:'test source',asOf:'test date'},orders:{value:12}})});assert.equal(res.statusCode,200);assert.match(res.body,/Verified revenue: 0<small>/);assert.match(res.body,/Paid orders: Unknown/);assert.match(res.body,/viewport/);assert.match(res.headers['Content-Security-Policy'],/frame-ancestors 'none'/)});
test('untrusted evidence escaped',async()=>{const res=response();await renderHQ({},res,{isOwner:()=>true,loadEvidence:()=>({revenue:{value:'<script>alert(1)</script>',source:'<img>',asOf:'&'}})});assert.doesNotMatch(res.body,/<script>|<img>/);assert.match(res.body,/&lt;script&gt;/)});
test('fail closed on authorization or data failure',async()=>{for(const deps of [{isOwner:()=>{throw Error('secret')}},{isOwner:()=>true,loadEvidence:()=>{throw Error('secret')}}]){const res=response();await renderHQ({},res,deps);assert.equal(res.statusCode,503);assert.equal(res.body,'Unavailable')}});
