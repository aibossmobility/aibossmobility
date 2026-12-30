const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const validEmail=email=>typeof email==='string'&&email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
function readRecords(file) {
  if(!fs.existsSync(file))return [];
  return fs.readFileSync(file,'utf8').split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
}
function createQueue(directory,now=()=>Date.now()) {
  const file=path.join(directory,'guide-inquiries.ndjson');
  return {
    save(raw) {
      const normalize=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
      const name=normalize(raw.name,160),email=typeof raw.email==="string"?raw.email.trim().toLowerCase():"",organization=normalize(raw.organization,240),need=normalize(raw.need,3000);
      if(!name||!validEmail(email))return {error:'Enter your name and a valid email.',status:400};
      if(raw.website)return {error:'Unable to accept this submission.',status:400};
      const submitted=now(), fields={name,email,organization,need};
      fs.mkdirSync(directory,{recursive:true});
      const previous=readRecords(file).find(r=>submitted-Date.parse(r.submitted_at)<900000&&Object.entries(fields).every(([k,v])=>r[k]===v)&&r.follow_up_consent===(raw.follow_up_consent===true));
      if(previous)return {record:previous,duplicate:true};
      const record={id:crypto.randomUUID(),...fields,record_type:'guide_request',source:'AI Boss Mobility Website',resource:'Free AI & Tech Language Guide',marketing_consent:false,follow_up_consent:raw.follow_up_consent===true,review_status:'unverified',submitted_at:new Date(submitted).toISOString()};
      fs.appendFileSync(file,JSON.stringify(record)+'\n',{encoding:'utf8',mode:0o600});
      return {record,duplicate:false};
    },
    list(){return readRecords(file).reverse();}
  };
}
module.exports={createQueue,readRecords,validEmail};
