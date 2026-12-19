'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {renderHQ}=require('./render.cjs'),{readStripeSnapshot}=require('./stripe-snapshot.cjs');
const fixture={version:1,from:'2025-12-01T08:00:00.000Z',through:'2025-12-12T08:20:00.000Z',checked:'2025-12-12T08:20:10.000Z',paymentCount:2,refundCount:1,grossUsdCents:5000,refundUsdCents:750};
async function page(isOwner,s){
 const r={headers:{},setHeader(k,v){this.headers[k]=v},end(b){this.body=b}};
 await renderHQ({},r,{isOwner:()=>isOwner,loadEvidence:async()=>({completed:{value:3,source:'Tracker',asOf:'fixture-time'}}),stripeSnapshot:readStripeSnapshot(JSON.stringify(s))});
 return r;
}
test('the Stripe snapshot is visible only to the owner',async()=>{
 const guest=await page(false,fixture);
 assert.equal(guest.statusCode,403);
 assert.doesNotMatch(guest.body,/Stripe|\$50/);
 const owner=await page(true,fixture);
 assert.match(owner.body,/Stripe-only snapshot/);
 assert.match(owner.body,/\$50\.00/);
 assert.match(owner.body,/\$42\.50/);
 assert.match(owner.body,/Verified revenue: Unknown/);
 assert.match(owner.body,/Completed queue assignments: 3/);
 assert.equal(owner.headers['Cache-Control'],'private, no-store');
});
test('verified zero differs from missing or invalid evidence',async()=>{
 const zero=await page(true,{...fixture,paymentCount:0,refundCount:0,grossUsdCents:0,refundUsdCents:0});
 assert.match(zero.body,/Captured payments: 0/);
 for(const bad of [null,{...fixture,grossUsdCents:-1},{...fixture,from:'2025-02-30T08:00:00.000Z'},{...fixture,checked:'2025-01-01T00:00:00.000Z'},{...fixture,rows:['private']}])
  assert.doesNotMatch((await page(true,bad)).body,/Stripe-only snapshot/);
});
