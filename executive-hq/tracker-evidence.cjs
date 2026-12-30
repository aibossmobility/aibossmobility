'use strict';
const {collectAttention} = require('./tracker-attention.cjs');
const {marketingFromRows}=require('./marketing-snapshot.cjs');
const {OPS,EVENTS,musicFromRows}=require('./music-snapshot.cjs');
const {createSign} = require('node:crypto');

const SHEET_ID = '1Ne2YjFj7MLS5Tb_FPIbMh2gvvOciVJujUesfZ46M7fo';
const QUEUE = "'LIVE ASSIGNMENT STATES'!A1:I";
const IDENTITIES = "'ASSIGNMENT TRACKER'!A1:B";
const TRACKER = "'ASSIGNMENT TRACKER'!D1:E";
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const CACHE_MS = 60_000;
const str = value => String(value ?? '').trim();

function completionCount(rows) {
  if (str(rows?.[0]?.[0]) !== 'ASSIGNMENT ID' ||
      str(rows[0][4]) !== 'STATUS IN QUEUE' || str(rows[0][8]) !== 'FINISHED UTC') return null;
  const byId = new Map();
  for (const row of rows.slice(1)) {
    const id = str(row[0]), finished = str(row[8]);
    if (!id) continue;
    const complete = str(row[4]).toLowerCase() === 'completed' &&
      /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}:\d{2}(?:Z)?)?$/.test(finished) &&
      Number.isFinite(Date.parse(finished.replace(' ', 'T')));
    const prev = byId.get(id);
    byId.set(id, prev === undefined ? complete : prev && complete);
  }
  return [...byId.values()].filter(Boolean).length;
}

function canonicalPost(candidate) {
  let url;
  try { url = new URL(candidate.replace(/[.;!]+$/, '')); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const domain = url.hostname.replace(/^www\./, '');
  const p = url.pathname.replace(/\/$/, '');
  let id;
  if (domain === 'facebook.com' && /^\/(?:[\w.]+)\/posts\/[\w]+$/.test(p)) return 'fb:' + p;
  if (domain === 'instagram.com' && /^\/(?:reel|p)\/[\w-]+$/.test(p)) return 'ig:' + p.split('/').at(-1);
  if (domain === 'linkedin.com' && /^\/feed\/update\/urn:li:(?:ugcPost|activity):\d+$/.test(p)) return 'li:' + p;
  if (domain === 'alignable.com' && /^\/[\w-]+\/[\w-]+\/[\w-]+$/.test(p)) return 'al:' + p;
  if (domain === 'youtube.com' || domain === 'youtu.be') {
    id = domain === 'youtu.be' ? p.slice(1) : p === '/watch' ? url.searchParams.get('v') : /^\/shorts\//.test(p) ? p.slice(8) : '';
    if (/^[\w-]{11}$/.test(id ?? '')) return 'yt:' + id;
  }
  return null;
}

function promotionCount(rows) {
  if (str(rows?.[0]?.[0]) !== 'CURRENT STATE' || str(rows[0][1]) !== 'PROOF / TEST') return null;
  const keys = new Set();
  for (const row of rows.slice(1)) {
    const state = str(row[0]);
    // Require an explicit publication state; do not interpret status narratives.
    if (!/^(?:VERIFIED\s+)?PUBLISHED(?:\s|$)/i.test(state) ||
        /\b(?:NOT PUBLISHED|UNPUBLISHED|REMOVED|RETRACTED|FAILED)\b/i.test(state)) continue;
    for (const item of str(row[1]).matchAll(/https:\/\/[^\s<>"()[\]{},]+/g)) {
      const key = canonicalPost(item[0]);
      if (key) keys.add(key);
    }
  }
  return keys.size;
}

function evidenceFromRows(queue, tracker, readAt) {
  const evidence = {};
  const asOf = new Date(readAt).toISOString();
  for (const [key, value, source] of [
    ['completed', completionCount(queue), 'Assignment Tracker / Live Assignment States'],
    ['promotions', promotionCount(tracker), 'Assignment Tracker / explicit publication records'],
  ]) {
    if (value !== null) evidence[key] = {value, source, asOf};
  }
  return evidence;
}

function configureTrackerReader({credentialJson, tokenProvider, includeAttention=false, includeMusic=false, fetcher = fetch, now = Date.now} = {}) {
  if (!credentialJson && typeof tokenProvider !== 'function') return undefined;
  let token, renewAt = 0, cached, cachedAt = -Infinity;
  async function accessToken() {
    if (typeof tokenProvider === 'function') {
      const access=await tokenProvider();
      if (typeof access !== 'string' || !access || /\s/.test(access)) throw new Error('Missing short-lived Google credential');
      return access;
    }
    const at = now();
    if (token && at < renewAt) return token;
    const account = JSON.parse(credentialJson);
    if (account.type !== 'service_account' || !/^[^@\s]+@[a-z0-9.-]+\.gserviceaccount\.com$/i.test(account.client_email ?? '') ||
        typeof account.private_key !== 'string') throw new Error('Invalid HQ Google service identity');
    const iat = Math.floor(at / 1000);
    const head = Buffer.from(JSON.stringify({alg:'RS256',typ:'JWT'})).toString('base64url');
    const body = Buffer.from(JSON.stringify({iss:account.client_email, scope:SCOPE, aud:TOKEN_URL, iat, exp:iat+3600})).toString('base64url');
    const signed = head+'.'+body;
    const assertion = signed+'.'+createSign('RSA-SHA256').update(signed).end().sign(account.private_key,'base64url');
    const reply = await fetcher(TOKEN_URL,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
      body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
    if (!reply.ok) throw Object.assign(new Error('HQ Google authorization unavailable'),{status:reply.status});
    const auth = await reply.json(), ttl = Number(auth.expires_in);
    if (typeof auth.access_token !== 'string' || !auth.access_token || !Number.isFinite(ttl) || ttl <= 0)
      throw new Error('Invalid HQ Google token response');
    token = auth.access_token;
    renewAt = at + Math.max(0,Math.min(ttl,3600)-60)*1000;
    return token;
  }

  return async function loadEvidence() {
    const at = now();
    if (cached && at - cachedAt < CACHE_MS) return cached;
    const url = new URL('https://sheets.googleapis.com/v4/spreadsheets/'+SHEET_ID+'/values:batchGet');
    url.searchParams.append('ranges', QUEUE);
    url.searchParams.append('ranges', TRACKER);
    if (includeAttention) url.searchParams.append('ranges',IDENTITIES);
    if(includeMusic){url.searchParams.append('ranges',OPS);url.searchParams.append('ranges',EVENTS);}
    url.searchParams.set('valueRenderOption','FORMATTED_VALUE');
    const reply = await fetcher(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(7000),
      headers:{Authorization:'Bearer '+await accessToken(), Accept:'application/json'}});
    if (!reply.ok) {
      const data = await reply.json().catch(()=>null);
      if (reply.status === 401) { token = undefined; renewAt = 0; }
      throw Object.assign(new Error('HQ Tracker read unavailable'),{status:reply.status,error:data?.error});
    }
    const output = await reply.json();
    if (output?.spreadsheetId !== SHEET_ID || output?.valueRanges?.length !== ((includeAttention?3:2)+(includeMusic?2:0)) ||
        !output.valueRanges[0].range?.startsWith("'LIVE ASSIGNMENT STATES'!") ||
        !output.valueRanges[1].range?.startsWith("'ASSIGNMENT TRACKER'!")) throw new Error('Unexpected HQ Tracker response');
    const evidence = evidenceFromRows(output.valueRanges[0].values,output.valueRanges[1].values,now());
    if (includeAttention && output.valueRanges[2]?.range?.startsWith("'ASSIGNMENT TRACKER'!A1:B")) {
      const items=collectAttention(output.valueRanges[2].values,output.valueRanges[1].values,now());
      if (items!==undefined) evidence.attention={items,asOf:new Date(now()).toISOString()};
    }
    if(includeMusic){
      const i=includeAttention?3:2, a=output.valueRanges[i], b=output.valueRanges[i+1];
      if(a?.range?.startsWith("'MUSIC OPERATIONS'!")&&b?.range?.startsWith("'MUSIC EVIDENCE'!")){
        const snapshot=musicFromRows(a.values,b.values);
        if(snapshot)evidence.music={snapshot,asOf:new Date(now()).toISOString()};
      }
    }
    const marketing=marketingFromRows(output.valueRanges[1].values,now());
    if(marketing)evidence.marketing={snapshot:marketing,asOf:new Date(now()).toISOString()};
    if (!Object.keys(evidence).length) return null;
    cached = evidence;
    cachedAt = now();
    return cached;
  };
}

module.exports = {configureTrackerReader,evidenceFromRows,SHEET_ID,QUEUE,TRACKER};
