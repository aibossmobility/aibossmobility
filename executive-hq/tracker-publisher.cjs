'use strict';
const {configureTrackerReader}=require('./tracker-evidence.cjs');
const {publishEvidence}=require('./tracker-bridge.cjs');
(async()=>{
 const loadEvidence=configureTrackerReader({includeAttention:true,includeMusic:true,tokenProvider:async()=>process.env.HQ_TRACKER_GOOGLE_ACCESS_TOKEN});
 const evidence=await loadEvidence();
 const readAt=Math.min(...Object.values(evidence||{}).map(x=>Date.parse(x.asOf)));
 await publishEvidence({evidence,readAt,idToken:process.env.HQ_TRACKER_GOOGLE_ID_TOKEN});
 console.info('Verified tracker totals accepted by HQ staging');
 if(evidence?.attention)console.info('Verified HQ attention snapshot accepted');
 if(evidence?.music)console.info('Verified HQ music aggregate snapshot accepted');
})().catch(e=>{
 console.error('Tracker sync did not complete'+(Number.isInteger(e?.status)?' (Google HTTP '+e.status+')':''));
 process.exitCode=1;
});
