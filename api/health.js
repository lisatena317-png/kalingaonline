// GET /api/health — tells the website whether online verification is available, which AI
// provider is used, and what the consent notice must say. Never reveals any API key.
import { hasApiKey, ALLOWED_DOMAINS, providerInfo } from '../lib/config.js';
import { reviewQueueEnabled } from '../lib/store.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const info = providerInfo();
  res.status(200).json({
    online: hasApiKey(),
    sources: ALLOWED_DOMAINS,
    ai_provider: info ? info.id : null,
    ai_label: info ? info.label : null,
    model: info ? info.model : null,
    data_note: info ? info.data_note : '',
    review_queue: reviewQueueEnabled()
  });
}
