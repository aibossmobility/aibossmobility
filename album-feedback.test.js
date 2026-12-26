const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{Readable}=require("node:stream");
const m=require("./album-feedback"),dir=fs.mkdtempSync(path.join(os.tmpdir(),"album-feedback-")),file=path.join(dir,"events.json");
process.env.RAILWAY_VOLUME_MOUNT_PATH=dir;
(async()=>{
 const x={track:"track-01",version:"A",kind:"thumbs_up",email:"not stored"};
 assert(m.valid(x)); assert(!m.valid({...x,track:"track-18"}));assert(!m.valid({...x,version:"both"}));
 assert(m.record(x,file));assert.equal(m.report(file).counts["track-01:A:thumbs_up"],1);assert(!fs.readFileSync(file,"utf8").includes("not stored"));
 function req(origin,method,body){const r=Readable.from(body?[JSON.stringify(body)]:[]);r.method=method;r.headers={origin,"user-agent":"Mozilla"};return r;}
 function res(){return {status:null,headers:null,body:null,writeHead(s,h){this.status=s;this.headers=h},end(b){this.body=b;}};}
 let r=res();await m.accept(req("https://evil.example","POST",x),r);assert.equal(r.status,403);
 r=res();await m.accept(req("https://www.briankeithhill.com","OPTIONS"),r);assert.equal(r.status,204);assert.equal(r.headers["Access-Control-Allow-Origin"],"https://www.briankeithhill.com");
 r=res();await m.accept(req("https://www.briankeithhill.com","POST",x),r);assert.equal(r.status,204);
 r=res();await m.accept(req("https://www.briankeithhill.com","POST",{...x,track:"xxx"}),r);assert.equal(r.status,400);
 r=res();m.serve({},r,false);assert.equal(r.status,401);
 r=res();m.serve({},r,true);assert.equal(r.status,200);assert(JSON.parse(r.body).privacy.includes("No names"));
 fs.rmSync(dir,{recursive:true});console.log("PASS: consent-free anonymous aggregate events, strict origin, allowed track/version/kind, owner-only report");
})().catch(e=>{console.error(e);process.exitCode=1;});
