// Optional nurse-review queue. If SUPABASE_URL and SUPABASE_SERVICE_KEY are set, each online
// result is saved to the "kalinga_reviews" table (see supabase/schema.sql) with status "pending",
// so the team can review it and promote good entries into the offline database.
// Only the claim text and the result are stored. No IP address, no browser data.
import { SUPABASE_URL, SUPABASE_SERVICE_KEY } from './config.js';

export const reviewQueueEnabled = () => Boolean(SUPABASE_URL && SUPABASE_SERVICE_KEY);

export async function queueForReview(result) {
  if (!reviewQueueEnabled()) return false;
  try {
    const res = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/kalinga_reviews`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_SERVICE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
      },
      body: JSON.stringify({
        claim: result.claim,
        verdict: result.status,
        confidence: result.confidence,
        explanation: result.explanation,
        sources: result.sources,
        model: result.model,
        status: 'pending'
      })
    });
    return res.ok;
  } catch {
    return false;   // never block the user's result because the queue is down
  }
}
