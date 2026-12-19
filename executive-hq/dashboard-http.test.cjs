'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {installHQ}=require('./owner-route.cjs');
const {isBossSsoSession,makeSessionTicket}=require('../ai-boss-owner-sso.js');

test('the HQ HTTP route shows the owner dashboard without exposing it to signed-out visitors', async () => {
  const volume=fs.mkdtempSync(path.join(os.tmpdir(),'hq-http-'));
  const old=process.env.RAILWAY_VOLUME_MOUNT_PATH;
  process.env.RAILWAY_VOLUME_MOUNT_PATH=volume;
  const server=http.createServer(installHQ({enabled:true,isOwner:isBossSsoSession,loadEvidence:()=>({
    completed:{value:12,source:'Fixture / queue',asOf:'2026-12-18T20:00:00Z'},
    promotions:{value:4,source:'Fixture / placements',asOf:'2026-12-18T20:00:00Z'}
  })}));
  try {
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const url='http://127.0.0.1:'+server.address().port+'/executive-hq';
    const guest=await fetch(url);
    assert.equal(guest.status,403);
    assert.equal(await guest.text(),'Forbidden');
    const cookie='__Host-ai-boss-sso-session='+makeSessionTicket(Date.now(),volume);
    const owner=await fetch(url,{headers:{cookie}});
    assert.equal(owner.status,200);
    assert.equal(owner.headers.get('cache-control'),'private, no-store');
    assert.match(owner.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    const page=await owner.text();
    assert.match(page,/Executive Headquarters/);
    assert.match(page,/Completed queue assignments: 12<small>/);
    assert.match(page,/Published promotions recorded: 4<small>/);
    assert.match(page,/Verified revenue: Unknown/);
    assert.match(page,/aria-label="HQ sections"/);
    assert.doesNotMatch(page,/<script/);
  } finally {
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    if(old===undefined)delete process.env.RAILWAY_VOLUME_MOUNT_PATH;
    else process.env.RAILWAY_VOLUME_MOUNT_PATH=old;
    fs.rmSync(volume,{recursive:true,force:true});
  }
});
