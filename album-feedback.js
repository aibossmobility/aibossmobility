"use strict";
const fs=require("node:fs"),path=require("node:path");
const origins=new Set(["https://www.briankeithhill.com","https://briankeithhill.com"]);
const kinds=new Set(["listen_click","share_intent","share_copy","thumbs_up","thumbs_down","reaction_clear"]);
const trackRe=/^track-(0[1-9]|1[0-7])$/;
let windowStart=0,events=0;
function valid(x){
 return x&&typeof x==="object"&&trackRe.test(x.track)&&["A","B","both"].includes(x.version)&&kinds.has(x.kind)
 &&((x.kind.startsWith("thumbs_")||x.kind==="reaction_clear"||x.kind==="listen_click")?x.version!=="both":true);
}
function file(){return path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH||(fs.existsSync("/data")?"/data":path.join(__dirname,"data")),"big-impact-album-events.json");}
function read(p=file()){try{return JSON.parse(fs.readFileSync(p,"utf8"));}catch(e){if(e.code==="ENOENT")return {version:1,days:{}};throw e;}}
function record(x,p=file(),now=new Date()){
 if(!valid(x))return false;
 const d=read(p),day=now.toISOString().slice(0,10),key=x.track+":"+x.version+":"+x.kind;
 const counts=d.days[day]||(d.days[day]={});counts[key]=(counts[key]||0)+1;
 const cutoff=new Date(now.getTime()-90*86400000).toISOString().slice(0,10);
 for(const k of Object.keys(d.days))if(k<cutoff)delete d.days[k];
 fs.mkdirSync(path.dirname(p),{recursive:true});const temp=p+".tmp-"+process.pid;
 fs.writeFileSync(temp,JSON.stringify(d),{encoding:"utf8",mode:0o600});fs.renameSync(temp,p);return true;
}
function report(p=file()){
 const d=read(p),counts={};for(const date of Object.values(d.days))for(const [k,n] of Object.entries(date))counts[k]=(counts[k]||0)+n;
 return {album:"B.I.G. IMPACT",counts,definition:"Aggregate events, not unique people, completed plays, or current vote totals. Reactions can change; no individual identifiers are stored.",privacy:"Daily track, version and event counts only. No names, email, cookies or IP addresses retained."};
}
async function accept(req,res){
 const origin=String(req.headers.origin||"");
 const headers={"Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 const finish=(status)=>{res.writeHead(status,headers);res.end();};
 if(!origins.has(origin))return finish(403);
 headers["Access-Control-Allow-Origin"]=origin;
 headers["Access-Control-Allow-Methods"]="POST, OPTIONS";headers["Access-Control-Allow-Headers"]="Content-Type";
 if(req.method==="OPTIONS")return finish(204);
 if(req.method!=="POST")return finish(405);
 if(/bot\b|crawler|spider|headless|monitor/i.test(String(req.headers["user-agent"]||"")))return finish(204);
 const now=Date.now();if(now-windowStart>=60000){windowStart=now;events=0;}if(events>=1000)return finish(429);
 let raw="";try{for await(const part of req){raw+=part;if(raw.length>512)return finish(413);}}catch{return finish(400);}
 let x;try{x=JSON.parse(raw);}catch{return finish(400);}
 if(!valid(x))return finish(400);
 try{record({track:x.track,version:x.version,kind:x.kind});events++;return finish(204);}catch{return finish(503);}
}
function serve(req,res,authorized){
 const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
 if(!authorized){res.writeHead(401,headers);return res.end(JSON.stringify({error:"Owner sign-in required"}));}
 try{const body=report();res.writeHead(200,headers);return res.end(JSON.stringify(body));}catch{res.writeHead(503,headers);return res.end(JSON.stringify({error:"Temporarily unavailable"}));}
}
module.exports={accept,serve,record,report,valid};
