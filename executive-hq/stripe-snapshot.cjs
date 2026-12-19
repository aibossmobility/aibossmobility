'use strict';
const keys=['version','from','through','checked','paymentCount','refundCount','grossUsdCents','refundUsdCents'];
function readStripeSnapshot(raw,now=Date.now()){
 if(typeof raw!=='string'||raw.length>1200)return null;
 try {
  const s=JSON.parse(raw);
  if(!s||Array.isArray(s)||s.version!==1||Object.keys(s).length!==keys.length||
     !keys.every(k=>Object.hasOwn(s,k))||
     !['from','through','checked'].every(k=>typeof s[k]==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s[k])&&new Date(s[k]).toISOString()===s[k])||
     s.from>=s.through||s.through>s.checked||Date.parse(s.checked)>now||
     !keys.slice(4).every(k=>Number.isSafeInteger(s[k])&&s[k]>=0)||
     (!s.paymentCount&&s.grossUsdCents)||(!s.refundCount&&s.refundUsdCents))return null;
  return Object.freeze(s);
 }catch{return null;}
}
module.exports={readStripeSnapshot};
