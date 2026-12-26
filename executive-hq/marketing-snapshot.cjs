'use strict';
const MARKER='HQ MARKETING SNAPSHOT V1';
const SOCIAL_MARKER='HQ SOCIAL COVERAGE V1';
const fields={
 facebook:['content','interactions','feedClicks','followers','followersDate','rows','contentDays','interactionDays','clickDays'],
 instagram:['content','interactions','followers','followersDate','rows','contentDays','interactionDays'],
 tiktok:['views','profileViews','followers','followersDate','rows','viewDays','profileViewDays'],
 stripe:['intents','charges','refunds','grossUsdCents','refundUsdCents']
};
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const nn=x=>Number.isSafeInteger(x)&&x>=0;
function validSocial(s,now=Date.now()){
 if(!exact(s,['version','checked','instagramAiBoss','linkedinAiBoss','linkedinPapa'])||s.version!==1||
 typeof s.checked!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(s.checked)||
 !Number.isFinite(Date.parse(s.checked))||Date.parse(s.checked)>now+15000)return false;
 const i=s.instagramAiBoss,p=s.linkedinPapa,l=s.linkedinAiBoss;
 if(!exact(i,['followers','source'])||i.source!=='public-profile'||!nn(i.followers)||
 !exact(p,['followers','source'])||p.source!=='public-page'||!nn(p.followers)||
 !exact(l,['followers','source','sampleFrom','sampleThrough','samplePosts','likes','comments','likesReported','commentsReported'])||
 l.source!=='public-profile+buffer'||!date(l.sampleFrom)||!date(l.sampleThrough)||l.sampleFrom>l.sampleThrough||l.sampleThrough>s.checked.slice(0,10))return false;
 if(!['followers','samplePosts','likes','comments','likesReported','commentsReported'].every(k=>nn(l[k])))return false;
 return l.likesReported<=l.samplePosts&&l.commentsReported<=l.samplePosts&&(!l.likesReported?l.likes===0:true)&&(!l.commentsReported?l.comments===0:true);
}
function validMarketing(s,now=Date.now()){
 if(!exact(s,['version','checked','from','through',...Object.keys(fields),'crm','attribution',...(Object.hasOwn(s||{},'additionalChannels')?['additionalChannels']:[])])||s.version!==1||
 (Object.hasOwn(s,'additionalChannels')&&!validSocial(s.additionalChannels,now))||
 !date(s.from)||!date(s.through)||s.from>s.through||typeof s.checked!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(s.checked)||
 !Number.isFinite(Date.parse(s.checked))||Date.parse(s.checked)>now+15000||s.through>s.checked.slice(0,10))return false;
 const days=(Date.parse(s.through)-Date.parse(s.from))/86400000+1;if(days>366)return false;
 for(const [group,keys] of Object.entries(fields)){
  const row=s[group]; if(!exact(row,keys))return false;
  for(const key of keys){
   const v=row[key];
   if(key==='followersDate'){if(!date(v)||v<s.from||v>s.through)return false;}
   else if(!nn(v))return false;
   if(key.endsWith('Days')&&(v>row.rows||v>days))return false;
  }
  if(group!=='stripe'&&(row.rows>days||row.rows===0))return false;
 }
 if((s.stripe.charges===0&&s.stripe.grossUsdCents!==0)||(s.stripe.refunds===0&&s.stripe.refundUsdCents!==0))return false;
 return ['crm','attribution'].every(k=>exact(s[k],['status'])&&s[k].status==='unverified');
}
function marketingFromRows(rows,now=Date.now()){
 if(rows?.[0]?.[0]!=='CURRENT STATE'||rows[0][1]!=='PROOF / TEST')return null;
 const matches=rows.slice(1).filter(r=>r[0]===MARKER);
 if(matches.length!==1||typeof matches[0][1]!=='string'||matches[0][1].length>3000)return null;
 try{
  const s=JSON.parse(matches[0][1]);if(!validMarketing(s,now))return null;
  const social=rows.slice(1).filter(r=>r[0]===SOCIAL_MARKER);
  if(social.length===1&&typeof social[0][1]==='string'&&social[0][1].length<3000){
   try{const x=JSON.parse(social[0][1]);if(validSocial(x,now))s.additionalChannels=x;}catch{}
  }
  return s;
 }catch{return null;}
}
function renderSocial(s,escape,now){
 if(!validSocial(s,now))return '<p>Additional accounts (AI Boss Instagram, AI Boss LinkedIn profile and Papa Life LinkedIn Page): source snapshot unavailable.</p>';
 const i=s.instagramAiBoss,l=s.linkedinAiBoss,p=s.linkedinPapa;
 const sample=(v,n)=>n?escape(v)+' ('+escape(n)+' posts reported)': 'Unknown';
 return '<div class="snapshot" aria-label="Additional social accounts"><h3>Additional social accounts</h3>'+
 '<p>Checked '+escape(s.checked)+' UTC. '+(now-Date.parse(s.checked)>48*3600000?'Snapshot overdue. ':'')+'Follower counts are profile snapshots, not period reach.</p>'+
 '<p><strong>AI Boss Instagram (@aibossmobility)</strong><br>Followers: '+escape(i.followers)+' (public profile). Native impressions and engagement not connected.</p>'+
 '<p><strong>AI Boss LinkedIn (brian-hill-bossmobility)</strong><br>Followers: '+escape(l.followers)+' (profile). Buffer sent-post sample '+escape(l.sampleFrom)+' to '+escape(l.sampleThrough)+': '+escape(l.samplePosts)+' posts; likes '+sample(l.likes,l.likesReported)+'; comments '+sample(l.comments,l.commentsReported)+'. Not complete profile analytics.</p>'+
 '<p><strong>Papa Life LinkedIn (papalifecoach Page)</strong><br>Followers: '+escape(p.followers)+' (public Page). Native impressions and engagement not connected.</p>'+
 '<a href="https://docs.google.com/spreadsheets/d/1Ne2YjFj7MLS5Tb_FPIbMh2gvvOciVJujUesfZ46M7fo/edit#gid=902&amp;range=A276:F276">Open account source record</a></div>';
}
function renderMarketing(s,escape,now=Date.now()){
 if(!validMarketing(s,now))return '<div class="snapshot"><h3>Marketing intelligence</h3><p>Source snapshot unavailable. No traffic, conversion or revenue estimate is shown.</p></div>';
 const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
 const v=(n,d)=>escape(n)+' <small>('+escape(d)+' reported days)</small>';
 return '<div class="snapshot" aria-label="Marketing intelligence"><h3>Marketing intelligence</h3>'+
 '<p>Source period: '+escape(s.from)+' to '+escape(s.through)+' (Pacific). Checked '+escape(s.checked)+' UTC. '+(now-Date.parse(s.checked)>48*3600000?'Snapshot overdue; ': '')+'Missing days are unknown, not zero.</p>'+
 '<p><strong>Facebook (combined brands)</strong><br>Content: '+v(s.facebook.content,s.facebook.contentDays)+' · Interactions: '+v(s.facebook.interactions,s.facebook.interactionDays)+' · Feed clicks: '+v(s.facebook.feedClicks,s.facebook.clickDays)+' · Followers: '+escape(s.facebook.followers)+' as of '+escape(s.facebook.followersDate)+'</p>'+
 '<p><strong>Instagram (@papalifecoach)</strong><br>Content: '+v(s.instagram.content,s.instagram.contentDays)+' · Interactions: '+v(s.instagram.interactions,s.instagram.interactionDays)+' · Followers: '+escape(s.instagram.followers)+' as of '+escape(s.instagram.followersDate)+'</p>'+
 '<p><strong>TikTok (@papalifecoach)</strong><br>Video views: '+v(s.tiktok.views,s.tiktok.viewDays)+' · Profile views: '+v(s.tiktok.profileViews,s.tiktok.profileViewDays)+' · Followers: '+escape(s.tiktok.followers)+' as of '+escape(s.tiktok.followersDate)+'</p>'+
 '<p><strong>Stripe (one connected live account)</strong><br>Payment intents: '+escape(s.stripe.intents)+' · Charges: '+escape(s.stripe.charges)+' · Gross USD: '+escape(money(s.stripe.grossUsdCents))+' · Refunds: '+escape(s.stripe.refunds)+' ('+escape(money(s.stripe.refundUsdCents))+')</p>'+
 '<p>Social interactions are not sales. CRM conversion counts, channel revenue attribution and other processors: unverified. Search Console data not included.</p>'+
 '<a href="https://docs.google.com/spreadsheets/d/1Ne2YjFj7MLS5Tb_FPIbMh2gvvOciVJujUesfZ46M7fo/edit#gid=902&amp;range=A273:F273">Open verified source record</a>'+renderSocial(s.additionalChannels,escape,now)+'</div>';
}
module.exports={MARKER,SOCIAL_MARKER,validMarketing,validSocial,marketingFromRows,renderMarketing};
