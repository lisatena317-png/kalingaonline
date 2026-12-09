// TEST ONLY: a stand-in for the Gemini generateContent API with Google Search grounding, so the
// server can be tested without a key. Its answers are fixtures, not real assessments.
import http from 'node:http';
const R = id => `https://vertexaisearch.cloud.google.com/grounding-api-redirect/${id}`;
function body(claim) {
  if (/kangkong/i.test(claim)) return { candidates: [{ content: { parts: [{ text: 'Totoo ito.\n```json\n{"verdict":"supported","confidence":"high","explanation":"Totoo raw.","what_to_do":"x","needs_professional":false,"urgent":false}\n```' }] }, finishReason: 'STOP' }] };
  const a = 'Walang ebidensyang nakapagpapapayat ang suka nang mag-isa. ';
  const b = 'Ayon sa isang blog, sumusunog ito ng taba. ';
  const c = 'Balanseng pagkain at ehersisyo ang inirerekomenda ng DOH.';
  const j = '\n```json\n{"verdict":"partial","confidence":"medium","explanation":"Walang ebidensyang nakapagpapapayat ang suka nang mag-isa; balanseng pagkain at ehersisyo ang inirerekomenda.","what_to_do":"Kumonsulta sa health worker tungkol sa ligtas na pagbabawas ng timbang.","needs_professional":true,"urgent":false}\n```';
  const text = a + b + c + j, s = (t, from = 0) => text.indexOf(t, from);
  return { candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP', groundingMetadata: {
    webSearchQueries: ['suka pampapayat site:doh.gov.ph', 'vinegar weight loss site:who.int'],
    searchEntryPoint: { renderedContent: '<style>.c{font:13px sans-serif}</style><div class="c"><a href="https://www.google.com/search?q=suka" target="_blank">suka pampapayat</a></div>' },
    groundingChunks: [ { web: { uri: R('who1'), title: 'who.int' } }, { web: { uri: R('blog1'), title: 'healthyhacks-blog.com' } }, { web: { uri: R('doh1'), title: 'doh.gov.ph' } }, { web: { uri: R('evil'), title: 'who.int.evil.com' } } ],
    groundingSupports: [
      { segment: { startIndex: s(a), endIndex: s(a) + a.length, text: a.trim() }, groundingChunkIndices: [0, 3] },
      { segment: { startIndex: s(b), endIndex: s(b) + b.length, text: b.trim() }, groundingChunkIndices: [1] },
      { segment: { startIndex: s(c), endIndex: s(c) + c.length, text: c }, groundingChunkIndices: [2] },
      { segment: { startIndex: s('Walang ebidensyang', s(j)), endIndex: text.length, text: 'json part' }, groundingChunkIndices: [0] } ] } }] };
}
http.createServer((req, res) => {
  let d = ''; req.on('data', x => d += x); req.on('end', () => {
    const okPath = /^\/v1beta\/models\/[^/]+:generateContent$/.test(req.url);
    const b = JSON.parse(d || '{}'); const p = b.contents?.[0]?.parts?.[0]?.text || '';
    const claim = (p.match(/"""([\s\S]*?)"""/) || [])[1] || '';
    console.log(JSON.stringify({ path: req.url, key: req.headers['x-goog-api-key'], tools: b.tools, siteHint: /site:doh\.gov\.ph/.test(p) }));
    if (!okPath || !req.headers['x-goog-api-key']) { res.writeHead(403); return res.end('{}'); }
    if (/quota/i.test(claim)) { res.writeHead(429, { 'content-type': 'application/json' }); return res.end('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}'); }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body(claim)));
  });
}).listen(9922, () => console.log('mock gemini on 9922'));
