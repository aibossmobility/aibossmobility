/* Existing Business Clarity links: forward only complete, safe campaign tags.
 * Does not set cookies or storage, log events, submit forms, or change checkout/product identity.
 * Provider may discard tags after the landing visit; this is traffic context, not paid attribution.
 */
(function(){
  "use strict";
  const host="shop.bossmobilelifecoach.com";
  const products=new Set([
    "6b0724389fa7f7de17d043e2",
    "6b0724645a049c4a03e4d1d4",
    "6b0724b2b6793528b21b81f9",
    "6b0731b147a538fc49a0bac8"
  ]);
  const keys=["utm_source","utm_medium","utm_campaign"];
  const sources=new Set(["nextdoor","linkedin","facebook","instagram","youtube","tiktok","alignable","x","twitter","threads","pinterest","reddit","email","newsletter","google","bing","aarp","website","partner","affiliate","referral","community","direct"]);
  const mediums=new Set(["organic_social","social","organic","organic_search","email","newsletter","referral","affiliate","community","website"]);
  const slug=/^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/;
  function taggedProductLink(original,locationHref){
    try{
      const target=new URL(original);
      if(target.protocol!=="https:"||target.hostname!==host||target.port||target.username||target.password)return original;
      const match=target.pathname.match(/^\/product-details\/product\/([a-f0-9]{24})$/);
      // Preserve any preexisting query or fragment exactly, including a manually tagged CTA.
      if(!match||!products.has(match[1])||target.search||target.hash)return original;
      const inbound=new URL(locationHref).searchParams;
      const values=keys.map(key=>inbound.getAll(key));
      if(values.some(list=>list.length!==1||!slug.test(list[0])||/\d{9,}/.test(list[0])))return original;
      const [source,medium,campaign]=values.map(list=>list[0]);
      if(!sources.has(source.toLowerCase())||!mediums.has(medium.toLowerCase()))return original;
      target.searchParams.set(keys[0],source);
      target.searchParams.set(keys[1],medium);
      target.searchParams.set(keys[2],campaign);
      return target.href;
    }catch{return original;}
  }
  if(typeof module==="object"&&module.exports)module.exports={taggedProductLink};
  if(typeof window!=="undefined"&&typeof document!=="undefined"){
    for(const link of document.querySelectorAll('a[href]')){
      const original=link.getAttribute("href");
      if(!original)continue;
      const tagged=taggedProductLink(original,window.location.href);
      if(tagged!==original)link.setAttribute("href",tagged);
    }
  }
})();
