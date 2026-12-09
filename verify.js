// POST /api/verify  { claim: string, lang?: "Filipino"|"Taglish"|"English", consent: true }
// Vercel-style Node serverless function (also used by dev-server.js).
import { hasApiKey } from '../lib/config.js';
import { verifyOnline } from '../lib/verifier.js';
import { clientIp, rateLimited, validateClaim, cacheGet, cacheSet } from '../lib/guard.js';
import { queueForReview, reviewQueueEnabled } from '../lib/store.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  if (!hasApiKey()) return res.status(503).json({ error: 'online_not_configured' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};
  if (body.consent !== true) return res.status(400).json({ error: 'consent_required' });

  const v = validateClaim(body.claim);
  if (v.error) return res.status(400).json(v);
  const lang = ['Filipino', 'Taglish', 'English'].includes(body.lang) ? body.lang : 'Filipino';

  if (rateLimited(clientIp(req))) return res.status(429).json({ error: 'rate_limited' });

  const cached = cacheGet(v.claim, lang);
  if (cached) return res.status(200).json({ ...cached, cached: true });

  try {
    const result = await verifyOnline(v.claim, lang);
    result.queued_for_review = reviewQueueEnabled() ? await queueForReview(result) : false;
    cacheSet(v.claim, lang, result);
    return res.status(200).json(result);
  } catch (e) {
    // Do not log the claim text (privacy); log only the error type.
    // Logs the provider's error (status + Google/Anthropic message). Never the claim or the key.
    console.error('kalinga verify failed:', e.code || '', '|', e.message);
    if (e.code === 'quota_exceeded') return res.status(429).json({ error: 'quota_exceeded' });
    return res.status(502).json({ error: 'upstream_error', reason: e.code || ('status_' + (e.status || 'unknown')) });
  }
}
