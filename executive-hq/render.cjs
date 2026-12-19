'use strict';
// Staged HQ renderer. Not registered with any public server.
// Host must supply an independently verified owner session and server-side data.
const escape = v => String(v ?? 'Unknown').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderHQ(req,res,{isOwner,loadEvidence,loadEvidenceStatus,stripeSnapshot}={}) {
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
    const money=(cents)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
    const pacific=(iso)=>new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Los_Angeles'}).format(new Date(iso));
    const stripe=!stripeSnapshot?'':'<div aria-label="Stripe-only snapshot"><h3>Stripe-only snapshot</h3>'+
      '<p>One connected live account, USD only. This is not total business revenue.</p>'+
      '<p>Period: '+escape(pacific(stripeSnapshot.from))+' to '+escape(pacific(stripeSnapshot.through))+' Pacific</p>'+
      '<p>Captured payments: '+escape(stripeSnapshot.paymentCount)+' ('+escape(money(stripeSnapshot.grossUsdCents))+')<br>'+
      'Successful refunds: '+escape(stripeSnapshot.refundCount)+' ('+escape(money(stripeSnapshot.refundUsdCents))+')<br>'+
      'After refunds, before fees: '+escape(money(stripeSnapshot.grossUsdCents-stripeSnapshot.refundUsdCents))+'</p>'+
      '<p><small>Checked '+escape(pacific(stripeSnapshot.checked))+' Pacific. A dated snapshot, not a live feed.</small></p></div>';
    res.setHeader('Content-Type','text/html; charset=utf-8');
    const links = '<a href="#command">Command center</a><a href="#growth">Sales &amp; growth</a><a href="#systems">Systems</a><a href="#oversight">Oversight</a>';
    const card = (key,label,detail) => '<div class="metric"><span>'+label+'</span><div class="figure">'+metric(key)+'</div><p>'+detail+'</p></div>';
    const css = 'html{color-scheme:dark;scroll-padding-top:12px}*{box-sizing:border-box}body{margin:0;background:#101310;color:#F5F1E6;font:16px/1.55 system-ui,sans-serif}main{max-width:1180px;margin:auto;padding:clamp(16px,4vw,44px)}header{border:1px solid #4e4728;border-radius:18px;padding:clamp(18px,4vw,42px);background:linear-gradient(145deg,#243930,#101310 72%);margin-bottom:18px}.eyebrow{color:#D4AF37;letter-spacing:.12em;text-transform:uppercase;font-size:.78rem;font-weight:700}h1,h2,h3,p{margin:0}h1{font-size:clamp(34px,6vw,60px);line-height:1.12;color:#F5F1E6;margin:8px 0}h2{font-size:1.22rem;color:#e3bd59;margin-bottom:10px}h3{font-size:.95rem;color:#F5F1E6}header p,section p,.muted{color:#cbd1c9}nav{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0 22px}a{color:#efd582;text-underline-offset:.24em}nav a{border:1px solid #4f574a;border-radius:8px;padding:5px 11px;text-decoration:none}a:focus-visible{outline:2px solid #efd582;outline-offset:3px}.warning{border-inline-start:4px solid #A51C30;padding:8px 12px;margin:10px 0;background:#251c1d}.metrics,.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:14px;margin-bottom:16px}.metric,section{padding:18px;background:#19221e;border:1px solid #36483d;border-radius:12px;min-width:0;overflow-wrap:anywhere}.metric{border-top:3px solid #238361}.metric>span{font-weight:650}.figure{font-size:1.65rem;line-height:1.25;margin:4px 0 10px}.metric p,small{font-size:.84rem;color:#cbd1c9}small{display:block;margin-top:6px;line-height:1.38}section p+p{margin-top:8px}section a{display:inline-block;margin-top:8px}.badge{display:inline-block;padding:3px 9px;border-radius:999px;border:1px solid #697668;color:#dce6d9;font-size:.74rem}.grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}footer{color:#cbd1c9;font-size:.85rem;margin-top:12px}@media(max-width:440px){nav a{flex-grow:1}.metric,section{padding:14px}}';
    res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AI BOSS | HQ</title><style>'+css+'</style></head><body><main><header><div class="eyebrow">AI Boss Mobility &nbsp; / &nbsp; Papa Life</div><h1>Executive Headquarters</h1><p>Leadership. Intelligence. Execution.</p><p class="badge">Private owner dashboard</p></header><nav aria-label="HQ sections">'+links+'</nav>'+notice+
      '<div class="metrics" aria-label="Business evidence">'+card('revenue','Verified revenue','Matched to actual payment records only.')+card('orders','Paid orders','No estimate fills in for a payment record.')+card('promotions','Published promotions','Distinct published placements recorded in the Tracker.')+card('completed','Completed assignments','Queue completions, not proof of customer fulfillment.')+'</div>'+
      '<div class="grid"><section id="command"><h2>Oracle command center</h2><p>Completed queue assignments: '+metric('completed')+'</p><a href="https://docs.google.com/spreadsheets/d/1Ne2YjFj7MLS5Tb_FPIbMh2gvvOciVJujUesfZ46M7fo/edit#gid=902">Open the Assignment Tracker</a></section>'+
      '<section id="growth"><h2>Sales &amp; growth</h2><p>Published promotions recorded: '+metric('promotions')+'</p><p>Verified revenue: '+metric('revenue')+'</p><p>Paid orders: '+metric('orders')+'</p>'+stripe+'</section>'+
      '<section id="systems"><h2>Systems</h2><p>Papa Life OS and AI Boss Mobility OS remain separate. HQ does not change their permissions or workflows.</p><a href="/ai-boss-os">Open AI Boss Mobility OS</a></section>'+
      '<section id="oversight"><h2>Independent oversight</h2><p>Verification: '+metric('oversight')+'</p><p class="warning">Missing evidence is not zero.</p></section></div><footer>Tracker counts reflect recorded evidence. Read timestamps are not payment or publication dates.</footer></main></body></html>');
  }).catch(()=>{res.statusCode=503;res.end('Unavailable');});
}
module.exports={renderHQ};
