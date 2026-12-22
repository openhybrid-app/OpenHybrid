// Disposable local HTTP WebDAV server for integration tests only. It is not a
// production Nextcloud implementation; it supports the subset of RFC 4918
// methods openHybrid uses and never leaves the loopback interface.
import http from 'node:http';

export function createLocalWebDav({ user = 'alice', password = 'app-password', redirectTo = null } = {}) {
  /** @type {Map<string, { body: Buffer, mtime: Date }>} */
  const files = new Map();
  /** @type {Set<string>} */
  const collections = new Set(['/dav/files/alice/']);
  const auth = `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
  const state = { forceStatus: null, deleteFail: new Set(), files, collections, requests: [], authHeaders: [] };

  const server = http.createServer(async (req, res) => {
    state.requests.push({ method: req.method, url: req.url, depth: req.headers.depth || null });
    state.authHeaders.push(req.headers.authorization || '');
    if (req.headers.authorization !== auth) {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Nextcloud"' });
      res.end('Unauthorized');
      return;
    }
    if (redirectTo) {
      res.writeHead(302, { Location: `${redirectTo}${req.url}` });
      res.end();
      return;
    }
    if (state.forceStatus) {
      res.writeHead(state.forceStatus, { 'Content-Type': 'text/plain' });
      res.end('forced');
      return;
    }
    const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const method = req.method;
    if (method === 'PROPFIND') {
      const target = path.endsWith('/') ? path.slice(0, -1) : path;
      const depth = String(req.headers.depth || '1');
      const isDir = collections.has(path.endsWith('/') ? path : `${path}/`);
      const exists = isDir || files.has(target);
      if (!exists) { res.writeHead(404); res.end(); return; }
      const entries = [];
      const addEntry = (entryPath, body, mtime) => {
        const name = entryPath.replace(/\/+$/, '').split('/').pop() || '';
        const dir = collections.has(entryPath.endsWith('/') ? entryPath : `${entryPath}/`);
        entries.push(`<d:response><d:href>${encodeURI(entryPath)}</d:href><d:propstat><d:prop>` +
          (dir ? '<d:resourcetype><d:collection/></d:resourcetype>' : '<d:resourcetype/>') +
          (!dir ? `<d:getcontentlength>${body.length}</d:getcontentlength>` : '') +
          `<d:displayname>${name.replace(/&/g, '&amp;')}</d:displayname>` +
          `<d:getlastmodified>${mtime.toUTCString()}</d:getlastmodified>` +
          '</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>');
      };
      if (isDir) addEntry(path, Buffer.alloc(0), new Date());
      if (isDir && depth === '1') {
        const prefix = path.endsWith('/') ? path : `${path}/`;
        for (const key of files.keys()) {
          if (key.startsWith(prefix) && !key.slice(prefix.length).includes('/')) {
            addEntry(key, files.get(key).body, files.get(key).mtime);
          }
        }
      } else if (!isDir) {
        addEntry(path, files.get(path).body, files.get(path).mtime);
      }
      const xml = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${entries.join('')}</d:multistatus>`;
      res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
      res.end(xml);
      return;
    }
    if (method === 'MKCOL') {
      const key = path.endsWith('/') ? path : `${path}/`;
      if (collections.has(key)) { res.writeHead(405); res.end(); return; }
      collections.add(key);
      res.writeHead(201); res.end(); return;
    }
    if (method === 'PUT') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const expected = req.headers['content-length'] != null ? Number(req.headers['content-length']) : null;
      if (expected != null && expected !== body.length) { res.writeHead(400); res.end('length'); return; }
      files.set(path, { body, mtime: new Date() });
      res.writeHead(201); res.end(); return;
    }
    if (method === 'HEAD') {
      if (collections.has(path.endsWith('/') ? path : `${path}/`)) { res.writeHead(200, { 'Content-Length': '0' }); res.end(); return; }
      const file = files.get(path);
      if (!file) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Length': String(file.body.length) });
      res.end(); return;
    }
    if (method === 'MOVE') {
      const destination = req.headers.destination;
      if (!destination) { res.writeHead(400); res.end(); return; }
      const destPath = decodeURIComponent(new URL(destination).pathname);
      if (req.headers.overwrite === 'F' && files.has(destPath)) { res.writeHead(412); res.end(); return; }
      const file = files.get(path);
      if (!file) { res.writeHead(404); res.end(); return; }
      files.set(destPath, file);
      files.delete(path);
      res.writeHead(201); res.end(); return;
    }
    if (method === 'GET') {
      const file = files.get(path);
      if (!file) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Length': String(file.body.length), 'Content-Type': 'application/vnd.openhybrid.backup' });
      res.end(file.body); return;
    }
    if (method === 'DELETE') {
      if (state.deleteFail.has(path)) { res.writeHead(500); res.end(); return; }
      if (!files.has(path)) { res.writeHead(404); res.end(); return; }
      files.delete(path);
      res.writeHead(204); res.end(); return;
    }
    res.writeHead(405); res.end();
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      const base = `http://127.0.0.1:${port}/dav/files/alice/`;
      resolve({
        base, state, server,
        close: () => new Promise((done) => server.close(() => done())),
        config: { url: base, username: user, password, folder: 'openHybrid' },
      });
    });
  });
}
