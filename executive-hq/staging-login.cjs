'use strict';
const crypto = require('node:crypto');
const {makeSessionTicket} = require('../ai-boss-owner-sso.js');
const STATE_COOKIE='__Host-hq-oauth-attempt';
const SESSION_COOKIE='__Host-ai-boss-sso-session';
const START='/auth/hq/start', CALLBACK='/auth/hq/callback';
const OWNER='brian@bossmobility.net', DOMAIN='bossmobility.net';
const TTL=300, SESSION_TTL=8*60*60;
const token=()=>crypto.randomBytes(32).toString('base64url');
function cookie(name,value,age) {
  return name+'='+value+'; Path=/; Max-Age='+age+'; HttpOnly; Secure; SameSite=Lax';
}
function getCookie(req,name){
  for(const part of String(req.headers.cookie||'').slice(0,8000).split(';')){
    const i=part.indexOf('=');
    if(i>0&&part.slice(0,i).trim()===name)return part.slice(i+1).trim();
  }
  return '';
}
function matches(a,b){
  return typeof a==='string'&&typeof b==='string'&&a.length===b.length&&
    /^[A-Za-z0-9_-]+$/.test(a)&&/^[A-Za-z0-9_-]+$/.test(b)&&
    crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
}
function privacy(res) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
}
function config(env=process.env){
  if(env.RAILWAY_ENVIRONMENT_ID!=='b0b49912-8d16-4d17-a47b-96ba5ec9d7fb'||
     env.HQ_STAGING_AUTH_ENABLED!=='true')return null;
  const origin=env.HQ_STAGING_ORIGIN;
  if(origin!=='https://hq.bossmobilelifecoach.com'||
     !/^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$/.test(env.HQ_GOOGLE_CLIENT_ID||'')||
     typeof env.HQ_GOOGLE_CLIENT_SECRET!=='string'||env.HQ_GOOGLE_CLIENT_SECRET.length<16)return null;
  return {origin,clientId:env.HQ_GOOGLE_CLIENT_ID,clientSecret:env.HQ_GOOGLE_CLIENT_SECRET};
}
function installStagingAuth({settings,client,now=Date.now,mint=makeSessionTicket}={}){
  if(!settings||!client)return async()=>false;
  const callback=settings.origin+CALLBACK, host=new URL(settings.origin).host;
  return async(req,res)=>{
    if(!String(req.url||'').startsWith('/')||String(req.url||'').startsWith('//'))return false;
    const u=new URL(req.url,settings.origin);
    if(u.pathname!==START&&u.pathname!==CALLBACK)return false;
    privacy(res);
    if(req.method!=='GET'||req.headers.host!==host){res.statusCode=404;res.end('Not found');return true;}
    try {
      if(u.pathname===START){
        const state=token(), nonce=token(), {codeVerifier,codeChallenge}=await client.generateCodeVerifierAsync();
        const attempt=Buffer.from(JSON.stringify({state,nonce,codeVerifier,issued:now(),view:u.searchParams.get('view')==='music'?'music':'hq'})).toString('base64url');
        res.setHeader('Set-Cookie',cookie(STATE_COOKIE,attempt,TTL));
        const redirect=client.generateAuthUrl({
          scope:['openid','email'],state,nonce,hd:DOMAIN,code_challenge:codeChallenge,
          code_challenge_method:'S256',redirect_uri:callback,prompt:'select_account'
        });
        if(new URL(redirect).origin!=='https://accounts.google.com')throw Error('Unexpected authorization destination');
        res.statusCode=302;res.setHeader('Location',redirect);res.end();return true;
      }
      res.setHeader('Set-Cookie',cookie(STATE_COOKIE,'',0));
      const value=getCookie(req,STATE_COOKIE), code=u.searchParams.get('code');
      if(!/^[A-Za-z0-9_-]{40,1600}$/.test(value)||!code||code.length>4096)throw Error('Missing attempt');
      const attempt=JSON.parse(Buffer.from(value,'base64url').toString('utf8'));
      if(!matches(u.searchParams.get('state'),attempt.state)||
         !/^[A-Za-z0-9_-]{43}$/.test(attempt.nonce||'')||
         !/^[A-Za-z0-9._~-]{43,128}$/.test(attempt.codeVerifier||'')||
         !Number.isSafeInteger(attempt.issued)||attempt.issued>now()||now()-attempt.issued>=TTL*1000)throw Error('Expired attempt');
      const {tokens}=await client.getToken({code,codeVerifier:attempt.codeVerifier,redirect_uri:callback});
      if(!tokens?.id_token)throw Error('Missing identity');
      const id=(await client.verifyIdToken({idToken:tokens.id_token,audience:settings.clientId})).getPayload();
      if(!id||!matches(id.nonce,attempt.nonce)||id.email_verified!==true||
         typeof id.email!=='string'||id.email.toLowerCase()!==OWNER||id.hd!==DOMAIN)throw Error('Not owner');
      res.setHeader('Set-Cookie',[cookie(STATE_COOKIE,'',0),cookie(SESSION_COOKIE,mint(now()),SESSION_TTL)]);
      res.statusCode=303;res.setHeader('Location',attempt.view==='music'?'/executive-hq?view=music':'/executive-hq');res.end();return true;
    }catch{
      res.statusCode=403;res.end('Sign-in did not complete. Return to HQ and try again.');return true;
    }
  };
}
module.exports={config,installStagingAuth,privacy,START};
