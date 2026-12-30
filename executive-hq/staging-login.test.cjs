'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {config,installStagingAuth}=require('./staging-login.cjs');
const {OAuth2Client}=require('google-auth-library');
const env={RAILWAY_ENVIRONMENT_ID:'b0b49912-8d16-4d17-a47b-96ba5ec9d7fb',
 HQ_STAGING_AUTH_ENABLED:'true',HQ_STAGING_ORIGIN:'https://hq.bossmobilelifecoach.com',
 HQ_GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',HQ_GOOGLE_CLIENT_SECRET:'fixture-only-secret-value'};
function harness(){
 const settings=config(env);let requests=0, minted=0, nonce, point=1_000_000;
 let verified={email:'brian@bossmobility.net',hd:'bossmobility.net',email_verified:true};
 const sdk=new OAuth2Client({clientId:settings.clientId,clientSecret:settings.clientSecret});
 const client={
  generateCodeVerifierAsync:()=>sdk.generateCodeVerifierAsync(),
  generateAuthUrl:opts=>{nonce=opts.nonce;return sdk.generateAuthUrl(opts)},
  getToken:async args=>{requests++;assert.equal(args.redirect_uri,settings.origin+'/auth/hq/callback');assert.ok(args.codeVerifier.length>=43);return {tokens:{id_token:'verified-by-test-client'}};},
  verifyIdToken:async({audience})=>{assert.equal(audience,settings.clientId);return{getPayload:()=>({nonce,...verified})};}
 };
 const handle=installStagingAuth({settings,client,now:()=>point,mint:()=>{minted++;return 'fixture-owner-session'}});
 async function get(url,headers={}){
  const res={statusCode:200,out:{},setHeader(k,v){this.out[k]=v;},end(s){this.body=s;}};
  const handled=await handle({url,method:'GET',headers:{host:'hq.bossmobilelifecoach.com',...headers}},res);
  return {...res,handled};
 }
 async function start(path='/auth/hq/start'){
  const a=await get(path);
  const redirect=new URL(a.out.Location);
  return {a,redirect,cookie:a.out['Set-Cookie'].split(';')[0],state:redirect.searchParams.get('state')};
 }
 return {get,start,requests:()=>requests,minted:()=>minted,tick:ms=>{point+=ms},setClaim:v=>{verified=v}};
}
test('only the exact private-stage environment and the approved HTTPS HQ origin can configure login',()=>{
 assert.ok(config(env));
 for(const bad of [{RAILWAY_ENVIRONMENT_ID:'production'},{HQ_STAGING_AUTH_ENABLED:'false'},{HQ_STAGING_ORIGIN:'http://hq.bossmobilelifecoach.com'},{HQ_STAGING_ORIGIN:'https://hq.bossmobilelifecoach.com/other'},{HQ_STAGING_ORIGIN:'https://fixture-hq.up.railway.app'},{HQ_STAGING_ORIGIN:'https://bossmobilelifecoach.com'},{HQ_GOOGLE_CLIENT_SECRET:''}]){
  assert.equal(config({...env,...bad}),null);
 }
});
test('browser sign-in uses official Google discovery destination, PKCE, no Drive scope, and a private owner cookie',async()=>{
 const h=harness(), {a,redirect,cookie,state}=await h.start();
 assert.equal(a.statusCode,302);
 assert.equal(redirect.origin,'https://accounts.google.com');
 assert.deepEqual(redirect.searchParams.get('scope').split(' '),['openid','email']);
 assert.equal(redirect.searchParams.get('redirect_uri'),env.HQ_STAGING_ORIGIN+'/auth/hq/callback');
 assert.equal(redirect.searchParams.get('code_challenge_method'),'S256');
 assert.ok(redirect.searchParams.get('nonce'));
 assert.match(a.out['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax/);
 assert.equal(a.out['Cache-Control'],'private, no-store');
 const result=await h.get('/auth/hq/callback?code=fixture&state='+state,{cookie});
 assert.equal(result.statusCode,303);
 assert.equal(result.out.Location,'/executive-hq');
 assert.equal(h.minted(),1);
 assert.match(result.out['Set-Cookie'][1],/^__Host-ai-boss-sso-session=fixture-owner-session/);
 assertDoesNotExposeIdentity(result);
});
function assertDoesNotExposeIdentity(res){
 assert.doesNotMatch(JSON.stringify(res.out),/verified-by-test-client|fixture-only-secret-value/);
}
test('wrong hosts, absent or expired state, and mismatched state never exchange a code',async()=>{
 const h=harness(),{cookie,state}=await h.start();
 assert.equal((await h.get('/auth/hq/start',{host:'not-hq.up.railway.app'})).statusCode,404);
 assert.equal((await h.get('/auth/hq/callback?code=fixture&state='+state)).statusCode,403);
 assert.equal((await h.get('/auth/hq/callback?code=fixture&state=incorrect',{cookie})).statusCode,403);
 h.tick(300001);
 assert.equal((await h.get('/auth/hq/callback?code=fixture&state='+state,{cookie})).statusCode,403);
 assert.equal(h.requests(),0);assert.equal(h.minted(),0);
});
test('valid Google identity is still rejected unless nonce, exact owner, verification and workspace all agree',async()=>{
 const own={email:'brian@bossmobility.net',email_verified:true,hd:'bossmobility.net'};
 for(const change of [{email:'another@bossmobility.net'},{email_verified:false},{hd:'another.example'},{nonce:'different'}]){
  const h=harness(),{cookie,state}=await h.start();
  h.setClaim({...own,...change});
  const r=await h.get('/auth/hq/callback?code=fixture&state='+state,{cookie});
  assert.equal(r.statusCode,403);assert.equal(h.minted(),0);
  assertDoesNotExposeIdentity(r);
 }
});

test('direct music shortcut preserves owner sign-in and allows only a fixed internal view',async()=>{
 const h=harness(),{cookie,state}=await h.start('/auth/hq/start?view=music');
 const r=await h.get('/auth/hq/callback?code=fixture&state='+state,{cookie});
 assert.equal(r.statusCode,303);assert.equal(r.out.Location,'/executive-hq?view=music');
 const h2=harness(),other=await h2.start('/auth/hq/start?view=https://example.test');
 const r2=await h2.get('/auth/hq/callback?code=fixture&state='+other.state,{cookie:other.cookie});
 assert.equal(r2.out.Location,'/executive-hq');
});
