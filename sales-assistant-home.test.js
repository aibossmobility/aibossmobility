const assert=require("node:assert/strict");
const fs=require("node:fs");
const {isPilotHome}=require("./sales-assistant-home");
const {cases,qualify,proposalFor}=require("./public/sales-assistant-pilot-engine");
for(const host of ["bossmobility.net","www.bossmobility.net","BOSSMOBILITY.NET:443"])for(const path of ["/","/index","/index.html"])assert.equal(isPilotHome(host,path),true);
for(const host of ["ai.bossmobilelifecoach.com","papalifecoach.com","hq.bossmobilelifecoach.com","bossmobility.net.evil.example","localhost",""])assert.equal(isPilotHome(host,"/"),false);
for(const path of ["/api/business-intake","/api/paypal/create-order","/purchase-help","/business-clarity-resources"])assert.equal(isPilotHome("bossmobility.net",path),false);
assert.ok(fs.readFileSync("server.js","utf8").includes('require("./sales-assistant-home").isPilotHome(req.headers.host,route)'));
let html=fs.readFileSync("public/sales-assistant-pilot.html","utf8");
assert.ok(html.includes("mailto:info@bossmobility.net?subject=AI%20Boss%20Sales%20Assistant%20Pilot%20Inquiry"));
assert.ok(html.includes("No purchase, signup, or charge is required"));
assert.ok(html.includes("Please do not enter personal or customer information"));
assert.ok(!html.includes("Owner-only service preview"));
for(const c of cases){assert.equal(qualify(c).route,c.expected);assert.equal(Boolean(proposalFor(c)),c.expected==="QUALIFIED");}
assert.equal(proposalFor({...cases[8],optOut:true}),null);
assert.equal(proposalFor({...cases[8],permission:false}),null);
console.log("PASS 9 sample routes, consent gates, 19 hostname/path checks, private input warning, no payment, visitor-initiated email");
