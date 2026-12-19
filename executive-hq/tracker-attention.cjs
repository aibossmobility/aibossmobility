'use strict';
const MAX_ITEMS=3;
const LIMITS={title:135,owner:135,blocker:200};
const strip=(v,limit)=>String(v??'').replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]+/g,' ')
 .replace(/https?:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:sk_(?:live|test)|rk_(?:live|test)|ghp|rlwy_proj|ya29)[_.-][A-Za-z0-9_.-]+/gi,'[redacted]')
 .replace(/\s+/g,' ').trim().slice(0,limit);
const hasUnredacted=s=>/https?:\/\/|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:sk_(?:live|test)|rk_(?:live|test)|ghp|rlwy_proj|ya29)[_.-][A-Za-z0-9_.-]+|[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/i.test(s);
const ownerFlag=/^(?:AWAITING OWNER APPROVAL|OWNER APPROVAL (?:REQUIRED|NEEDED)|OWNER DECISION (?:REQUIRED|NEEDED|HOLD)|NEEDS OWNER DECISION)\b/i;
const blocked=/^(?:BLOCKED|NOT DELIVERED|PAUSED FOR APPROVAL|FAILED)\b|(?:^|[;—])\s*(?:AUDIO QA FAILED|RELEASE BLOCKED|BLOCKED)\b/i;
const closed=/\b(?:CANCELLED|CANCELED|CANCELLATION|RESOLVED|SUPERSEDED)\b/i;
function recordDay(value) {
 const m=String(value||'').match(/(?:^|[^0-9])(20\d{2})-?(0[1-9]|1[0-2])-?(0[1-9]|[12]\d|3[01])(?!\d)/);
 if(!m)return NaN;
 const iso=m[1]+'-'+m[2]+'-'+m[3]+'T12:00:00.000Z', at=Date.parse(iso);
 return Number.isFinite(at)&&new Date(at).toISOString()===iso?at:NaN;
}
function collectAttention(identity,states,now=Date.now()) {
 if(identity?.[0]?.[0]!=='ASSIGNMENT'||identity?.[0]?.[1]!=='OWNER WORKER'||states?.[0]?.[0]!=='CURRENT STATE')return undefined;
 const seen=new Set(), out=[];
 for(let i=identity.length-1;i>0;i--){
  const [rawTitle,rawOwner]=identity[i]||[], normalized=String(rawTitle||'').trim();
  if(!normalized||/^ORACLE-BRIDGE-20\d{6}-\d{4}PT\b/i.test(normalized))continue;
  const key=normalized.split('|')[0].trim().toUpperCase();
  if(seen.has(key))continue;
  seen.add(key);
  const date=recordDay(normalized), status=String(states[i]?.[0]||'').trim();
  if(!Number.isFinite(date)||date>now+18*3600000||now-date>7*86400000||!status||closed.test(status))continue;
  const ownerDecision=ownerFlag.test(status);
  if(!ownerDecision&&!blocked.test(status))continue;
  const title=strip(normalized.split('|')[1]||normalized,LIMITS.title);
  const owner=strip(rawOwner,LIMITS.owner);
  const blocker=strip(status,LIMITS.blocker);
  if(!title||!blocker)continue;
  out.push({row:i+1,title,owner,blocker,ownerDecision});
 }
 return out.sort((a,b)=>Number(b.ownerDecision)-Number(a.ownerDecision)||b.row-a.row).slice(0,MAX_ITEMS);
}
function validAttention(list) {
 if(!Array.isArray(list)||list.length>MAX_ITEMS)return false;
 const rows=new Set();
 return list.every(x=>{
   if(!x||Array.isArray(x)||Object.keys(x).length!==5||
     !Number.isSafeInteger(x.row)||x.row<2||x.row>50000||rows.has(x.row)||
     typeof x.ownerDecision!=='boolean'||
     !Object.entries(LIMITS).every(([k,limit])=>typeof x[k]==='string'&&x[k].length<=limit&&!hasUnredacted(x[k]))||
     !x.title.trim()||!x.blocker.trim())return false;
   rows.add(x.row);return true;
 });
}
module.exports={collectAttention,validAttention};
