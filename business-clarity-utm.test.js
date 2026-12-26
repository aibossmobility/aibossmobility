const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const {taggedProductLink}=require("./public/business-clarity-utm");
const ids=["6b0724389fa7f7de17d043e2","6b0724645a049c4a03e4d1d4","6b0724b2b6793528b21b81f9","6b0731b147a538fc49a0bac8"];
const links=ids.map(id=>"https://shop.bossmobilelifecoach.com/product-details/product/"+id);
const landing="https://ai.bossmobilelifecoach.com/business-clarity-resources?utm_source=nextdoor&utm_medium=organic_social&utm_campaign=holiday_reconnection&email=private%40example.com&token=secret&gclid=not_forwarded";
const expected="?utm_source=nextdoor&utm_medium=organic_social&utm_campaign=holiday_reconnection";
for(const link of links)assert.equal(taggedProductLink(link,landing),link+expected);
const original=links[0];
for(const url of [
 "https://ai.bossmobilelifecoach.com/business-clarity-resources",
 landing.replace("utm_campaign=holiday_reconnection","utm_campaign=private%40example.com"),
 landing.replace("utm_source=nextdoor","utm_source=unrecognized_person"),
 landing.replace("organic_social","unknown_medium"),
 landing.replace("holiday_reconnection","%3Cscript%3E"),
 landing.replace("holiday_reconnection","1234567890"),
 landing.replace("holiday_reconnection","phone_5104152098"),
 landing+"&utm_source=linkedin",
 landing.replace("&utm_campaign=holiday_reconnection",""),
 "not-a-url"
])assert.equal(taggedProductLink(original,url),original);
for(const unrelated of [
 "https://evil.example/product-details/product/"+ids[0],
 "https://shop.bossmobilelifecoach.com.evil.example/product-details/product/"+ids[0],
 "http://shop.bossmobilelifecoach.com/product-details/product/"+ids[0],
 "https://x@shop.bossmobilelifecoach.com/product-details/product/"+ids[0],
 "https://shop.bossmobilelifecoach.com:444/product-details/product/"+ids[0],
 "https://shop.bossmobilelifecoach.com/checkout?buyNowProductId="+ids[0],
 "https://shop.bossmobilelifecoach.com/product-details/product/aaaaaaaaaaaaaaaaaaaaaaaa",
 original+"?utm_source=existing",original+"#section","/purchase-help"
])assert.equal(taggedProductLink(unrelated,landing),unrelated);
const browserCode=fs.readFileSync("public/business-clarity-utm.js","utf8");
for(const file of ["public/business-clarity-resources.html","public/community/library-bookstore.html"]){
 const html=fs.readFileSync(file,"utf8");
 assert.equal((html.match(/src="\/business-clarity-utm\.js"/g)||[]).length,1);
 const ctas=[...html.matchAll(/href="(https:\/\/shop\.bossmobilelifecoach\.com\/product-details\/product\/[a-f0-9]{24})"/g)].map(m=>m[1]);
 assert.deepEqual(ctas.sort(),links.slice().sort());
 const anchors=[...ctas,"/purchase-help","https://papalifecoach.com/house/sky-room"].map(href=>({
   href,getAttribute(name){return name==="href"?this.href:null;},
   setAttribute(name,value){assert.equal(name,"href");this.href=value;}
 }));
 vm.runInNewContext(browserCode,{URL,window:{location:{href:landing}},
   document:{querySelectorAll(selector){assert.equal(selector,"a[href]");return anchors;}}});
 for(const item of anchors.slice(0,4))assert(item.href.endsWith(expected));
 assert.equal(anchors[4].href,"/purchase-help");
 assert.equal(anchors[5].href,"https://papalifecoach.com/house/sky-room");
}
console.log("PASS: eight existing CTA instances/four exact products; safe complete inbound UTM tags only; all unrelated, untagged, malformed, pretagged and unknown links unchanged; no data submission");
