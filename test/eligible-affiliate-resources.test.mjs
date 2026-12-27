import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import {spawn} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";

const home=readFileSync(new URL("../public/service-transition.html",import.meta.url),"utf8");
const server=readFileSync(new URL("../server.js",import.meta.url),"utf8");
const section=home.match(/<section class="invitation" id="optional-provider-resources"[\s\S]*?<\/section>/)?.[0];
const eleven="https://try.elevenlabs.io/ooetjbgh9ydj";
const trellis="https://trellis.hortus.ai/sign-up?ref=HdygwSij";
test("home offers exactly the two approved manual tracked links with pre-click disclosure",()=>{
 assert.ok(section);
 for(const link of [eleven,trellis]){
  assert.equal(home.split(link).length-1,1);
  assert.ok(section.indexOf("Referral disclosure:")<section.indexOf(link));
  assert.ok(section.includes('href="'+link+'" rel="sponsored noopener noreferrer"'));
 }
 assert.match(section,/may receive compensation for qualifying referrals/);
 assert.match(section,/do not need to buy or subscribe/);
 assert.match(section,/Digital Twin does not promote or automate Trellis referrals/);
 assert.match(section,/visibility and revenue are not guaranteed/);
 assert.match(section,/not sponsored by, endorsed by, or affiliated with ElevenLabs except as an independent participant/);
 assert.doesNotMatch(section,/\$\d|% off|guaranteed income|<form|<script|<iframe/i);
 assert.equal(home.split("https://www.briankeithhill.com/ai-boss/music/").length-1,1);
 assert.match(server,/pausedPages=new Set\(\[[^\]]*"\/recommended-software-hosting"/);
 assert.match(server,/if\(!trellisOn\)return json\(res,404/);
});
test("isolated actual server serves new section on home; preserve every retired route and existing checkout gate", async()=>{
 const port=31867;
 // No production credentials, no external native APIs, no payment submission.
 const child=spawn(process.execPath,["server.js"],{cwd:new URL("..",import.meta.url),env:{PATH:process.env.PATH,PORT:String(port),NODE_ENV:"test"},stdio:["ignore","pipe","pipe"]});
 try{
  const base="http://127.0.0.1:"+port;
  let res;
  for(let i=0;i<40;i++){try{res=await fetch(base+"/");if(res.ok)break;}catch{}await delay(100);}
  const text=await res.text();
  assert.equal(res.status,200);assert.equal(text.split(eleven).length-1,1);assert.equal(text.split(trellis).length-1,1);
  for(const route of ["/explore","/explore.html","/recommended-software-hosting","/recommended-software-hosting.html"]){
   const response=await fetch(base+route);assert.equal(response.status,200);
   assert.equal(response.headers.get("x-robots-tag"),"noindex");assert.doesNotMatch(await response.text(),/optional-provider-resources/);
  }
  for(const route of ["/trellis-trial","/trellis-trial.html","/api/trellis-trial"]){
   assert.equal((await fetch(base+route)).status,404);
  }
  const payment=await fetch(base+"/api/payments/clarity-checkout");
  assert.equal(payment.status,200);assert.equal((await payment.json()).sales_paused,true);
 }finally{child.kill("SIGTERM");}
});
