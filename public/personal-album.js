(()=>{"use strict";
const tracks=[];
const catalogURL="https://papalifecoach.com/api/music-catalog";
const $=id=>document.getElementById(id),a=$("album-audio"),s=$("album-select"),r=$("album-repeat");
if(!a||!s)return;
let i=0;
const url=f=>"https://papalifecoach.com/music-room/album-2026/"+f;

function render(){if(!tracks.length)return;s.value=String(i);$("album-title").textContent=(i+1)+" / "+tracks.length+" · "+tracks[i][0];$("album-credit").textContent=tracks[i][2];$("album-prev").disabled=i===0;$("album-next").disabled=i===tracks.length-1&&!r.checked;}
function play(n){if(n<0||n>=tracks.length||$("workspace").hidden)return;i=n;render();$("album-status").textContent="";a.src=url(tracks[n][1]);a.load();a.play().catch(e=>{if(i===n&&e.name!=="AbortError")$("album-status").textContent="Press play to continue listening."})}
function next(){if(i<tracks.length-1)play(i+1);else if(r.checked)play(0);else $("album-status").textContent="Album complete. Choose Listen Free to start again."}
$("album-start").onclick=()=>play(0);$("album-prev").onclick=()=>play(i-1);$("album-next").onclick=next;s.onchange=()=>play(Number(s.value));r.onchange=render;a.onended=next;a.onplay=()=>$("album-status").textContent="";a.onerror=()=>$("album-status").textContent="Unable to load this recording. Try again.";$("lock").addEventListener("click",()=>a.pause());$("album-start").disabled=true;s.disabled=true;$("album-prev").disabled=true;$("album-next").disabled=true;
fetch(catalogURL,{cache:"no-cache"}).then(r=>{if(!r.ok)throw Error("catalog unavailable");return r.json()}).then(c=>{if(!Array.isArray(c.tracks)||!c.tracks.length)throw Error("catalog empty");tracks.push(...c.tracks);const count=$("album-count");if(count)count.textContent=tracks.length+" songs · Free continuous listening";s.replaceChildren();tracks.forEach(([t],n)=>{const o=document.createElement("option");o.value=String(n);o.textContent=(n+1)+". "+t;s.append(o)});s.disabled=false;$("album-start").disabled=false;a.src=url(tracks[0][1]);render()}).catch(()=>{$("album-status").textContent="The shared catalog is temporarily unavailable. Visit the Music Room for the current collection."});
})();