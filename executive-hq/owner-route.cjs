'use strict';
const {renderHQ}=require('./render.cjs');
const {protectSheetsLoader}=require('./sheets-quota.cjs');
// No new credentials, services or public data. Host supplies existing owner SSO.
function installHQ({isOwner,loadEvidence,stripeSnapshot,enabled=false}={}){
 const loadEvidenceStatus=typeof loadEvidence==='function'?protectSheetsLoader(loadEvidence):undefined;
 return async function handleHQ(req,res){
  if((req.url||'').split('?')[0]!=='/executive-hq')return false;
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('Referrer-Policy','no-referrer');
  if(enabled!==true){res.statusCode=404;res.end('Not found');return true;}
  if(req.method!=='GET'){res.statusCode=405;res.setHeader('Allow','GET');res.end('Method not allowed');return true;}
  await renderHQ(req,res,{isOwner,loadEvidenceStatus,stripeSnapshot});
  return true;
 };
}
module.exports={installHQ};
