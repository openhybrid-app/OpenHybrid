// Local-only static server for the isolated M2 harness preview and Chromium evidence.
// No external network binding (127.0.0.1 only), no dependencies, no app state.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

export async function startM2PreviewServer(rootDir = resolve(fileURLToPath(new URL('../../../..', import.meta.url))), port = 0) {
  const root = resolve(rootDir);
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const relative = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
      const file = resolve(join(root, relative));
      if (!(file === root || file.startsWith(root + sep))) {
        res.writeHead(403); res.end('Forbidden'); return;
      }
      const info = await stat(file);
      if (!info.isFile()) { res.writeHead(404); res.end('Not found'); return; }
      const body = await readFile(file);
      res.writeHead(200, {
        'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(body);
    } catch {
      res.writeHead(404); res.end('Not found');
    }
  });
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolveListen);
  });
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}/`;
  return {
    server,
    root,
    port: address.port,
    baseUrl,
    harnessUrl: `${baseUrl}docs/design/advanced-programming-0.41/m2/harness/index.html`,
    close: () => new Promise((resolveClose) => server.close(resolveClose)),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const server = await startM2PreviewServer(resolve(fileURLToPath(new URL('../../../..', import.meta.url))), Number(process.env.PORT || 0));
  console.log(`M2 isolated harness: ${server.harnessUrl}`);
  console.log('Press Ctrl+C to stop. Synthetic preview only; no production state access.');
}
