// Request guards: input checks, basic rate limiting, short-lived result cache.
// Serverless instances are short-lived, so the rate limit and cache are best-effort only.
import { MAX_CLAIM_CHARS, RATE_LIMIT_PER_MIN, CACHE_HOURS } from './config.js';

const hits = new Map();   // ip -> [timestamps]
const cache = new Map();  // normalized claim|lang -> {at, result}

export function clientIp(req) {
  const f = req.headers['x-forwarded-for'];
  return (Array.isArray(f) ? f[0] : String(f || '')).split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
}

export function rateLimited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > RATE_LIMIT_PER_MIN;
}

// Reject obvious personal data instead of sending it to a third-party API.
export function piiFound(t) {
  const h = [];
  if (/(\+?63|0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}/.test(t)) h.push('phone number');
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(t)) h.push('email address');
  return h;
}

export function validateClaim(claim) {
  const c = String(claim || '').replace(/\s+/g, ' ').trim();
  if (c.split(' ').length < 3) return { error: 'too_short' };
  if (c.length > MAX_CLAIM_CHARS) return { error: 'too_long' };
  if (/https?:\/\//i.test(c) && c.replace(/https?:\/\/\S+/gi, '').trim().split(' ').length < 3) return { error: 'link_only' };
  const p = piiFound(c);
  if (p.length) return { error: 'personal_info', detail: p };
  return { claim: c };
}

const key = (c, l) => l + '|' + c.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export function cacheGet(c, l) {
  const e = cache.get(key(c, l));
  return e && Date.now() - e.at < CACHE_HOURS * 3600e3 ? e.result : null;
}
export function cacheSet(c, l, result) {
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  cache.set(key(c, l), { at: Date.now(), result });
}
