'use strict';
// Staged HQ renderer. Not registered with any public server.
// Host must supply an independently verified owner session and server-side data.
const escape = v => String(v ?? 'Unknown').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderHQ(req,res,{isOwner,loadEvidence,loadEvidenceStatus}={}) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  return Promise.resolve().then(async()=>{
    if(typeof isOwner!=='function'||await isOwner(req)!==true){res.statusCode=403;return res.end('Forbidden');}
    const loaded = typeof loadEvidenceStatus==='function' ? await loadEvidenceStatus() :
      { evidence: typeof loadEvidence==='function' ? await loadEvidence() : null, quotaLimited: false };
    const { evidence, quotaLimited } = loaded;
    const notice = quotaLimited
      ? '<p class="warning" role="status">Google Sheets is temporarily rate-limited. Business figures are unavailable, not zero.</p>'
      : evidence == null ? '<p class="warning" role="status">Business data is unavailable. Figures are not verified.</p>' : '';
    const metric=(key)=>{
      const x=evidence?.[key];
      const hasText=v=>typeof v==='string'&&v.trim().length>0;
      const hasValue=Number.isFinite(x?.value)||hasText(x?.value);
      return hasValue&&hasText(x?.source)&&hasText(x?.asOf)
        ? escape(x.value)+'<small>'+escape(x.source)+' · '+escape(x.asOf)+'</small>' : 'Unknown';
    };
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AI BOSS | HQ</title><style>body{margin:0;background:#101310;color:#F5F1E6;font:16px system-ui}main{max-width:1100px;margin:auto;padding:24px}h1,h2{color:#D4AF37}section{border:1px solid #D4AF37;border-radius:12px;padding:20px;background:#19221e} .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:16px}small{display:block;color:#ccc;margin-top:8px}header{border-bottom:3px solid #046A50;margin-bottom:24px} .warning{border-left:4px solid #A51C30;padding-left:12px}</style><main><header><h1>AI BOSS | HQ</h1><p>Leadership. Intelligence. Execution.</p></header>'+notice+'<div class="grid"><section><h2>CEO suite</h2><p>Verified revenue: '+metric('revenue')+'</p><p>Paid orders: '+metric('orders')+'</p></section><section><h2>Oracle command center</h2><p>Completed queue assignments: '+metric('completed')+'</p></section><section><h2>Sales &amp; growth</h2><p>Published promotions recorded: '+metric('promotions')+'</p></section><section><h2>AI innovation</h2><p>Papa Life OS and AI Boss Mobility OS remain independent. Verified access destinations pending.</p></section><section><h2>Independent oversight</h2><p>Verification: '+metric('oversight')+'</p><p class="warning">Missing evidence is not zero.</p></section></div></main></html>');
  }).catch(()=>{res.statusCode=503;res.end('Unavailable');});
}
module.exports={renderHQ};
