// TEST ONLY: a stand-in for the Anthropic Messages API that returns responses in the documented
// web-search format, so the server can be tested without a key. Its answers are fixtures, not
// real assessments. Never point a deployed site at this.
import http from 'node:http';
const seen = [];
const cite = (url, title, cited_text) => ({ type: 'web_search_result_location', url, title, encrypted_index: 'x', cited_text });
function reply(claim, msgs) {
  if (/error/i.test(claim)) return [500, { type: 'error', error: { type: 'api_error' } }];
  const search = { type: 'server_tool_use', id: 'srv1', name: 'web_search', input: { query: claim.slice(0, 60) } };
  const results = { type: 'web_search_tool_result', tool_use_id: 'srv1', content: [
    { type: 'web_search_result', url: 'https://www.who.int/news-room/fact-sheets/detail/obesity-and-overweight', title: 'Obesity and overweight (WHO)', encrypted_content: 'e', page_age: '2025' },
    { type: 'web_search_result', url: 'https://doh.gov.ph/health-advisory/healthy-weight', title: 'Healthy weight (DOH)', encrypted_content: 'e' } ] };
  if (/pause/i.test(claim) && msgs.length === 1)
    return [200, { content: [search, results], stop_reason: 'pause_turn' }];
  if (/kangkong/i.test(claim))   // model asserts a verdict but cites nothing -> server must downgrade
    return [200, { content: [search, results, { type: 'text', text: 'Supported.\n```json\n{"verdict":"supported","confidence":"high","explanation":"Totoo raw ito.","what_to_do":"Kumain ng kangkong.","needs_professional":false,"urgent":false}\n```' }], stop_reason: 'end_turn' }];
  const content = [
    { type: 'text', text: 'Ayon sa mga nahanap: ' },
    search, results,
    { type: 'text', text: 'Walang ebidensya na ang isang inumin ay nakapagpapapayat nang mag-isa', citations: [
      cite('https://www.who.int/news-room/fact-sheets/detail/obesity-and-overweight', 'Obesity and overweight (WHO)', 'Healthy diet and regular physical activity are key to preventing overweight.'),
      cite('https://some-blog.example.com/suka', 'Random blog', 'Suka burns fat fast!') ] },
    { type: 'text', text: '; mahalaga ang balanseng pagkain at ehersisyo.', citations: [
      cite('https://doh.gov.ph/health-advisory/healthy-weight', 'Healthy weight (DOH)', 'Eat a balanced diet and be physically active every day.') ] },
    { type: 'text', text: '\n```json\n{"verdict":"partial","confidence":"medium","explanation":"Walang ebidensyang nakapagpapapayat ang suka nang mag-isa. Ang balanseng pagkain at ehersisyo ang inirerekomenda ng WHO at DOH.","what_to_do":"Huwag umasa sa suka; kumonsulta sa health worker tungkol sa ligtas na pagbabawas ng timbang.","needs_professional":true,"urgent":false}\n```' } ];
  return [200, { content, stop_reason: 'end_turn', usage: { server_tool_use: { web_search_requests: 1 } } }];
}
http.createServer((req, res) => {
  let d = ''; req.on('data', c => d += c); req.on('end', () => {
    const b = JSON.parse(d || '{}');
    seen.push({ key: req.headers['x-api-key'], version: req.headers['anthropic-version'], tool: b.tools && b.tools[0], model: b.model, nmsg: b.messages.length });
    if (req.url === '/__seen') { res.end(JSON.stringify(seen)); return; }
    const claim = (b.messages[0].content.match(/"""([\s\S]*?)"""/) || [])[1] || '';
    const [code, body] = reply(claim, b.messages);
    res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body));
  });
}).listen(9911, () => console.log('mock anthropic on 9911'));
