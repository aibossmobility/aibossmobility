const http=require("http");
const fs=require("fs");
const path=require("path");
const {installBossSso,isBossSsoSession}=require("./ai-boss-owner-sso");
const {addStructuredData}=require("./site-structured-data");
const siteMetrics=require("./site-metrics");
const albumFeedback=require("./album-feedback");
const estimateOffers=require("./public/estimate-offers.json").offers;
const findEstimateOffer=id=>estimateOffers.find(offer=>offer.id===id);
const {qualifySmartOutreach}=require("./smart-outreach-qualifier");
const {buildSmartOutreachScopePacket}=require("./smart-outreach-scope-packet");
const {addCopyright}=require("./site-copyright");
const root=path.join(__dirname,"public");
const port=process.env.PORT||3000;
const incomingReview=require("./incoming-review");
const intakeDirectory=process.env.RAILWAY_VOLUME_MOUNT_PATH||path.join(__dirname,"data");
const guideQueue=incomingReview.createQueue(intakeDirectory);
const pilotQueue=incomingReview.createQueue(intakeDirectory,()=>Date.now(),"pilot");
const guideOrigins=new Set(["https://ai.bossmobilelifecoach.com","https://www.bossmobility.net","https://bossmobility.net"]);
const guideHosts=new Set([...guideOrigins].map(url=>new URL(url).hostname));
const guideRate=new Map();
function guideRequestAllowed(req,now=Date.now()){
  const host=String(req.headers.host||"").toLowerCase().split(":")[0];
  if(!guideHosts.has(host)||(req.headers.origin&&!guideOrigins.has(req.headers.origin)))return 403;
  const key=String(req.socket.remoteAddress||"unknown"),old=guideRate.get(key);
  if(old&&now-old.at<3600000){if(old.count>=60)return 429;old.count++;return 200;}
  if(guideRate.size>=10000){for(const [k,v] of guideRate)if(now-v.at>=3600000)guideRate.delete(k);if(guideRate.size>=10000)return 429;}
  guideRate.set(key,{at:now,count:1});return 200;
}
const mime={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"application/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".xml":"application/xml; charset=utf-8",".txt":"text/plain; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".mp4":"video/mp4",".m4v":"video/x-m4v",".mp3":"audio/mpeg",".wav":"audio/wav"};

function resolveFile(url){
  let clean;
  try{clean=decodeURIComponent((url||"/").split("?")[0]);}
  catch{return null;}
  const route=clean==="/"?"/index.html":clean;
  const target=path.extname(route)?route:route+".html";
  const file=path.normalize(path.join(root,target));
  return file.startsWith(root+path.sep)?file:null;
}
function json(res,status,payload){res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});res.end(JSON.stringify(payload));}
function readBody(req){return new Promise((resolve,reject)=>{let raw="";req.on("data",chunk=>{raw+=chunk;if(raw.length>25000){reject(new Error("payload too large"));req.destroy();}});req.on("end",()=>resolve(raw));req.on("error",reject);});}
async function postWebhook(url,payload,label,extraHeaders={}){if(!url)return false;try{const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json",...extraHeaders},body:JSON.stringify(payload)});if(!response.ok){let detail="";try{const raw=await response.text();try{const parsed=JSON.parse(raw);detail=String(parsed.error||parsed.message||"");}catch{detail=String(raw||"");}}catch{}detail=detail.replace(/\s+/g," ").trim();console.error(`${label} webhook failed`,response.status,detail.slice(0,400));}return response.ok;}catch(err){console.error(`${label} webhook error`,err);return false;}}

async function postGhlIntakeWebhook(url,payload,extraHeaders={}) {
  try {
    const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json",...extraHeaders},body:JSON.stringify(payload)});
    let data={};
    try{data=await response.json();}catch{}
    if(!response.ok){
      const msg=String((data&&data.error)||(data&&data.message)||"").replace(/\s+/g," ").slice(0,200);
      console.error("GoHighLevel intake webhook failed",response.status,msg);
    }
    const scope=data&&typeof data==="object"?data.scope_classification:null;
    const allowed=["standard_scope_candidate","clarification_required","custom_quote_required"];
    const qualification=scope&&allowed.includes(scope.status)&&["ai","website_preflight"].includes(scope.origin)
      ?{status:scope.status,origin:scope.origin,
        reason:String(scope.reason||"").slice(0,180),
        questions:Array.isArray(scope.questions)?scope.questions.filter(q=>typeof q==="string").map(q=>q.slice(0,180)).slice(0,3):[]}
      :null;
    return {ok:response.ok,qualification};
  }catch(error){console.error("GoHighLevel intake request failed",String(error).slice(0,180));return {ok:false,qualification:null};}
}

async function handleGuideLead(req,res){
  const gate=guideRequestAllowed(req);
  if(gate!==200)return json(res,gate,{ok:false,error:gate===429?"Please try later or email Brian.":"Please submit from the AI Boss Mobility website."});
  try{
    const body=JSON.parse(await readBody(req)||"{}");
    const result=guideQueue.save(body);
    if(result.error)return json(res,result.status,{ok:false,error:result.error});
    let delivered=false;
    if(!result.duplicate&&result.record.follow_up_consent===true){
      // Guide request with separate permission to reply only; no outbound marketing or automatic personal response.
      delivered=await postWebhook(process.env.AIRTABLE_GUIDE_WEBHOOK,result.record,"Guide lead");
      if(delivered)siteMetrics.record("outcome",{target:"guide_webhook_ack"});
    }
    return json(res,200,{ok:true,saved:true,duplicate:result.duplicate,external_acknowledged:delivered,follow_up_review_pending:true});
  }catch(err){console.error("Guide record could not be saved");return json(res,503,{ok:false,error:"We could not safely save your request. The guide is still available; email Brian if you need help."});}
}
async function handlePilotInquiry(req,res){
  const gate=guideRequestAllowed(req);
  if(gate!==200)return json(res,gate,{ok:false,error:gate===429?"Please try later or email info@bossmobility.net.":"Please submit from the AI Boss Mobility website."});
  let body;try{body=JSON.parse(await readBody(req)||"{}");}catch{return json(res,400,{ok:false,error:"Invalid request. Please check your form or email info@bossmobility.net."});}
  try{
    const result=pilotQueue.save(body);
    if(result.error)return json(res,result.status,{ok:false,error:result.error});
    return json(res,200,{ok:true,saved:true,duplicate:result.duplicate,reply_requested:result.record.follow_up_consent===true,message:result.record.follow_up_consent===true?"Your inquiry is saved for review. You have requested a one-time reply about this inquiry. No purchase or marketing enrollment.":"Your feedback is saved for review. No personal reply was requested. No purchase or marketing enrollment."});
  }catch{console.error("Pilot inquiry could not be saved");return json(res,503,{ok:false,error:"We could not confirm that the inquiry was saved. Please email info@bossmobility.net instead."});}
}
async function handleWebsiteInquiryReview(req,res){
  if(!isBossSsoSession(req))return json(res,401,{ok:false,error:"Unauthorized"});
  try{
    return json(res,200,{ok:true,pilot_inquiries:pilotQueue.list(),guide_requests:guideQueue.list(),purchase_support:incomingReview.readRecords(path.join(intakeDirectory,"purchase-support.ndjson")).reverse(),notes:"All submissions are unverified. Review consent and identity before contacting anyone."});
  }catch{return json(res,503,{ok:false,error:"Review records could not be read."});}
}

async function handleBusinessIntake(req,res){
  try{
    const body=JSON.parse(await readBody(req)||"{}");
    if(body.path==="estimate-checklist" && body.offerId==="service-01") {
      return json(res,409,{ok:false,error:"Please use the AI Clarity Session inquiry form at /clarity-session. This older form cannot route Clarity inquiries.",inquiry_url:"/clarity-session"});
    }
    const name=String(body.name||"").trim().slice(0,160),email=String(body.email||"").trim().toLowerCase().slice(0,254),organization=String(body.organization||"").trim().slice(0,240),pathKey=String(body.path||"").trim().slice(0,80);
    let need=String(body.need||"").trim().slice(0,3000),estimateSummary=null,qualification=null;
    if(!name||!email||!email.includes("@"))return json(res,400,{ok:false,error:"Name and valid email are required."});
    if(pathKey==="estimate-checklist"){
      const offer=findEstimateOffer(String(body.offerId||""));
      const details=body.checklist||{};
      if(!offer||body.estimateTermsAccepted!==true||typeof details!=="object"||Array.isArray(details))
        return json(res,422,{ok:false,error:"Choose a listed offer and accept the estimate process terms."});
      const field=(name,max=700)=>String(details[name]||"").trim().slice(0,max);
      const goal=field("goal",1200),deliverables=field("deliverables",1200);
      if(goal.length<12||deliverables.length<10)
        return json(res,422,{ok:false,error:"Describe your goal and expected deliverables before requesting an estimate."});
      const deposit=Math.ceil(offer.priceCents/2),balance=offer.priceCents-deposit;
      const money=cents=>"$"+(cents/100).toFixed(2);
      const summary=[
        "ESTIMATE CHECKLIST — no invoice/payment authorization yet",
        "Offer: "+offer.id+" — "+offer.title,
        "Catalog total: "+money(offer.priceCents),
        "50% deposit after agreed estimate/scope; signature follows verified deposit: "+money(deposit),
        "50% remaining invoice after completed/accepted deliverables: "+money(balance),
        offer.deliveryReady?"Offer status: defined service; scope to confirm.":"OFFER STATUS: DIGITAL COURSE PRE-LAUNCH. Do not invoice until learner materials/access confirmed.",
        "Goals: "+goal, "Expected deliverables: "+deliverables,
        "Timing and access needs: "+field("timeline"),
        "Existing systems / course format needs: "+field("tools"),
        "Constraints and third-party fees: "+field("constraints"),
        "Acceptance/quality criteria: "+field("acceptance")
      ];
      need=summary.join("\n").slice(0,3000);
      // Safe automatic scope preflight: asks the customer for missing details or
      // routes complex projects for custom scoping. It never authorizes a charge.
      if(offer.id==="service-13"){
        qualification=qualifySmartOutreach({offerId:offer.id,goal,deliverables,
          tools:field("tools"),constraints:field("constraints"),
          timeline:field("timeline"),acceptance:field("acceptance")});
        need=(need+"\nAUTOMATED SCOPE PREFLIGHT: "+qualification.status+"\n" +
          qualification.reasons.join("; ") +
          "\nCustomer questions: " + qualification.customerQuestions.join("; ")).slice(0,3000);
      }
      estimateSummary={offerId:offer.id,offerKind:offer.kind,totalCents:offer.priceCents,
        depositCents:deposit,finalBalanceCents:balance,
        state:"estimate_requested_not_signed",prelaunch:!offer.deliveryReady,
        signedAgreementRequired:true,customerChargeAuthorized:false};
    }
    const lead={record_type:"ai_boss_business_intake",name,email,organization,need,path:pathKey,source:"AI Boss Mobility Interactive Homepage",site:"https://ai.bossmobilelifecoach.com",submitted_at:new Date().toISOString(),...(estimateSummary?{estimate:estimateSummary}:{}),...(qualification?{qualification}:{})};
    try{const dataDir=process.env.RAILWAY_VOLUME_MOUNT_PATH||path.join(__dirname,"data");fs.mkdirSync(dataDir,{recursive:true});fs.appendFileSync(path.join(dataDir,"business-intake.ndjson"),JSON.stringify(lead)+"\n","utf8");}catch(err){console.error("Business intake local record failed");}
    const urls=[
      [process.env.GOOGLE_HUB_WEBHOOK,"Google Hub"],
      [process.env.AI_BOSS_LEAD_WEBHOOK,"AI Boss lead"],
      [process.env.AIRTABLE_GUIDE_WEBHOOK,"Current lead fallback"]
    ].filter(([url],index,arr)=>url&&arr.findIndex(([candidate])=>candidate===url)===index);
    const results=await Promise.all(urls.map(([url,label])=>postWebhook(url,lead,label)));
    let aiQualification=null;
    if(process.env.GHL_INTAKE_WEBHOOK){
      const secret=String(process.env.AI_BOSS_INTAKE_SECRET||"").trim();
      const ghlResult=await postGhlIntakeWebhook(process.env.GHL_INTAKE_WEBHOOK,lead,
        secret?{"X-AI-Boss-Intake-Secret":secret}:{});
      results.push(ghlResult.ok);
      aiQualification=ghlResult.qualification;
    }
    const routed=results.filter(Boolean).length;
    const ghlConfigured=Boolean(process.env.GHL_INTAKE_WEBHOOK);
    const ghlDelivered=ghlConfigured && results.length>0 && results[results.length-1]===true;
    // Log only actual 2xx GoHighLevel intake acknowledgements, never infer a CRM
    // conversation or a paying customer from a received form submission.
    if(ghlDelivered){
      siteMetrics.record("outcome",{target:"crm_intake_ack"});
      if(pathKey==="estimate-checklist")siteMetrics.record("outcome",{target:"estimate"});
      try{
        const receiptsDir=process.env.RAILWAY_VOLUME_MOUNT_PATH||path.join(__dirname,"data");
        fs.mkdirSync(receiptsDir,{recursive:true});
        fs.appendFileSync(path.join(receiptsDir,"ghl-intake-ack.ndjson"),
          JSON.stringify({source:"go_high_level_webhook",accepted_at:new Date().toISOString(),type:"intake_acknowledged"})+"\n",
          {encoding:"utf8",mode:0o600});
      }catch{console.error("GoHighLevel acknowledgement could not be recorded for reporting");}
    }
    if(!ghlDelivered){
      siteMetrics.record("outcome",{target:"crm_intake_unconfirmed"});
      console.error("Business intake CRM delivery unconfirmed",{ghlConfigured,otherEndpointsAcknowledged:routed-(ghlDelivered?1:0)});
      return json(res,503,{ok:false,error:"We couldn't confirm delivery to our client system. Please email brian@bossmobility.net directly."});
    }
    let scopePacket=null;
    // Make a deterministic, nonbinding scope packet available instantly only
    // when both screenings allow the single-workflow standard service.
    if(qualification?.status==="standard_scope_candidate" &&
       (!aiQualification || aiQualification.status==="standard_scope_candidate")){
      try {
        scopePacket=buildSmartOutreachScopePacket({
          name,organization,goal:String(body.checklist?.goal||""),
          deliverables:String(body.checklist?.deliverables||""),
          qualification
        });
      } catch(error){console.error("Smart Outreach preliminary scope packet unavailable");}
    }
    return json(res,200,{ok:true,crm_received:true,
      ...(estimateSummary?{estimate:estimateSummary}:{}),
      ...(qualification?{qualification}:{}),
      ...(aiQualification?{aiQualification}:{}),
      ...(scopePacket?{scopePacket}:{})});
  }catch(err){console.error("Business intake error",err);return json(res,400,{ok:false,error:"Unable to process request."});}
}

function consentDataPath(){
  const base=(process.env.RAILWAY_VOLUME_MOUNT_PATH&&fs.existsSync(process.env.RAILWAY_VOLUME_MOUNT_PATH))?process.env.RAILWAY_VOLUME_MOUNT_PATH:path.join(__dirname,"data");
  fs.mkdirSync(base,{recursive:true});
  return path.join(base,"media-ai-consents.ndjson");
}
function safeConsentRecord(record){
  const copy={...record};
  delete copy.ip_address; delete copy.user_agent; delete copy.consent_text;
  return copy;
}
function isConsentAdmin(req){
  const token=String(process.env.MEDIA_CONSENT_ADMIN_TOKEN||"");
  const supplied=String(req.headers["x-admin-token"]||"");
  return (Boolean(token)&&supplied===token)||isBossSsoSession(req);
}
async function handleMediaAiConsent(req,res){
  try{
    const body=JSON.parse(await readBody(req)||"{}");
    const full_name=String(body.full_name||"").trim().slice(0,160),email=String(body.email||"").trim().slice(0,254).toLowerCase(),typed_signature=String(body.typed_signature||"").trim().slice(0,160),consent_text=String(body.consent_text||"").trim().slice(0,5000);
    if(!full_name||!email||!email.includes("@")||!typed_signature||!consent_text)return json(res,400,{ok:false,error:"Name, valid email, signature, and consent are required."});
    const flags=["allow_photo","allow_video","allow_voice","allow_name_likeness","allow_testimonial","allow_website_social","allow_education_training","allow_marketing","allow_ai_assisted_editing","consent_all"];
    const record={record_type:"media_ai_consent",consent_version:"2026-09-29-v2",full_name,email,project_or_purpose:String(body.project_or_purpose||"").trim().slice(0,500),typed_signature,consent_text,submitted_at:new Date().toISOString(),ip_address:String(req.headers["x-forwarded-for"]||req.socket.remoteAddress||"").split(",")[0].trim().slice(0,120),user_agent:String(req.headers["user-agent"]||"").slice(0,500)};
    for(const key of flags)record[key]=Boolean(body[key]);
    if(!(record.consent_all||record.allow_photo||record.allow_video||record.allow_voice||record.allow_name_likeness||record.allow_testimonial))return json(res,400,{ok:false,error:"Select at least one type of material you permit us to use."});
    fs.appendFileSync(consentDataPath(),JSON.stringify(record)+"\n","utf8");
    const consentWebhook=process.env.AIRTABLE_CONSENT_WEBHOOK||process.env.AIRTABLE_GUIDE_WEBHOOK;
    const confirmPayload={record_type:"media_ai_consent_confirmation",to_email:email,to_name:full_name,subject:"Your Media & AI Permission was received",message:`Hi ${full_name}, thank you. We received your Media & AI Permission choices for AI Boss Mobility / Papa Life on ${new Date(record.submitted_at).toLocaleDateString("en-US")}. We’ll only use the materials you approved. If you ever have a question about your permission, reply to Brian directly.`,consent_version:record.consent_version,submitted_at:record.submitted_at};
    const [stored,noted]=await Promise.all([
      postWebhook(consentWebhook,record,"Consent"),
      postWebhook(process.env.MEDIA_CONSENT_CONFIRMATION_WEBHOOK,confirmPayload,"Consent confirmation")
    ]);
    return json(res,200,{ok:true,consent_version:record.consent_version,submitted_at:record.submitted_at,external_record:stored,confirmation_sent:noted});
  }catch(err){console.error("Consent error",err);return json(res,400,{ok:false,error:"Unable to record permission."});}
}
async function handleConsentAdminList(req,res){
  if(!isConsentAdmin(req))return json(res,401,{ok:false,error:"Unauthorized"});
  try{
    const file=consentDataPath();
    if(!fs.existsSync(file))return json(res,200,{ok:true,records:[]});
    const rows=fs.readFileSync(file,"utf8").split(/\r?\n/).filter(Boolean).map(line=>{try{return JSON.parse(line)}catch{return null}}).filter(Boolean);
    rows.sort((a,b)=>String(b.submitted_at||"").localeCompare(String(a.submitted_at||"")));
    return json(res,200,{ok:true,records:rows.map(safeConsentRecord)});
  }catch(err){console.error("Consent admin read error",err);return json(res,500,{ok:false,error:"Unable to load records."});}
}


/* PayPal checkout: sandbox by default, and unavailable until credentials are configured.
   The server alone decides the charge amount; clients cannot supply prices. */
const paypalPending=new Map();
function paypalBase(){return process.env.PAYPAL_MODE==="live"?"https://api-m.paypal.com":"https://api-m.sandbox.paypal.com";}
function paypalReady(){return Boolean(process.env.PAYPAL_CLIENT_ID&&process.env.PAYPAL_CLIENT_SECRET);}
async function paypalToken(){
  const basic=Buffer.from(process.env.PAYPAL_CLIENT_ID+":"+process.env.PAYPAL_CLIENT_SECRET).toString("base64");
  const response=await fetch(paypalBase()+"/v1/oauth2/token",{method:"POST",headers:{"Authorization":"Basic "+basic,"Content-Type":"application/x-www-form-urlencoded"},body:"grant_type=client_credentials",signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error("PayPal authentication failed");
  return (await response.json()).access_token;
}
async function paypalRequest(url,method,body,token){
  const response=await fetch(paypalBase()+url,{method,headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json","PayPal-Request-Id":body?.reference_id||require("crypto").randomUUID()},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw Error("PayPal request failed: "+response.status);
  return result;
}
async function paypalCheckout(req,res){
  if(!paypalReady())return json(res,503,{ok:false,error:"PayPal checkout is being configured. No payment was taken."});
  try{
    const input=JSON.parse(await readBody(req)||"{}");
    const email=String(input.email||"").trim().toLowerCase().slice(0,254);
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return json(res,400,{ok:false,error:"A valid customer email is required."});
    const plan=String(input.plan||"full");
    if(!["full","first_half","second_half"].includes(plan))return json(res,400,{ok:false,error:"Unknown payment option."});
    // Second-half payment cannot be issued without a verified first-half payment.
    if(plan==="second_half")return json(res,403,{ok:false,error:"The remaining payment requires a verified first payment and an individual invoice."});
    const amount=plan==="full"?"149.00":"74.50";
    const token=await paypalToken();
    const order=await paypalRequest("/v2/checkout/orders","POST",{intent:"CAPTURE",purchase_units:[{reference_id:require("crypto").randomUUID(),description:"AI Clarity & Quick Start consultation — "+(plan==="full"?"full payment":"first half, balance due before meeting"),amount:{currency_code:"USD",value:amount}}],application_context:{shipping_preference:"NO_SHIPPING",user_action:"PAY_NOW"}},token);
    const approval=(order.links||[]).find(x=>x.rel==="approve"&&/^https:\/\/(www\.)?paypal\.com\//.test(x.href)||x.rel==="approve"&&/^https:\/\/www\.sandbox\.paypal\.com\//.test(x.href));
    if(!order.id||!approval)return json(res,502,{ok:false,error:"PayPal did not return an approval link."});
    paypalPending.set(order.id,{email,plan,amount,status:"created",created:Date.now()});
    return json(res,200,{ok:true,order_id:order.id,approval_url:approval.href,mode:process.env.PAYPAL_MODE==="live"?"live":"sandbox"});
  }catch(err){console.error("PayPal checkout initialization failed",err.message);return json(res,502,{ok:false,error:"Checkout could not be started. No confirmed payment."});}
}
async function paypalCapture(req,res){
  if(!paypalReady())return json(res,503,{ok:false,error:"PayPal is not configured."});
  try{
    const input=JSON.parse(await readBody(req)||"{}"),id=String(input.order_id||"");
    const record=paypalPending.get(id);
    if(!record||!/^[-A-Z0-9]{8,40}$/.test(id))return json(res,404,{ok:false,error:"Unknown checkout session."});
    if(record.status==="paid")return json(res,200,{ok:true,paid:true,order_id:id});
    const token=await paypalToken();
    const capture=await paypalRequest("/v2/checkout/orders/"+encodeURIComponent(id)+"/capture","POST",{},token);
    const payment=capture.purchase_units?.[0]?.payments?.captures?.[0];
    if(capture.status!=="COMPLETED"||payment?.status!=="COMPLETED"||payment.amount?.currency_code!=="USD"||payment.amount?.value!==record.amount)return json(res,409,{ok:false,paid:false,error:"Payment is not verified as complete."});
    record.status="paid";record.capture_id=payment.id;
    try{const dir=process.env.RAILWAY_VOLUME_MOUNT_PATH||path.join(__dirname,"data");fs.mkdirSync(dir,{recursive:true});fs.appendFileSync(path.join(dir,"paypal-verified-payments.ndjson"),JSON.stringify({order_id:id,capture_id:payment.id,email:record.email,plan:record.plan,amount:record.amount,verified_at:new Date().toISOString()})+"\\n");}catch(err){console.error("PayPal receipt persistence failed");return json(res,503,{ok:false,error:"Payment captured but receipt could not be safely recorded. Contact support; do not pay again."});}
    return json(res,200,{ok:true,paid:true,order_id:id,consultation_ready:record.plan==="full"});
  }catch(err){console.error("PayPal capture verification failed",err.message);return json(res,502,{ok:false,error:"Payment status could not be verified. Do not retry payment until checked."});}
}

const supportHandler = require("./purchase-support").installPurchaseSupport({readBody,json,isAdmin:isConsentAdmin});
const outreachHandler = require("./outreach-conversations").installOutreachConversations({readBody,json,isAdmin:isConsentAdmin});
const macOSHandler = require("./ai-boss-mac-os").installMacOS({readBody,json,isAdmin:isConsentAdmin});
const ssoHandler=installBossSso({json});

// Enforced headers for ALL website and API responses, including errors.
// Keep voice/chat microphone permissions available and allow existing embedded
// support, checkout and digital-twin providers; avoid changing their behavior.
const SECURITY_HEADERS=Object.freeze({
  "Strict-Transport-Security":"max-age=86400",
  "Content-Security-Policy":[
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "script-src 'self' 'unsafe-inline' https://link.msgsndr.com https://unpkg.com https://www.googletagmanager.com https://*.elevenlabs.io https://*.11labs.io",
    "style-src 'self' 'unsafe-inline' https:",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    "connect-src 'self' https: wss:",
    "media-src 'self' blob: https:",
    "frame-src https:",
    "form-action 'self' https:",
    "upgrade-insecure-requests"
  ].join('; '),
  "X-Frame-Options":"SAMEORIGIN",
  "X-Content-Type-Options":"nosniff",
  "Referrer-Policy":"strict-origin-when-cross-origin",
  "Permissions-Policy":"camera=(), geolocation=()"
});
function applySecurityHeaders(res){for(const [name,value] of Object.entries(SECURITY_HEADERS))res.setHeader(name,value);}

http.createServer(async(req,res)=>{
  applySecurityHeaders(res);
  const route=(req.url||"").split("?")[0];
  // Owner-approved BossMobility.net pilot: isolate this hostname from the
  // existing AI Boss / Papa Life routes, leave all payments and APIs unchanged.
  if (["GET","HEAD"].includes(req.method) && require("./sales-assistant-home").isPilotHome(req.headers.host,route)){
    const page=fs.readFileSync(path.join(root,"sales-assistant-pilot.html"));
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex"});
    return res.end(req.method==="HEAD"?"":page);
  }
  // Owner directive 2026-11-25: no new custom consulting sales during transition.
  // Historical records, customer support, owner tools and educational resources remain intact.
  let salesPath=route;
  try { salesPath=decodeURIComponent(route); } catch {}
  salesPath=path.posix.normalize(salesPath).replace(/\/+$/,"").replace(/\.html$/i,"").toLowerCase();
  const pausedPages=new Set(["/smart-outreach","/consulting-services","/estimate-checklist","/monthly-website-support","/start-project","/clarity-session","/consulting-delivery-guide","/for-business-owners","/for-churches-and-nonprofits","/for-educators-and-workforce","/ai-consulting-east-bay","/human-centered-ai-strategy","/explore","/start","/journey","/site-directory","/recommended-software-hosting"]);
  if (["GET","HEAD"].includes(req.method) && (salesPath==="" || salesPath==="/" || salesPath==="/index" || pausedPages.has(salesPath))){
    const isHome = salesPath === "" || salesPath === "/" || salesPath === "/index";
    const notice = fs.readFileSync(path.join(root, isHome ? "service-transition.html" : "business-clarity-resources.html"));
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":isHome ? "all" : "noindex"});
    return res.end(req.method==="HEAD"?"":notice);
  }
  if (salesPath==="/estimate-offers.json" || salesPath==="/estimate-offers"){
    return json(res,200,{offers:[],sales_paused:true});
  }
  if (salesPath==="/api/business-intake" || salesPath==="/api/paypal/create-order" || salesPath==="/api/paypal/capture-order"){
    return json(res,503,{ok:false,sales_paused:true,error:"New consulting requests and payments are paused. No payment was taken. For an existing purchase, use /purchase-help."});
  }
  if (salesPath==="/api/payments/clarity-checkout" || salesPath==="/api/payments/provider" || salesPath==="/api/paypal/status"){
    return json(res,200,{available:false,configured:false,checkout_ready:false,project_requests_ready:false,estimate_checklist_ready:false,live_enabled:false,direct_paypal_checkout_enabled:false,sales_paused:true,reason:"New consulting sales are paused."});
  }

  if((req.method==="GET"||req.method==="HEAD") && ["/estimate-checklist","/estimate-checklist.html"].includes(route) && new URL(req.url,"http://localhost").searchParams.get("offer")==="service-01") {
    res.writeHead(302,{Location:"/clarity-session","Cache-Control":"no-store"}); return res.end();
  }
  if(req.method==="POST"&&route==="/api/site-traffic/event")return siteMetrics.acceptEvent(req,res);
  if(req.method==="GET"&&route==="/api/site-traffic/report")return siteMetrics.serveReport(req,res,isBossSsoSession(req));
  if(route==="/api/music-feedback/event"&&["OPTIONS","POST"].includes(req.method))return albumFeedback.accept(req,res);
  if(route==="/api/music-feedback/report"&&req.method==="GET")return albumFeedback.serve(req,res,isBossSsoSession(req));
  // The Trellis trial is an AI Boss-only, reversible, default-off module.
  const trellisOn=process.env.TRELLIS_TRIAL_ENABLED==="true" && Date.now()<Date.parse("2026-12-01T00:00:00-08:00");
  if(route==="/trellis-trial" || route==="/trellis-trial.html" || route==="/api/trellis-trial"){
    if(!trellisOn)return json(res,404,{error:"Trial not available"});
    if(route==="/api/trellis-trial"){
      if(req.method!=="POST")return json(res,405,{error:"Method not allowed"});
      let body="";for await(const part of req){body+=part;if(body.length>4096)return json(res,413,{error:"Too large"});}
      let question="";try{question=String(JSON.parse(body).question||"").toLowerCase().slice(0,1000);}catch{return json(res,400,{error:"Invalid request"});}
      const link="https://trellis.hortus.ai/sign-up?ref=HdygwSij";
      let answer="Trellis is a marketplace for exploring and comparing AI tools and services. Official guide: https://trellis.hortus.ai/guide";
      if(/papa life|fatherhood|papa framework/.test(question))answer="Papa Life is a separate service and outside this Trellis trial.";
      else if(/register me|send my|submit my|automatically refer/.test(question))answer="I cannot register you or transmit contact details. If you independently choose to join as a vendor, use Brian's link: "+link;
      else if(/price|pricing|cost|subscription|commission|fee/.test(question))answer="I cannot verify current vendor pricing. Check the Trellis guide or signed-in vendor billing information: https://trellis.hortus.ai/guide";
      else if(/partner|endorse/.test(question))answer="This is an authorized information-reference trial, not a claim of a formal partnership.";
      else if(/join|vendor|sign.?up|refer|invitation|list my service/.test(question))answer="Interested in listing your AI service? You can choose Brian's Trellis vendor invitation: "+link+". Trellis handles enrollment and attribution.";
      return json(res,200,{answer});
    }
    req.url="/trellis-trial.html";
  }

  if(route==="/auth/papa/start" || route==="/auth/papa/callback" || route==="/auth/papa/logout")return ssoHandler(req,res);
  if(route==="/api/outreach-conversations")return outreachHandler(req,res);
  if(route==="/api/purchase-support" && ["POST","GET"].includes(req.method)){await supportHandler(req,res,route);return;}
  if(req.method==="GET"&&route==="/api/payments/clarity-checkout"){
    const url=String(process.env.GHL_CLARITY_PAYMENT_URL||"");
    const valid=/^https:\/\/[a-z0-9.-]+\//i.test(url)&&(/(^|\.)leadconnectorhq\.com$/i.test(new URL(url||"https://invalid.local").hostname)||/(^|\.)gohighlevel\.com$/i.test(new URL(url||"https://invalid.local").hostname)||new URL(url||"https://invalid.local").hostname==="link.fastpaydirect.com");
    return json(res,200,{provider:"gohighlevel",available:valid,url:valid?url:null,price_usd:"149.00",verification_ready:false});
  }
  if(req.method==="GET"&&route==="/api/payments/provider")return json(res,200,{provider:"gohighlevel",processor:"gohighlevel_hosted_payment_links",checkout_ready:false,project_requests_ready:true,agreement_required:true,estimate_checklist_ready:true,depositPercent:50,finalInvoice:"After agreed completion and acceptance",reason:"Custom consulting project requests use the estimate checklist. Fixed-price digital products are separate and do not require deposits or estimates. After estimate/scope approval the 50% deposit invoice may be requested, without charging automatically. The customer signs the exact agreement after the deposit. Work remains blocked until the matching successful deposit and signed agreement are independently verified. The final 50% invoice remains blocked until completed-work preview delivery, independent QA, and verified customer acceptance. Direct checkout remains disabled until all provider-backed authorization gates are verified.",direct_paypal_checkout_enabled:false});
  if(req.method==="GET"&&route==="/api/paypal/status")return json(res,200,{configured:paypalReady(),mode:process.env.PAYPAL_MODE==="live"?"live":"sandbox",live_enabled:paypalReady()&&process.env.PAYPAL_MODE==="live"});
  if(route==="/api/ai-boss-os/mac-event" || route==="/api/ai-boss-os/daily" || route==="/api/ai-boss-os/oracle-results") return macOSHandler(req,res);
  if(req.method==="POST"&&route==="/api/paypal/create-order")return paypalCheckout(req,res);
  if(req.method==="POST"&&route==="/api/paypal/capture-order")return paypalCapture(req,res);
  if(req.method==="GET"&&route==="/api/gemini-voice/status")return json(res,200,{available:false});
  if(req.method==="POST"&&route==="/api/gemini-voice/session")return json(res,410,{ok:false,error:"Gemini voice is disconnected."});
  if(req.method==="GET"&&route==="/api/website-inquiry-review")return handleWebsiteInquiryReview(req,res);
  if(req.method==="POST"&&route==="/api/sales-assistant-inquiry")return handlePilotInquiry(req,res);
  if(req.method==="POST"&&route==="/api/guide")return handleGuideLead(req,res);
  if(req.method==="POST"&&route==="/api/business-intake")return handleBusinessIntake(req,res);
  if(req.method==="POST"&&route==="/api/media-ai-consent")return handleMediaAiConsent(req,res);
  if(req.method==="GET"&&route==="/api/media-ai-consents")return handleConsentAdminList(req,res);
  if(req.method!=="GET"&&req.method!=="HEAD")return json(res,405,{ok:false,error:"Method not allowed"});
  if(route==="/favicon.ico"){res.writeHead(302,{Location:"/favicon.svg","Cache-Control":"public, max-age=86400"});return res.end();}
  const file=resolveFile(req.url);if(!file){res.writeHead(400);return res.end("Bad request");}
  // Stream videos with byte-range support so browser players can seek and play
  // without buffering the entire file. All other pages keep their existing handling.
  if(path.extname(file).toLowerCase()===".mp4"){
    return fs.stat(file,(err,stat)=>{
      if(err||!stat.isFile()){
        return fs.readFile(path.join(root,"404.html"),(_,fallback)=>{
          res.writeHead(404,{"Content-Type":"text/html; charset=utf-8"});
          res.end(fallback||"Not found");
        });
      }
      const total=stat.size;
      const headers={"Content-Type":"video/mp4","Accept-Ranges":"bytes","Cache-Control":"public, max-age=3600"};
      const value=req.headers.range;
      let start=0,end=total-1,status=200;
      if(value!==undefined){
        const m=/^bytes=(\d*)-(\d*)$/.exec(String(value));
        if(!m||(!m[1]&&!m[2])){
          res.writeHead(416,{...headers,"Content-Range":`bytes */${total}`});
          return res.end();
        }
        start=m[1]?Number(m[1]):Math.max(0,total-Number(m[2]));
        end=m[1]&&m[2]?Math.min(total-1,Number(m[2])):total-1;
        if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||start>=total){
          res.writeHead(416,{...headers,"Content-Range":`bytes */${total}`});
          return res.end();
        }
        status=206;
      }
      const responseHeaders={...headers,"Content-Length":end-start+1};
      if(status===206)responseHeaders["Content-Range"]=`bytes ${start}-${end}/${total}`;
      res.writeHead(status,responseHeaders);
      if(req.method==="HEAD")return res.end();
      const stream=fs.createReadStream(file,{start,end});
      stream.on("error",()=>res.destroy());
      stream.pipe(res);
    });
  }
  fs.readFile(file,(err,data)=>{if(!err){res.writeHead(200,{"Content-Type":mime[path.extname(file).toLowerCase()]||"application/octet-stream","X-Content-Type-Options":"nosniff","Referrer-Policy":"strict-origin-when-cross-origin"});const payload=path.extname(file).toLowerCase()===".html"?siteMetrics.inject(addCopyright(addStructuredData(data.toString("utf8"),req.url),req.url),req.url,req.headers.host):data;return res.end(req.method==="HEAD"?"":payload);}fs.readFile(path.join(root,"404.html"),(_,fallback)=>{res.writeHead(404,{"Content-Type":"text/html; charset=utf-8"});res.end(fallback||"Not found");});});
}).listen(port,"0.0.0.0",()=>console.log(`AI Boss Mobility listening on ${port}`));
