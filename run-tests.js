// Offline unit tests for the evidence rules in lib/verifier.js. No network, no API key.
//   node test/run-tests.js
import assert from 'node:assert/strict';
import { interpret, extractJson } from '../lib/verifier.js';

const search = { type: 'server_tool_use', id: 's', name: 'web_search', input: { query: 'q' } };
const results = urls => ({ type: 'web_search_tool_result', tool_use_id: 's', content: urls.map(url => ({ type: 'web_search_result', url, title: 't', encrypted_content: 'e' })) });
const cite = url => ({ type: 'web_search_result_location', url, title: 'T', cited_text: 'quoted text', encrypted_index: 'x' });
const json = o => ({ type: 'text', text: '```json\n' + JSON.stringify(o) + '\n```' });
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

t('cited verdict from an allowed domain is kept', () => {
  const r = interpret([search, results(['https://www.who.int/a']), { type: 'text', text: 'x', citations: [cite('https://www.who.int/a')] }, json({ verdict: 'contradicted', confidence: 'high', explanation: 'e' })], 'claim');
  assert.equal(r.status, 'contradicted'); assert.equal(r.sources.length, 1); assert.equal(r.reviewed, false);
});
t('verdict without citations is downgraded to insufficient', () => {
  const r = interpret([search, results(['https://www.who.int/a']), json({ verdict: 'supported', confidence: 'high', explanation: 'e' })], 'claim');
  assert.equal(r.status, 'insufficient'); assert.equal(r.confidence, 'low'); assert.ok(r.notes.includes('no_citations'));
});
t('citations from non-trusted domains are dropped', () => {
  const r = interpret([search, results(['https://blog.example.com/x']), { type: 'text', text: 'x', citations: [cite('https://blog.example.com/x')] }, json({ verdict: 'supported' })], 'c');
  assert.equal(r.sources.length, 0); assert.equal(r.status, 'insufficient');
});
t('lookalike domains are not trusted (who.int.evil.com, notwho.int)', () => {
  const r = interpret([search, results(['https://who.int.evil.com/a', 'https://notwho.int/a']), { type: 'text', text: 'x', citations: [cite('https://who.int.evil.com/a'), cite('https://notwho.int/a')] }, json({ verdict: 'supported' })], 'c');
  assert.equal(r.sources.length, 0);
});
t('citation must come from this search\'s results', () => {
  const r = interpret([search, results(['https://www.who.int/a']), { type: 'text', text: 'x', citations: [cite('https://www.who.int/other')] }, json({ verdict: 'supported' })], 'c');
  assert.equal(r.sources.length, 0); assert.equal(r.status, 'insufficient');
});
t('unknown verdict value becomes insufficient', () => {
  const r = interpret([json({ verdict: 'totally true' })], 'c'); assert.equal(r.status, 'insufficient');
});
t('missing JSON is handled', () => {
  const r = interpret([{ type: 'text', text: 'no json here' }], 'c'); assert.equal(r.status, 'insufficient'); assert.ok(r.notes.includes('no_structured_answer'));
});
t('extractJson takes the last fenced block', () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n``` text ```json\n{"a":2}\n```'), { a: 2 });
});
console.log(`\n${n} tests passed`);

// ---------------- Gemini (Google Search grounding) ----------------
import { interpretGemini, domainTrusted } from '../lib/verifier.js';
const g = (text, chunks, supports, extra = {}) => ({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP', groundingMetadata: { webSearchQueries: ['q'], groundingChunks: chunks.map(([title, id]) => ({ web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/' + id, title } })), groundingSupports: supports, ...extra } }] });
const J = o => '\n```json\n' + JSON.stringify(o) + '\n```';
let m = 0; const tg = (name, fn) => { fn(); m++; console.log('ok - gemini:', name); };

tg('trusted, cited source keeps the verdict; statements are labelled as AI statements', () => {
  const text = 'Hindi totoo ito.' + J({ verdict: 'contradicted', confidence: 'high', explanation: 'e' });
  const r = interpretGemini(g(text, [['who.int', 'a']], [{ segment: { startIndex: 0, endIndex: 16, text: 'Hindi totoo ito.' }, groundingChunkIndices: [0] }]), 'c');
  assert.equal(r.status, 'contradicted'); assert.equal(r.sources[0].domain, 'who.int'); assert.equal(r.sources[0].quote_kind, 'ai_statement'); assert.equal(r.ai_provider, 'gemini');
});
tg('untrusted and look-alike domains are dropped and the verdict downgraded', () => {
  const text = 'Totoo.' + J({ verdict: 'supported', confidence: 'high', explanation: 'e' });
  const r = interpretGemini(g(text, [['randomblog.com', 'a'], ['who.int.evil.com', 'b']], [{ segment: { startIndex: 0, endIndex: 6, text: 'Totoo.' }, groundingChunkIndices: [0, 1] }]), 'c');
  assert.equal(r.sources.length, 0); assert.equal(r.status, 'insufficient'); assert.ok(r.notes.some(n => n.startsWith('untrusted_sources_ignored')));
});
tg('no grounding at all -> insufficient', () => {
  const r = interpretGemini({ candidates: [{ content: { parts: [{ text: 'x' + J({ verdict: 'supported' }) }] }, finishReason: 'STOP' }] }, 'c');
  assert.equal(r.status, 'insufficient'); assert.ok(r.notes.includes('no_citations'));
});
tg('a trusted source that only supports the JSON block does not count', () => {
  const text = 'Paliwanag.' + J({ verdict: 'supported', explanation: 'e' });
  const js = text.indexOf('```json');
  const r = interpretGemini(g(text, [['who.int', 'a']], [{ segment: { startIndex: js + 10, endIndex: text.length, text: 'e' }, groundingChunkIndices: [0] }]), 'c');
  assert.equal(r.sources.length, 0); assert.equal(r.status, 'insufficient');
});
tg('search suggestions HTML is passed through for display', () => {
  const r = interpretGemini(g('x' + J({ verdict: 'insufficient' }), [], [], { searchEntryPoint: { renderedContent: '<div>chips</div>' } }), 'c');
  assert.equal(r.search_suggestions_html, '<div>chips</div>');
});
tg('domainTrusted accepts subdomains, rejects look-alikes', () => {
  assert.ok(domainTrusted('www.who.int')); assert.ok(domainTrusted('ods.od.nih.gov')); assert.ok(!domainTrusted('notwho.int')); assert.ok(!domainTrusted('who.int.evil.com')); assert.ok(!domainTrusted('WHO guidelines'));
});
console.log(`${m} Gemini tests passed`);
