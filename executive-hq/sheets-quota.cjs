'use strict';

// A Sheets quota error is not evidence that a metric is zero. Keep the
// cooldown scoped to this HQ loader and share reads already in progress.
const DEFAULT_COOLDOWN_MS = 60_000;

function isSheetsQuota(error) {
  const code = error?.response?.status ?? error?.statusCode ?? error?.status ?? error?.code;
  const body = error?.response?.data?.error ?? error?.error;
  const reasons = Array.isArray(body?.errors) ? body.errors : Array.isArray(error?.errors) ? error.errors : [];
  const status = body?.status ?? error?.status;
  return code === 429 || code === '429' || status === 'RESOURCE_EXHAUSTED' ||
    reasons.some(item => ['rateLimitExceeded', 'userRateLimitExceeded', 'quotaExceeded'].includes(item?.reason));
}

function protectSheetsLoader(read, {now = Date.now, cooldownMs = DEFAULT_COOLDOWN_MS} = {}) {
  let retryAt = null;
  let pending;
  const quotaResult = { evidence: null, quotaLimited: true };
  const load = async () => {
    if (retryAt !== null && now() < retryAt) return quotaResult;
    if (pending) return pending;
    pending = Promise.resolve().then(read).then(evidence => {
      retryAt = null;
      return { evidence, quotaLimited: false };
    }, error => {
      if (!isSheetsQuota(error)) throw error;
      retryAt = now() + cooldownMs;
      return quotaResult;
    }).finally(() => { pending = undefined; });
    return pending;
  };
  return load;
}

module.exports = { isSheetsQuota, protectSheetsLoader };
