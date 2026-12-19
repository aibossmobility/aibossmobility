'use strict';
const http=require('node:http');
const {config,installStagingAuth,privacy,START}=require('./staging-login.cjs');
const {installHQ}=require('./owner-route.cjs');
const {configureTrackerReader}=require('./tracker-evidence.cjs');
const {isBossSsoSession}=require('../ai-boss-owner-sso.js');
const settings=config();
if(!settings)throw new Error('HQ staging is disabled or not configured.');
const {OAuth2Client}=require('google-auth-library');
const client=new OAuth2Client({clientId:settings.clientId,clientSecret:settings.clientSecret});
const authenticate=installStagingAuth({settings,client});
const hq=installHQ({isOwner:isBossSsoSession,enabled:true,
  loadEvidence:configureTrackerReader({credentialJson:process.env.EXECUTIVE_HQ_SHEETS_SERVICE_ACCOUNT_JSON})});
const host=new URL(settings.origin).host;
http.createServer(async(req,res)=>{
  try{
    if(req.headers.host!==host){privacy(res);res.statusCode=404;return res.end('Not found');}
    if(await authenticate(req,res))return;
    const route=String(req.url||'').split('?')[0];
    if(req.method==='GET'&&(route==='/'||route==='/executive-hq')&&!isBossSsoSession(req)){
      privacy(res);res.statusCode=403;res.setHeader('Content-Type','text/html; charset=utf-8');
      return res.end('<!doctype html><html lang="en"><meta charset="utf-8"><title>Private Headquarters</title><h1>Owner sign-in required</h1><p><a href="'+START+'">Sign in with Google</a></p></html>');
    }
    if(req.method==='GET'&&route==='/'){
      privacy(res);res.statusCode=303;res.setHeader('Location','/executive-hq');return res.end();
    }
    if(req.method==='GET'&&route==='/ai-boss-os'){
      privacy(res);if(!isBossSsoSession(req)){res.statusCode=403;return res.end('Forbidden');}
      res.statusCode=303;res.setHeader('Location','https://ai.bossmobilelifecoach.com/ai-boss-os');return res.end();
    }
    if(await hq(req,res))return;
    privacy(res);res.statusCode=404;res.end('Not found');
  }catch{if(!res.headersSent)res.statusCode=503;res.end('Unavailable');}
}).listen(Number(process.env.PORT||3000),'0.0.0.0');
