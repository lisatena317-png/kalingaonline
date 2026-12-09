// KALINGA online verification: live search of health sources + evidence assessment.
// Two providers share the same prompt, the same result format and the same evidence rules:
//   - Gemini (Google) with Google Search grounding — free tier available
//   - Claude (Anthropic) with the web search tool — paid
//
// Evidence rules (enforced here, for both providers):
// 1. Only sources that the search API itself reports as used (Gemini: groundingChunks linked by
//    groundingSupports; Claude: citations) are shown. Links the model merely writes are ignored.
// 2. Sources must be on a trusted domain (ALLOWED_DOMAINS); look-alike domains are rejected.
// 3. A verdict other than "insufficient" needs at least one such trusted, cited source;
//    otherwise it is downgraded to "insufficient".
// 4. Every result is marked unreviewed (reviewed:false) until a nurse approves it.

import {
  ALLOWED_DOMAINS, MAX_CLAIM_CHARS, provider,
  GEMINI_MODEL, GEMINI_BASE, ANTHROPIC_MODEL, API_BASE, API_VERSION, MAX_SEARCHES
} from './config.js';

export const VERDICTS = ['supported', 'partial', 'contradicted', 'insufficient'];

const LANG = {
  Filipino: 'natural, everyday Filipino (Tagalog); keep common medical terms in English when Filipinos normally use them',
  Taglish: 'conversational Taglish',
  English: 'simple English'
};

export function buildPrompt(claim, lang, siteHint = false) {
  const sites = ALLOWED_DOMAINS.slice(0, 6).map(d => 'site:' + d).join(' OR ');
  return `You are KALINGA's online evidence checker for the Filipino public, supervised by nurses.

Health claim to check:
"""${claim}"""

Instructions:
1. Search the web for what authoritative health sources say about this exact claim. ${siteHint
    ? `Search ONLY official health sources, for example with queries that include: ${sites}. Ignore blogs, news, forums, social media and shops.`
    : 'Prefer the Philippine DOH and FDA, then WHO, then other results.'} Search in English and, if useful, Filipino.
2. Base your judgment ONLY on what the retrieved official pages say. Do not rely on memory.
3. Choose one verdict:
   - "supported": the sources clearly agree with the claim.
   - "partial": part of it is true, but it is exaggerated, missing conditions, or only true for some people.
   - "contradicted": the sources clearly disagree with the claim.
   - "insufficient": the sources do not address the claim, the evidence is weak or conflicting, or you could not find relevant official pages. When in doubt, choose this.
4. Never diagnose and never give medicine doses. If the claim describes emergency symptoms, say to go to a hospital or call 911.
5. Write the explanation for a grade-6 reading level in ${LANG[lang] || LANG.Filipino}. 2-4 sentences.

First write a short analysis based on the sources. Then end your reply with ONLY this JSON in a \`\`\`json fenced block:
{"verdict":"supported|partial|contradicted|insufficient","confidence":"low|medium|high","explanation":"...","what_to_do":"one sentence of practical advice","needs_professional":true|false,"urgent":true|false}`;
}

/* ------------------------------------------------------------------ shared helpers */
export function domainTrusted(hostOrTitle) {
  const h = String(hostOrTitle || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[\/\s:]/)[0];
  if (!h || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(h)) return false;
  return ALLOWED_DOMAINS.some(d => { const dom = d.split('/')[0].toLowerCase(); return h === dom || h.endsWith('.' + dom); });
}
const hostOf = u => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };

export function extractJson(text) {
  const fences = [...text.matchAll(/```json\s*([\s\S]*?)```/gi)];
  const cand = fences.length ? fences[fences.length - 1][1] : (text.match(/\{[\s\S]*\}(?![\s\S]*\{)/) || [])[0];
  if (!cand) return null;
  try { return JSON.parse(cand.trim()); } catch { return null; }
}

// Apply the evidence rules and build the result object both providers return.
function finalize({ text, sources, searched, notes, claim, model, providerId, extra = {} }) {
  const j = extractJson(text) || {};
  let verdict = VERDICTS.includes(j.verdict) ? j.verdict : 'insufficient';
  if (!sources.length && verdict !== 'insufficient') { verdict = 'insufficient'; notes.push('no_citations'); }
  if (!extractJson(text)) notes.push('no_structured_answer');
  return {
    status: verdict,
    provider: 'online-sources',
    ai_provider: providerId,
    claim,
    confidence: ['low', 'medium', 'high'].includes(j.confidence) ? (sources.length ? j.confidence : 'low') : 'low',
    explanation: String(j.explanation || '').slice(0, 1200) ||
      'Walang sapat na impormasyong nahanap mula sa mapagkakatiwalaang health sources para masuri ang claim na ito.',
    what_to_do: String(j.what_to_do || '').slice(0, 400),
    needs_professional: j.needs_professional !== false,
    urgent: j.urgent === true,
    sources: sources.slice(0, 5),
    searched: searched.slice(0, 6),
    reviewed: false,
    notes,
    model,
    checked_at: new Date().toISOString(),
    ...extra
  };
}

/* ------------------------------------------------------------------ Claude (Anthropic) */
// Claude citations carry real quoted text from the page ("quote").
export function interpretAnthropic(content, claim) {
  const text = content.filter(b => b.type === 'text').map(b => b.text).join('');
  const searched = [], errs = [], resultUrls = new Set(), notes = [];
  for (const b of content) {
    if (b.type === 'server_tool_use' && b.name === 'web_search') searched.push(String(b.input && b.input.query || ''));
    if (b.type === 'web_search_tool_result') {
      if (Array.isArray(b.content)) b.content.forEach(r => r && r.url && resultUrls.add(r.url));
      else if (b.content && b.content.error_code) errs.push(b.content.error_code);
    }
  }
  const seen = new Map();
  for (const b of content) {
    if (b.type !== 'text' || !Array.isArray(b.citations)) continue;
    for (const c of b.citations) {
      if (c.type !== 'web_search_result_location' || !c.url || !/^https:\/\//.test(c.url)) continue;
      if (!domainTrusted(hostOf(c.url))) continue;
      if (resultUrls.size && !resultUrls.has(c.url)) continue;
      const s = seen.get(c.url) || { url: c.url, title: String(c.title || c.url).slice(0, 200), domain: hostOf(c.url).replace(/^www\./, ''), quotes: [], quote_kind: 'source_text' };
      const q = String(c.cited_text || '').trim();
      if (q && s.quotes.length < 2 && !s.quotes.includes(q)) s.quotes.push(q.slice(0, 160));
      seen.set(c.url, s);
    }
  }
  if (errs.length) notes.push('search_errors:' + errs.join(','));
  return finalize({ text, sources: [...seen.values()], searched, notes, claim, model: ANTHROPIC_MODEL, providerId: 'anthropic' });
}
export const interpret = interpretAnthropic;   // backwards-compatible name used by older tests

async function anthropicCall(body) {
  const res = await fetch(`${API_BASE}/v1/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': API_VERSION },
    body: JSON.stringify(body)
  });
  if (!res.ok) { const e = new Error(`Anthropic API ${res.status}`); e.status = res.status; throw e; }
  return res.json();
}
async function verifyAnthropic(claim, lang) {
  const messages = [{ role: 'user', content: buildPrompt(claim, lang, false) }];
  const tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: MAX_SEARCHES, allowed_domains: ALLOWED_DOMAINS }];
  let all = [];
  for (let round = 0; round < 3; round++) {
    const r = await anthropicCall({ model: ANTHROPIC_MODEL, max_tokens: 2000, messages, tools });
    all = all.concat(r.content || []);
    if (r.stop_reason !== 'pause_turn') break;
    messages.push({ role: 'assistant', content: r.content });
  }
  return interpretAnthropic(all, claim);
}

/* ------------------------------------------------------------------ Gemini (Google) */
// Gemini grounding reports which sentences of ITS OWN answer are supported by which web results.
// It does not return quoted page text, so those sentences are shown as "AI statements based on
// this source" (quote_kind: "ai_statement"), never as quotes from the page.
// Source links are Google redirect links; the result's title is the site's domain, which is
// what the trusted-domain check uses.
export function interpretGemini(resp, claim) {
  const cand = (resp && resp.candidates && resp.candidates[0]) || {};
  const text = ((cand.content && cand.content.parts) || []).map(p => p.text || '').join('');
  const gm = cand.groundingMetadata || {};
  const notes = [];
  if (cand.finishReason && !['STOP', 'MAX_TOKENS'].includes(cand.finishReason)) notes.push('finish:' + cand.finishReason);
  const chunks = (gm.groundingChunks || []).map(c => c && c.web).map(w => w ? { uri: String(w.uri || ''), title: String(w.title || '') } : null);
  const trusted = new Set();
  chunks.forEach((c, i) => {
    if (!c || !/^https:\/\//.test(c.uri)) return;
    if (domainTrusted(c.title) || domainTrusted(hostOf(c.uri))) trusted.add(i);
  });
  const jsonStart = (() => { const m = [...text.matchAll(/```json/gi)]; return m.length ? m[m.length - 1].index : text.length; })();
  const bySrc = new Map();
  for (const s of gm.groundingSupports || []) {
    const seg = s && s.segment || {};
    if ((seg.startIndex || 0) >= jsonStart) continue;                      // ignore the JSON block itself
    const idx = (s.groundingChunkIndices || []).filter(i => trusted.has(i));
    for (const i of idx) {
      const c = chunks[i];
      const domain = domainTrusted(c.title) ? c.title.toLowerCase().replace(/^www\./, '') : hostOf(c.uri).replace(/^www\./, '');
      const e = bySrc.get(i) || { url: c.uri, title: domain, domain, quotes: [], quote_kind: 'ai_statement' };
      const t = String(seg.text || '').trim();
      if (t && e.quotes.length < 2 && !e.quotes.includes(t)) e.quotes.push(t.slice(0, 220));
      bySrc.set(i, e);
    }
  }
  const dropped = chunks.filter((c, i) => c && !trusted.has(i)).length;
  if (dropped) notes.push('untrusted_sources_ignored:' + dropped);
  const suggestions = gm.searchEntryPoint && typeof gm.searchEntryPoint.renderedContent === 'string' ? gm.searchEntryPoint.renderedContent : '';
  return finalize({
    text, sources: [...bySrc.values()], searched: (gm.webSearchQueries || []).map(String), notes, claim,
    model: GEMINI_MODEL, providerId: 'gemini',
    // Google requires apps to display Search Suggestions with grounded results.
    extra: { search_suggestions_html: suggestions.slice(0, 20000) }
  });
}

// Turn a Gemini error into a short, safe reason code + detail (never includes the key or the claim).
export function geminiReason(status, bodyText) {
  let g = {};
  try { g = (JSON.parse(bodyText || '{}').error) || {}; } catch {}
  const msg = String(g.message || '').replace(/AIza[0-9A-Za-z_\-]{10,}/g, '[key]').slice(0, 240);
  const gs = String(g.status || '');
  let reason = 'gemini_' + status;
  if (status === 429 || gs === 'RESOURCE_EXHAUSTED') reason = 'quota_exceeded';
  else if (/api key not valid|API_KEY_INVALID|invalid api key/i.test(msg + ' ' + JSON.stringify(g.details || ''))) reason = 'bad_api_key';
  else if (status === 403 || gs === 'PERMISSION_DENIED') reason = /not been used|disabled|SERVICE_DISABLED/i.test(msg) ? 'api_not_enabled' : 'permission_denied';
  else if (status === 404 || gs === 'NOT_FOUND') reason = 'model_not_found';
  else if (/location is not supported|FAILED_PRECONDITION/i.test(msg + ' ' + gs)) reason = 'region_not_supported';
  else if (status >= 500) reason = 'gemini_unavailable';
  return { reason, detail: `${status} ${gs} ${msg}`.trim() };
}

async function verifyGemini(claim, lang) {
  const url = `${GEMINI_BASE}/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': String(process.env.GEMINI_API_KEY || '').trim() },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: buildPrompt(claim, lang, true) }] }],
        tools: [{ google_search: {} }],
        // Gemini 2.5 "thinking" tokens count toward maxOutputTokens, so keep room for the answer.
        generationConfig: { temperature: 0.2, maxOutputTokens: 8192, thinkingConfig: { thinkingBudget: 1024 } }
      }),
      signal: AbortSignal.timeout(55000)
    });
  } catch (err) {
    const e = new Error('Gemini request failed: ' + (err && err.name));
    e.code = err && err.name === 'TimeoutError' ? 'timeout' : 'network_error';
    throw e;
  }
  if (!res.ok) {
    const { reason, detail } = geminiReason(res.status, await res.text().catch(() => ''));
    const e = new Error(`Gemini API ${detail}`); e.status = res.status; e.code = reason;
    throw e;
  }
  return interpretGemini(await res.json(), claim);
}

/* ------------------------------------------------------------------ entry point */
export async function verifyOnline(claim, lang = 'Filipino') {
  claim = String(claim || '').replace(/\s+/g, ' ').trim().slice(0, MAX_CLAIM_CHARS);
  const p = provider();
  if (p === 'gemini') return verifyGemini(claim, lang);
  if (p === 'anthropic') return verifyAnthropic(claim, lang);
  throw Object.assign(new Error('no provider'), { code: 'online_not_configured' });
}
