const {spawn}=require('node:child_process'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),net=require('node:net');
const {once}=require('node:events');
(async()=>{
  const reserve=net.createServer();reserve.listen(0,'127.0.0.1');await once(reserve,'listening');const port=reserve.address().port;await new Promise(r=>reserve.close(r));
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'ai-boss-pilot-http-'));
  const processHandle=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{PATH:process.env.PATH,PORT:String(port),RAILWAY_VOLUME_MOUNT_PATH:folder},stdio:['ignore','pipe','pipe']});
  function request(url,body,host='www.bossmobility.net',origin='https://www.bossmobility.net'){return new Promise((resolve,reject)=>{const q=http.request({host:'127.0.0.1',port,path:url,method:body===undefined?'GET':'POST',headers:{host,origin,'content-type':'application/json'}},r=>{let data='';r.on('data',c=>data+=c);r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,data}))});q.on('error',reject);q.end(body===undefined?undefined:JSON.stringify(body))})}
  try{
    let ready=false;for(let i=0;i<50;i++){try{await request('/');ready=true;break}catch{await new Promise(r=>setTimeout(r,100));}}assert(ready);
    const route='/api/sales-assistant-inquiry',body={name:'Pilot QA only',email:'pilot-test@example.invalid',need:'A synthetic sales assistant request.'};
    assert.equal((await request(route,body,'evil.invalid')).status,403);
    assert.equal((await request(route,body,'www.bossmobility.net','https://evil.invalid')).status,403);
    assert.equal((await request(route,{...body,website:'robot'})).status,400);
    assert.equal((await request(route,{...body,email:'bad@'})).status,400);
    const r=await request(route,body);assert.equal(r.status,200);const receipt=JSON.parse(r.data);assert.equal(receipt.saved,true);assert.equal(receipt.reply_requested,false);assert(r.data.includes('No personal reply was requested'));assert(!r.data.includes(body.email));
    assert.equal(JSON.parse((await request(route,body)).data).duplicate,true);
    const consent=JSON.parse((await request(route,{...body,follow_up_consent:true})).data);assert.equal(consent.reply_requested,true);assert(consent.message.includes('one-time reply'));
    const file=path.join(folder,'pilot-inquiries.ndjson');const rows=fs.readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);assert.equal(rows.length,2);assert(rows.every(r=>r.marketing_consent===false));
    assert.equal((await request('/api/website-inquiry-review')).status,401);assert.equal((await request('/api/website-inquiry-review')).headers['cache-control'],'no-store');
    const shell=await request('/website-inquiry-review');assert(!shell.data.includes(body.email));assert(shell.data.includes('Sales Assistant pilot inquiries'));
    const page=await request('/');assert(page.data.includes('id="visitorInquiry"'));assert(page.data.includes('id="pilotForm"'));assert(page.data.includes('mailto:info@bossmobility.net'));
    assert.equal((await request('/api/business-intake',{})).status,503);
    fs.renameSync(file,file+'.bak');fs.mkdirSync(file);const failure=await request(route,{...body,need:'A different request to test failing storage.'});assert.equal(failure.status,503);assert(JSON.parse(failure.data).error.includes('could not confirm'));
    console.log('PASS pilot actual HTTP: host/origin, spam, validation, consent, durable receipt, duplicate, no private public data, failed save, paid hold');
  }finally{processHandle.kill();fs.rmSync(folder,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
