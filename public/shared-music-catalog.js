(()=>{"use strict";
function canonicalShare(file){
 const u=new URL("https://papalifecoach.com/music-room");
 for(const [k,v] of Object.entries({track:file,utm_source:"music_share",utm_medium:"referral",utm_campaign:"papa_life_music",utm_content:file}))u.searchParams.set(k,v);
 u.hash="listen";return u.href;
}
function shareControl(title,file){
 const wrap=document.createElement("div"),button=document.createElement("button"),copy=document.createElement("button"),status=document.createElement("span"),field=document.createElement("input");
 wrap.style.margin="0.5rem 0";button.type="button";button.textContent="Share this song";button.setAttribute("aria-label","Share "+title);
 button.style.cssText="padding:0.5rem 0.85rem;border-radius:999px;border:1px solid currentColor;color:inherit;background:transparent;font:inherit;cursor:pointer";
 status.setAttribute("role","status");status.style.cssText="display:block;font-size:0.8rem;overflow-wrap:anywhere";
 field.type="text";field.readOnly=true;field.hidden=true;field.setAttribute("aria-label","Song link for "+title);field.style.cssText="width:100%;box-sizing:border-box;";field.onfocus=()=>field.select();
 const link=canonicalShare(file);field.value=link;copy.type="button";copy.textContent="Copy link";copy.setAttribute("aria-label","Copy link for "+title);copy.style.cssText=button.style.cssText+";margin-left:0.5rem";
 function metric(event){try{if(typeof window.gtag==="function")window.gtag("event",event,{music_track:file})}catch{}}
 async function copyLink(){status.textContent="Your exact song link is ready to copy below.";field.hidden=false;field.focus();try{await navigator.clipboard.writeText(link);metric("music_share_link_copied");status.textContent="Song link copied. Share it with someone you care about."}catch{field.hidden=false;field.focus();status.textContent="Copy the song link below."}}
 copy.onclick=copyLink;button.onclick=async()=>{
  status.textContent="";field.hidden=true;metric("music_share_intent");const data={title,text:"Listen free to "+title+" by Brian Keith Hill.",url:link};
  if(typeof navigator.share==="function"&&(!navigator.canShare||navigator.canShare(data))){
   try{await navigator.share(data);metric("music_share_sheet_completed");status.textContent="Thank you for sharing.";return}catch(e){if(e?.name==="AbortError")return}
  }
  await copyLink();
 };
 wrap.append(button,copy,status,field);return wrap;
}
const root=document.getElementById("shared-music-catalog");if(!root)return;fetch("https://papalifecoach.com/api/music-catalog",{cache:"no-cache"}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(c=>{if(!Array.isArray(c.tracks)||!c.tracks.length)throw Error();root.replaceChildren();for(const [title,file,credit] of c.tracks){const h=document.createElement("h3"),p=document.createElement("p"),a=document.createElement("audio");h.textContent=title;p.textContent=credit;a.controls=true;a.preload="none";a.setAttribute("aria-label",title);a.src="https://papalifecoach.com/music-room/album-2026/"+encodeURIComponent(file);const details=document.createElement("details"),summary=document.createElement("summary"),lyrics=document.createElement("p");summary.textContent="Lyrics";lyrics.style.whiteSpace="pre-wrap";lyrics.textContent=c.lyrics?.[file]||"Lyrics not yet available.";details.append(summary,lyrics);root.append(h,p,a,shareControl(title,file),details)}const extraFile="hes-always-right-there.m4a";const official="https://suno.com/song/8a64131e-7540-47b9-9afa-2309b8e631a4";if(c.tracks.length===14&&!c.tracks.some(([,file])=>file===extraFile)&&c.sources?.[extraFile]===official){const h=document.createElement("h3"),p=document.createElement("p"),link=document.createElement("a");h.textContent="15. He’s Always Right There";link.href=official;link.textContent="Listen on Suno";p.append(link);root.append(h,p)}}).catch(()=>{root.textContent="The current collection is temporarily unavailable here. Use the Music Room link below."})})();
