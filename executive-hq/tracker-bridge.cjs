'use strict';
const {validAttention}=require('./tracker-attention.cjs');
const {validMarketing}=require('./marketing-snapshot.cjs');
const {validMusic}=require('./music-snapshot.cjs');
const INTAKE = '/internal/hq/tracker-snapshot';
const ORIGIN = 'https://hq.bossmobilelifecoach.com';
const MAX_BODY = 8192;
const ACCEPT_WINDOW_MS = 5 * 60_000;
const DISPLAY_WINDOW_MS = 75 * 60_000;
const METRICS = Object.freeze({
  completed: 'Assignment Tracker / Live Assignment States',
  promotions: 'Assignment Tracker / explicit publication records',
});
const tokenOK = token => typeof token === 'string' && token.length <= 4096 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token);

function parseSnapshot(obj, now) {
  if (!obj || obj.version !== 1 || !obj.metrics || typeof obj.metrics !== 'object' ||
    Array.isArray(obj.metrics) || Object.keys(obj).some(k => !['version','readAt','metrics','attention','marketing','music'].includes(k)) ||
    !Number.isSafeInteger(obj.readAt) || obj.readAt > now + 15_000 ||
    now - obj.readAt >= ACCEPT_WINDOW_MS) return null;
  const keys = Object.keys(obj.metrics);
  if (!keys.length || keys.some(k => !Object.hasOwn(METRICS,k) ||
    !Number.isSafeInteger(obj.metrics[k]) || obj.metrics[k] < 0)) return null;
  if (Object.hasOwn(obj,'attention')&&!validAttention(obj.attention))return null;
  if(Object.hasOwn(obj,'marketing')&&!validMarketing(obj.marketing,now))return null;
  if(Object.hasOwn(obj,'music')&&!validMusic(obj.music))return null;
  const evidence=Object.fromEntries(keys.map(k => [k, {
    value: obj.metrics[k], source: METRICS[k], asOf: new Date(obj.readAt).toISOString(),
  }]));
  if (Object.hasOwn(obj,'attention'))evidence.attention={items:obj.attention,asOf:new Date(obj.readAt).toISOString()};
  if(Object.hasOwn(obj,'marketing'))evidence.marketing={snapshot:obj.marketing,asOf:new Date(obj.readAt).toISOString()};
  if(Object.hasOwn(obj,'music'))evidence.music={snapshot:obj.music,asOf:new Date(obj.readAt).toISOString()};
  return {readAt:obj.readAt,evidence};
}
function createTrackerBridge({verifyPublisher, now=Date.now}={}) {
  if (typeof verifyPublisher !== 'function') return null;
  let current;
  async function receive(req,res) {
    if (req.url !== INTAKE) return false;
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Robots-Tag','noindex, nofollow');
    const done = code => { res.statusCode=code;res.end();return true; };
    const auth = req.headers.authorization;
    if (req.method !== 'POST' || typeof auth !== 'string' || !auth.startsWith('Bearer ') ||
      !tokenOK(auth.slice(7))) return done(404);
    try { if (!await verifyPublisher(auth.slice(7))) return done(404); }
    catch { return done(404); }
    if (req.headers['content-type'] !== 'application/json') return done(415);
    const length=Number(req.headers['content-length']);
    if (!Number.isSafeInteger(length) || length < 2 || length > MAX_BODY) return done(413);
    let data = Buffer.alloc(0);
    try {
      for await (const chunk of req) {
        if (data.length+chunk.length > MAX_BODY) return done(413);
        data=Buffer.concat([data,Buffer.from(chunk)]);
      }
      if (data.length !== length) return done(400);
      const snapshot=parseSnapshot(JSON.parse(data.toString('utf8')),now());
      if (!snapshot) return done(422);
      if (current && snapshot.readAt <= current.readAt) return done(409);
      current=snapshot;
      return done(204);
    } catch { return done(400); }
  }
  async function loadEvidence() {
    if (!current || now()-current.readAt >= DISPLAY_WINDOW_MS) return null;
    return structuredClone(current.evidence);
  }
  return {receive,loadEvidence};
}
async function publishEvidence({idToken, evidence, readAt, fetcher=fetch, now=Date.now}={}) {
  if (!tokenOK(idToken)) throw new Error('Tracker publisher not configured');
  const metrics=Object.fromEntries(Object.keys(METRICS).filter(k=>Object.hasOwn(evidence||{},k)).map(k=>[k,evidence[k]?.value]));
  const snapshot={version:1,readAt,metrics,...(evidence?.attention?{attention:evidence.attention.items}:{}),...(evidence?.marketing?{marketing:evidence.marketing.snapshot}:{}),...(evidence?.music?{music:evidence.music.snapshot}:{})};
  if (!parseSnapshot(snapshot,now())) throw new Error('No fresh verified tracker totals to publish');
  const reply=await fetcher(ORIGIN+INTAKE,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20_000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+idToken},body:JSON.stringify(snapshot)});
  if (reply.status!==204) throw new Error('HQ tracker snapshot was not accepted: HTTP '+reply.status);
}
module.exports={INTAKE,createTrackerBridge,publishEvidence};
