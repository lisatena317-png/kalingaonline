// KALINGA online verification — configuration.
// Everything here can be changed with environment variables (see .env.example).

// Trusted sources. Subdomains are included automatically (e.g. "who.int" covers "www.who.int").
// With Claude the search itself is limited to these sites; with Gemini the server keeps only
// sources from these sites (Gemini's search has no domain filter).
export const ALLOWED_DOMAINS = (process.env.KALINGA_ALLOWED_DOMAINS ||
  [
    'doh.gov.ph',            // Department of Health (Philippines)
    'fda.gov.ph',            // FDA Philippines
    'philhealth.gov.ph',     // PhilHealth
    'pchrd.dost.gov.ph',     // DOST-PCHRD (Philippine health research)
    'herdin.ph',             // HERDIN: Philippine health research registry
    'who.int',               // World Health Organization (incl. WHO Philippines)
    'cdc.gov',               // US CDC
    'medlineplus.gov',       // US NIH MedlinePlus
    'nih.gov',               // US NIH (incl. PubMed / NCBI, NCCIH, ODS)
    'cochranelibrary.com'    // Cochrane systematic reviews
  ].join(',')).split(',').map(s => s.trim()).filter(Boolean);

// Which AI provider to use: "gemini" (free tier available) or "anthropic" (Claude, paid).
// Default: Gemini if a Gemini key is set, otherwise Claude if a Claude key is set.
export function provider() {
  const p = (process.env.KALINGA_PROVIDER || '').toLowerCase();
  if (p === 'gemini' || p === 'anthropic') return p;
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
  return null;
}
export const hasApiKey = () => {
  const p = provider();
  return p === 'gemini' ? Boolean(process.env.GEMINI_API_KEY) : p === 'anthropic' ? Boolean(process.env.ANTHROPIC_API_KEY) : false;
};

// Gemini (Google). gemini-2.5-flash has free Google Search grounding (up to 500 requests/day).
export const GEMINI_MODEL = process.env.KALINGA_GEMINI_MODEL || 'gemini-2.5-flash';
export const GEMINI_BASE = (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/$/, '');
// Free tier: Google may use submitted content to improve its products. Set to "paid" if your
// Gemini project has billing enabled, so the website shows the right notice.
export const GEMINI_TIER = (process.env.KALINGA_GEMINI_TIER || 'free').toLowerCase();

// Claude (Anthropic), paid.
export const ANTHROPIC_MODEL = process.env.KALINGA_MODEL || 'claude-sonnet-5-5';
export const API_BASE = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
export const API_VERSION = process.env.ANTHROPIC_VERSION || '2023-06-01';
export const MAX_SEARCHES = Number(process.env.KALINGA_MAX_SEARCHES || 4);

export const MAX_CLAIM_CHARS = 600;
export const RATE_LIMIT_PER_MIN = Number(process.env.KALINGA_RATE_LIMIT || 8);
export const CACHE_HOURS = Number(process.env.KALINGA_CACHE_HOURS || 24);

// Optional nurse-review queue (Supabase). Leave unset to store nothing.
export const SUPABASE_URL = process.env.SUPABASE_URL || '';
export const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || '';

// What the website tells users before they consent.
export function providerInfo() {
  const p = provider();
  if (p === 'gemini') return {
    id: 'gemini', label: 'Gemini ng Google', model: GEMINI_MODEL,
    data_note: GEMINI_TIER === 'paid' ? '' :
      'Gumagamit ang KALINGA ng libreng bersiyon ng Gemini API, kaya maaaring gamitin ng Google ang ipinadalang claim para pahusayin ang kanilang mga serbisyo.'
  };
  if (p === 'anthropic') return { id: 'anthropic', label: 'Claude ng Anthropic', model: ANTHROPIC_MODEL, data_note: '' };
  return null;
}
