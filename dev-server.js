// Local development server — no dependencies. Serves public/ and the /api functions.
//   ANTHROPIC_API_KEY=sk-... node dev-server.js     then open http://localhost:3000
// Without a key the site still runs, in offline-database mode.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import verify from './api/verify.js';
import health from './api/health.js';

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const PORT = Number(process.env.PORT || 3000);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

// Minimal adapter so the Vercel-style handlers run under node:http.
function wrap(res) {
  res.status = code => { res.statusCode = code; return res; };
  res.json = obj => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(obj)); return res; };
  return res;
}
async function readBody(req) {
  let data = '';
  for await (const chunk of req) { data += chunk; if (data.length > 20000) break; }
  try { return JSON.parse(data || '{}'); } catch { return {}; }
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname === '/api/health') return health(req, wrap(res));
  if (url.pathname === '/api/verify') { req.body = req.method === 'POST' ? await readBody(req) : {}; return verify(req, wrap(res)); }
  const path = normalize(join(root, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!path.startsWith(root)) { res.statusCode = 403; return res.end(); }
  try {
    const buf = await readFile(path);
    res.setHeader('Content-Type', TYPES[extname(path)] || 'application/octet-stream');
    res.end(buf);
  } catch { res.statusCode = 404; res.end('Not found'); }
}).listen(PORT, () => {
  console.log(`KALINGA running at http://localhost:${PORT}  (online verification: ${process.env.ANTHROPIC_API_KEY ? 'ON' : 'OFF, no API key'})`);
});
