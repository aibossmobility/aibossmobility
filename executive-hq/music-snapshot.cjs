'use strict';
// Music OS: publish only fixed, bounded aggregate fields. No row text, identities,
// private evidence links, master media, credentials, or payment records leave Sheets.
const OPS="'MUSIC OPERATIONS'!A1:I80";
const EVENTS="'MUSIC EVIDENCE'!A1:I1000";
const PROJECTS={'B.I.G. IMPACT':'big','Papa Life Music Room':'papa','Papa Life Music / B.I.G. IMPACT':'shared'};
const fields=['bigWorks','bigVersions','papaTracks','bigPosts','papaPosts','bigReplies','papaReplies','bigInquiries','papaInquiries','sharedInquiries','registrationInquiries'];
const str=v=>String(v??'').trim();
const count=v=>/^(?:0|[1-9]\d{0,3})$/.test(str(v))?Number(v):null;
function sameHeader(row, expected){return expected.every((x,i)=>str(row?.[i])===x);}
function validMusic(m){
  return !!m&&typeof m==='object'&&!Array.isArray(m)&&Object.keys(m).length===fields.length&&fields.every(k=>Object.hasOwn(m,k)&&(m[k]===null||Number.isSafeInteger(m[k])&&m[k]>=0&&m[k]<=10000));
}
function musicFromRows(ops,events){
  if(!sameHeader(ops?.[2],['Project','Catalog / public listening','Verified posts logged','Genuine replies logged','Verified paid royalties logged','Current next action','Rights / distribution'])||
     !sameHeader(events?.[2],['Date (PT)','Project','Workstream','Event type','Count / amount','Status','Evidence link','Result / next step','Unique event ID'])||
     events.length>=1000||ops.length>=80) return null;
  const big=ops.slice(3).find(r=>str(r[0])==='B.I.G. IMPACT');
  const papa=ops.slice(3).find(r=>str(r[0])==='Papa Life Music Room');
  if(!big||!papa)return null;
  const m=Object.fromEntries(fields.map(k=>[k,0]));
  const catalog=str(big[6]).match(/^(\d+) lyric works; (\d+) listening versions\b/);
  m.bigWorks=catalog?count(catalog[1]):null;
  m.bigVersions=catalog?count(catalog[2]):null;
  const header=ops.findIndex(r=>sameHeader(r,['Track','Listen','Published catalog credit']));
  let p=0;
  if(header>=0){for(const r of ops.slice(header+1)){if(!str(r[0])||str(r[1])!=='Listen')break;p++;}}
  m.papaTracks=header>=0&&p>0?p:null;
  const seen=new Map();
  for(const r of events.slice(3)){
    if(!r.some(v=>str(v)))continue;
    const lane=Object.hasOwn(PROJECTS,str(r[1]))?PROJECTS[str(r[1])]:null;
    if(!lane)continue;
    const status=str(r[5]),type=str(r[3]),id=str(r[8]),n=count(r[4]);
    if(!id||id.length>200)return null;
    const signature=JSON.stringify([lane,status,type,n]);
    if(seen.has(id)){if(seen.get(id)!==signature)return null;continue;}
    seen.set(id,signature);
    if(status!=='Verified')continue;
    const key=type==='Published'&&lane!=='shared'?lane+'Posts':
      type==='Listener reply'&&lane!=='shared'?lane+'Replies':
      type==='Inquiry sent'?lane+'Inquiries':
      type==='Registration inquiry'?'registrationInquiries':null;
    if(key){if(n===null||!/^https:\/\//.test(str(r[6])))return null;m[key]+=n;}
  }
  // A/B metadata must be backed by the verified catalog count, rather than inferred.
  const audit=events.slice(3).find(r=>str(r[1])==='B.I.G. IMPACT'&&str(r[3])==='Catalog audit'&&str(r[5])==='Verified');
  if(!audit||count(audit[4])!==m.bigWorks){m.bigWorks=null;m.bigVersions=null;}
  return validMusic(m)?m:null;
}
const HQ_ICON='<svg viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true"><path d="M5 18 24 6l19 12M8 19h32M11 21v17m9-17v17m8-17v17m9-17v17M6 39h36M4 44h40" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24" cy="13" r="2" fill="currentColor"/></svg>';
const icons={
  albums:'<path d="M24 5a19 19 0 1 0 0 38 19 19 0 0 0 0-38Zm0 13a6 6 0 1 0 0 12 6 6 0 0 0 0-12ZM13 20a12 12 0 0 1 7-7m8 22a12 12 0 0 0 7-7"/>',
  audience:'<path d="M8 27v-4a16 16 0 0 1 32 0v4M8 27h9v13H8a4 4 0 0 1-4-4v-5a4 4 0 0 1 4-4Zm32 0h-9v13h9a4 4 0 0 0 4-4v-5a4 4 0 0 0-4-4Z"/>',
  distribution:'<path d="M24 24v18m-9 0h18M14 14a14 14 0 0 0 0 20m20-20a14 14 0 0 1 0 20M7 7a24 24 0 0 0 0 34M41 7a24 24 0 0 1 0 34"/><circle cx="24" cy="24" r="4"/>',
  marketing:'<path d="M6 17h13L40 7v34L19 31H6zM15 31l4 12h8l-5-12"/>',
  rights:'<path d="m24 4 16 7v13c0 9-6 16-16 21C14 40 8 33 8 24V11zM16 24l5 5 11-12"/>',
  royalties:'<path d="M5 12h33a5 5 0 0 1 5 5v22H5zM5 12l29-7v7M33 22h10v10H33a5 5 0 0 1 0-10z"/>',
  team:'<circle cx="24" cy="14" r="7"/><path d="M10 40v-5a14 14 0 0 1 28 0v5M6 15a6 6 0 0 1 0 12M42 15a6 6 0 0 0 0 12"/>',
  performance:'<path d="M6 42h36M10 37V25h7v12m8 0V17h7v20m8 0V7h4v30"/>'
};
function icon(k){return '<svg viewBox="0 0 48 48" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[k]+'</svg>';}
function isMusicView(url){return typeof url==='string'&&url.split('?')[0]==='/executive-hq'&&new URL(url,'https://hq.bossmobilelifecoach.com').searchParams.get('view')==='music';}
function renderMusic(snapshot,asOf){
  const m=validMusic(snapshot)?snapshot:null;
  const num=k=>m&&m[k]!==null?String(m[k]):'Unknown';
  const sum=(...keys)=>m&&keys.every(k=>m[k]!==null)?String(keys.reduce((t,k)=>t+m[k],0)):'Unknown';
  const metric=(n,label)=>'<div class="metric"><strong>'+n+'</strong><span>'+label+'</span></div>';
  const card=(k,name,value,color,body,open=false)=>'<details class="card" style="--accent:'+color+'"'+(open?' open':'')+'><summary>'+icon(k)+'<span>'+name+'</span><b>'+value+'</b></summary><div class="inside">'+body+'</div></details>';
  const date=m&&typeof asOf==='string'&&Number.isFinite(Date.parse(asOf))?new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Los_Angeles'}).format(new Date(asOf))+' PT':'Unavailable';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Music Command Center | Executive HQ</title><style>'+
    ':root{color-scheme:dark;font:17px/1.5 system-ui,sans-serif;color:#f6f4eb;background:#101613}*{box-sizing:border-box}body{margin:0}main{max-width:1000px;margin:auto;padding:20px}h1{font-size:clamp(28px,5vw,46px);line-height:1.1;margin:14px 0;color:#e6c45d}h2{margin:8px 0;font-size:19px}p{margin:6px 0}a{color:#e6c45d}a:focus-visible,summary:focus-visible{outline:3px solid #e6c45d;outline-offset:3px}.top{display:flex;align-items:center;gap:12px;text-decoration:none;font-weight:750}.meta{color:#bfd1c3;font-size:14px}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:20px;align-items:start}.card{border:1px solid #415145;background:#202b25;border-radius:16px;min-width:0}.card[open]{border-color:var(--accent)}summary{min-height:145px;padding:15px;cursor:pointer;display:flex;flex-direction:column;gap:7px;list-style:none;color:var(--accent);overflow-wrap:anywhere}summary::-webkit-details-marker{display:none}summary span{font-size:clamp(16px,3vw,20px);font-weight:750;color:#fff}summary b{font-size:17px}summary:after{content:"Show details +";font-size:12px;color:#bfd1c3;display:block}.card[open] summary:after{content:"Hide details −"}.inside{border-top:1px solid #415145;padding:14px;overflow-wrap:anywhere}.metric{display:flex;flex-direction:column;margin:8px 0;padding:10px;background:#101613;border-radius:10px}.metric strong{font-size:25px;color:#e6c45d}.metric span{font-size:14px}.listen{display:inline-block;border-radius:8px;background:#e6c45d;color:#101613;text-decoration:none;font-weight:750;padding:10px 14px;margin:6px 0 14px}.notice{padding:12px;background:#30281a;border-radius:12px;color:#f1dca0}.foot{font-size:13px;color:#bfd1c3;margin-top:18px}@media(max-width:360px){main{padding:12px}.grid{grid-template-columns:1fr}}'+
    '</style></head><body><main><a class="top" href="/executive-hq">'+HQ_ICON+' Executive HQ</a><h1>Music Command Center</h1><p class="meta">Private owner dashboard · Source read '+date+'</p>'+
    (!m?'<p class="notice">Music records are unavailable or stale. No missing figure is treated as zero. The current catalog links are available.</p>':'')+
    '<div class="grid">'+
    card('albums','Album Library','2 collections','#e6c45d','<h2>B.I.G. IMPACT</h2><p>'+num('bigWorks')+' songs · '+num('bigVersions')+' versions</p><a class="listen" href="https://www.briankeithhill.com/ai-boss/music/">▶ Listen</a><h2>Papa Life Music Room</h2><p>'+num('papaTracks')+' recordings</p><a class="listen" href="https://papalifecoach.com/music-room">▶ Listen</a>')+
    card('audience','Audience',sum('bigReplies','papaReplies')+' recorded replies','#61d6a2',metric(num('bigReplies'),'B.I.G. IMPACT')+metric(num('papaReplies'),'Papa Life')+'<p>Genuine replies, not lifetime streams.</p>')+
    card('distribution','Distribution',sum('bigInquiries','papaInquiries','sharedInquiries')+' inquiries sent','#7ab9f5',metric(num('bigInquiries'),'B.I.G. IMPACT only')+metric(num('papaInquiries'),'Papa Life only')+metric(num('sharedInquiries'),'Both collections (counted once)')+'<p>Inquiries do not establish acceptance or airplay.</p>')+
    card('marketing','Marketing',sum('bigPosts','papaPosts')+' published gifts','#f4a66b',metric(num('bigPosts'),'B.I.G. IMPACT')+metric(num('papaPosts'),'Papa Life')+'<p>Verified recorded publications; not sales.</p>')+
    card('rights','Copyright',num('registrationInquiries')+' inquiries','#c3a6ff','<p>Registration and contributor rights require separate confirmation.</p>')+
    card('royalties','Royalties','Not verified','#e6c45d','<p>Paid royalty receipts require independently reconciled provider statements. Free listening remains available; paid release is on hold.</p>')+
    card('team','AI Music Team','6 responsibilities','#f18e8e','<p>Catalog: Oracle</p><p>Copyright & royalties: Copyright watch</p><p>Discovery, listener intelligence & engagement: Audience workflow</p><p>Independent quality control: Papa Life AI Boss</p>')+
    card('performance','Performance','Recorded results','#61d6a2',metric(sum('bigPosts','papaPosts'),'Published gifts')+metric(sum('bigInquiries','papaInquiries','sharedInquiries'),'Distribution inquiries')+metric(sum('bigReplies','papaReplies'),'Genuine replies'),true)+
    '</div><p class="foot">Music Operations and Music Evidence · Separate collections, no duplicate inquiry counting. Read time is not an event date. <a href="/executive-hq?view=music">Refresh visual view</a></p></main></body></html>';
}
module.exports={OPS,EVENTS,musicFromRows,validMusic,isMusicView,renderMusic,HQ_ICON};
