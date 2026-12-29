// Zero-dependency local preview server for the isolated 0.42 dashboard prototype.
// Serves the repository root so the preview can load Studio 3 tokens and pure
// production model modules without copying runtime code.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = Number(process.env.PORT || 8080);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/favicon.ico') {
      res.writeHead(302, { location: '/favicon.svg' });
      res.end();
      return;
    }
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (!rel) rel = 'prototype/athlete-dashboard-0.42-a2/index.html';
    if (rel === 'prototype/athlete-dashboard-0.42-a2' || rel === 'prototype/athlete-dashboard-0.42-a2/') {
      rel = 'prototype/athlete-dashboard-0.42-a2/index.html';
    }
    const file = path.resolve(ROOT, rel);
    if (file !== ROOT && !file.startsWith(`${ROOT}${path.sep}`)) throw new Error('unsafe path');
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`OpenHybrid 0.42 Phase A.2 dashboard preview: http://127.0.0.1:${PORT}/prototype/athlete-dashboard-0.42-a2/`);
  console.log('Press Ctrl+C to stop.');
});
