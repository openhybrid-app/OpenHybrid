// @ts-check
// =============================================================================
// PROVIDER-INDEPENDENT WEBDAV BACKUP CLIENT
//
// Works with Nextcloud (self-hosted) and standard RFC 4918 WebDAV servers. The
// UI collects a complete WebDAV URL, username, dedicated app password and an
// optional remote folder — nothing server-specific is hardcoded.
//
// Security choices:
//   • HTTPS only by default (an explicit test-only option permits loopback HTTP).
//   • Credentials never enter URLs, application state, backups or error text.
//   • Redirects are refused rather than followed, so Basic auth can never be
//     forwarded to another origin. Update the server address if it redirects.
//   • Uploads go to a temporary ".part" name, are length-verified, then MOVE to
//     the final unique name with Overwrite:F. Retention only runs after the new
//     backup is verified and only deletes positively identified OpenHybrid
//     automatic backups.
//   • The browser implementation uses fetch (CORS and foreground limits apply);
//     the Android app uses the native networking bridge for background backups.
// =============================================================================
import {
  normalizeRetentionSettings, planRetention, parseRemoteBackupName, remoteBackupFilename,
  disambiguateBackupFilename,
} from './backup-retention.js';

export const WEBDAV_MAX_LISTING_BYTES = 2 * 1024 * 1024;
export const WEBDAV_MAX_ENTRIES = 5000;
export const WEBDAV_MAX_BACKUP_BYTES = 4 * 1024 * 1024 * 1024 + 128 * 1024;
export const WEBDAV_DEFAULT_TIMEOUT_MS = 30000;
export const WEBDAV_UPLOAD_TIMEOUT_MS = 180000;
export const WEBDAV_PROPFIND_BODY = '<?xml version="1.0" encoding="UTF-8"?>'
  + '<d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/>'
  + '<d:getlastmodified/><d:displayname/><d:quota-available-bytes/><d:quota-used-bytes/>'
  + '</d:prop></d:propfind>';

export class WebDavError extends Error {
  /** @param {string} code @param {string} message @param {{ status?: number, retryable?: boolean }} [details] */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'WebDavError';
    this.code = code;
    this.status = details.status ?? null;
    this.retryable = details.retryable === true;
  }
}

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const CONTROL = /[\u0000-\u001f\u007f]/;

function stripControl(value) {
  return String(value == null ? '' : value).replace(CONTROL, '');
}

/**
 * Validate and normalize a WebDAV connection form. Returns a safe config or
 * throws WebDavError('invalid-config'). Credentials are trimmed only where the
 * protocol requires it; passwords are never altered silently.
 * @param {any} input
 * @param {{ allowInsecureLocal?: boolean }} [options]
 */
export function validateWebDavConfig(input, options = {}) {
  if (!isRecord(input)) throw new WebDavError('invalid-config', 'Enter the WebDAV server address, username and app password.');
  const rawUrl = typeof input.url === 'string' ? input.url.trim() : '';
  if (!rawUrl) throw new WebDavError('invalid-config', 'Enter the WebDAV server address.');
  if (rawUrl.length > 2048 || CONTROL.test(rawUrl) || /\s/.test(rawUrl)) {
    throw new WebDavError('invalid-config', 'That WebDAV server address is not valid.');
  }
  if (rawUrl.includes('..')) throw new WebDavError('invalid-config', 'That WebDAV server address contains an invalid path.');
  let url;
  try { url = new URL(rawUrl); }
  catch { throw new WebDavError('invalid-config', 'Enter a complete WebDAV URL, such as https://cloud.example.com/remote.php/dav/files/you/.'); }
  const localHost = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]' || url.hostname === '::1';
  if (url.protocol !== 'https:' && !(options.allowInsecureLocal === true && localHost && url.protocol === 'http:')) {
    throw new WebDavError('insecure-url', 'Use an HTTPS WebDAV address. Unencrypted HTTP is not allowed.');
  }
  if (url.username || url.password) {
    throw new WebDavError('invalid-config', 'Enter the username and app password in their own fields, not inside the server address.');
  }
  if (url.search || url.hash) {
    throw new WebDavError('invalid-config', 'Remove any query string or fragment from the WebDAV server address.');
  }
  if (!url.hostname) throw new WebDavError('invalid-config', 'That WebDAV server address has no host name.');
  url.pathname = url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`;

  const rawFolder = input.folder == null ? '' : String(input.folder).trim();
  if (rawFolder.length > 512 || CONTROL.test(rawFolder) || rawFolder.includes('\\')) {
    throw new WebDavError('invalid-config', 'That remote backup folder name is not valid.');
  }
  const folderParts = rawFolder.split('/').map((part) => part.trim()).filter(Boolean);
  if (folderParts.some((part) => part === '.' || part === '..' || part.length > 120)) {
    throw new WebDavError('invalid-config', 'That remote backup folder name is not valid.');
  }
  const folder = folderParts.join('/');

  const username = typeof input.username === 'string' ? input.username.trim() : '';
  if (!username || username.length > 256 || CONTROL.test(username) || username.includes(':')) {
    throw new WebDavError('invalid-config', 'Enter the WebDAV username (without a colon).');
  }
  const password = typeof input.password === 'string' ? input.password : '';
  if (!password || password.length > 4096 || /[\u0000\r\n\u007f]/.test(password)) {
    throw new WebDavError('invalid-config', 'Enter the dedicated Nextcloud app password.');
  }
  return {
    url: url.href,
    host: url.host,
    username,
    password,
    folder,
    folderParts,
  };
}

/** Non-secret connection summary safe to persist/display. */
export function publicWebDavConfig(config) {
  return {
    url: config?.url || '',
    host: config?.host || '',
    username: config?.username || '',
    folder: config?.folder || '',
  };
}

function base64Utf8(text) {
  const bytes = new TextEncoder().encode(String(text));
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, /** @type {any} */ (bytes.subarray(i, i + chunk)));
  }
  return btoa(binary);
}

export function basicAuthHeader(username, password) {
  return `Basic ${base64Utf8(`${username}:${password}`)}`;
}

/** Build an endpoint URL inside the configured base URL + folder. */
export function webDavUrl(config, name = '') {
  const url = new URL(config.url);
  let path = url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`;
  for (const part of config.folderParts || []) path += `${encodeURIComponent(part)}/`;
  if (name) {
    const safeName = String(name);
    if (safeName.includes('/') || safeName.includes('\\') || safeName === '.' || safeName === '..' || safeName.includes('..')) {
      throw new WebDavError('invalid-name', 'That remote backup name is not valid.');
    }
    path += encodeURIComponent(safeName);
  }
  url.pathname = path;
  url.search = '';
  url.hash = '';
  return url;
}

function decodeXmlEntities(value) {
  return String(value || '').replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (match, entity) => {
    if (entity === 'amp') return '&';
    if (entity === 'lt') return '<';
    if (entity === 'gt') return '>';
    if (entity === 'quot') return '"';
    if (entity === 'apos') return "'";
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    if (entity.startsWith('#')) {
      const code = parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    return match;
  });
}

function tagContent(block, name) {
  if (!/^[A-Za-z0-9_-]+$/.test(name)) return '';
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- name is restricted to the XML-name allowlist above; callers pass fixed DAV property names.
  const re = new RegExp(`<(?:[A-Za-z0-9_-]+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:[A-Za-z0-9_-]+:)?${name}>`, 'i');
  const match = re.exec(block);
  return match ? decodeXmlEntities(match[1]).trim() : '';
}

function hasSelfClosingTag(block, name) {
  if (!/^[A-Za-z0-9_-]+$/.test(name)) return false;
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- name is restricted to the XML-name allowlist above; callers pass fixed DAV property names.
  const re = new RegExp(`<(?:[A-Za-z0-9_-]+:)?${name}\\b[^>]*/>`, 'i');
  return re.test(block);
}

function hrefName(href) {
  let path = String(href || '').trim();
  try {
    if (/^https?:\/\//i.test(path)) path = new URL(path).pathname;
  } catch { /* keep path */ }
  const trimmed = path.replace(/\/+$/, '');
  const segment = trimmed.split('/').pop() || '';
  try { return decodeURIComponent(segment); }
  catch { return segment; }
}

/**
 * Parse a WebDAV multistatus XML document without a DOM/DTD parser. Bounded
 * input and response count; only the small fixed property set is read.
 * @param {unknown} xml
 * @param {{ maxBytes?: number, maxEntries?: number }} [limits]
 */
export function parseMultiStatus(xml, limits = {}) {
  if (typeof xml !== 'string') throw new WebDavError('bad-response', 'The WebDAV server returned an unreadable listing.');
  const maxBytes = Number(limits.maxBytes) || WEBDAV_MAX_LISTING_BYTES;
  if (xml.length > maxBytes) throw new WebDavError('response-too-large', 'The WebDAV folder listing is too large to read safely.');
  const maxEntries = Number(limits.maxEntries) || WEBDAV_MAX_ENTRIES;
  const responses = [];
  const responseRe = /<(?:[A-Za-z0-9_-]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?response>/gi;
  let match;
  while ((match = responseRe.exec(xml))) {
    if (responses.length >= maxEntries) {
      throw new WebDavError('too-many-entries', 'The WebDAV folder contains more entries than openHybrid can list safely.');
    }
    const block = match[1];
    const href = tagContent(block, 'href');
    if (!href) continue;
    const displayname = tagContent(block, 'displayname');
    const sizeText = tagContent(block, 'getcontentlength');
    const size = /^\d+$/.test(sizeText) ? Number(sizeText) : null;
    const lastModified = tagContent(block, 'getlastmodified') || null;
    const resTypeMatch = /<(?:[A-Za-z0-9_-]+:)?resourcetype\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?resourcetype>/i.exec(block);
    const resTypeContent = resTypeMatch ? resTypeMatch[1] : '';
    const isCollection = hasSelfClosingTag(resTypeContent, 'collection')
      || /<(?:[A-Za-z0-9_-]+:)?collection\b[^>]*>/i.test(resTypeContent);
    const quotaAvailableText = tagContent(block, 'quota-available-bytes');
    const quotaUsedText = tagContent(block, 'quota-used-bytes');
    responses.push({
      href,
      name: displayname || hrefName(href),
      hrefName: hrefName(href),
      isCollection,
      size: size != null && Number.isSafeInteger(size) ? size : null,
      lastModified,
      quotaAvailableBytes: /^\d+$/.test(quotaAvailableText) ? Number(quotaAvailableText) : null,
      quotaUsedBytes: /^\d+$/.test(quotaUsedText) ? Number(quotaUsedText) : null,
    });
  }
  return responses;
}

function statusError(status, context = 'request') {
  if (status === 401 || status === 403) {
    return new WebDavError('auth-failed', 'Nextcloud rejected the username or app password. Check the dedicated app password, or create a new one.', { status, retryable: false });
  }
  if (status === 404) return new WebDavError('not-found', 'The WebDAV folder or backup was not found.', { status, retryable: false });
  if (status === 405) return new WebDavError('not-allowed', 'The WebDAV server does not support this operation.', { status, retryable: false });
  if (status === 409) return new WebDavError('conflict', 'A parent WebDAV folder does not exist.', { status, retryable: false });
  if (status === 412) return new WebDavError('conflict', 'That WebDAV resource already exists or changed on the server.', { status, retryable: false });
  if (status === 423) return new WebDavError('locked', 'The WebDAV resource is locked by another client.', { status, retryable: true });
  if (status === 429) return new WebDavError('rate-limited', 'The WebDAV server asked clients to wait. openHybrid will retry later.', { status, retryable: true });
  if (status === 507) return new WebDavError('storage-full', 'The Nextcloud server is out of storage space. Free space or choose another backup folder.', { status, retryable: false });
  if (status >= 500) return new WebDavError('server-error', `The WebDAV server reported an error (${status}). It will be retried later.`, { status, retryable: true });
  return new WebDavError('request-failed', `The WebDAV ${context} failed (${status}).`, { status, retryable: status >= 500 });
}

function boundedBody(response, maxBytes) {
  const body = /** @type {any} */ (response).body;
  if (body && typeof body.getReader === 'function') {
    return (async () => {
      const reader = body.getReader();
      const chunks = [];
      let total = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
          total += bytes.length;
          if (total > maxBytes) {
            try { await reader.cancel(); } catch { /* ignore */ }
            throw new WebDavError('response-too-large', 'The WebDAV server response was too large to read safely.');
          }
          chunks.push(bytes);
        }
      } finally {
        try { reader.releaseLock(); } catch { /* ignore */ }
      }
      const out = new Uint8Array(total);
      let at = 0;
      for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
      return out;
    })();
  }
  return Promise.resolve().then(async () => {
    const text = await response.text();
    if (text.length > maxBytes) throw new WebDavError('response-too-large', 'The WebDAV server response was too large to read safely.');
    return new TextEncoder().encode(text);
  });
}

function headerLength(response, name) {
  const value = response?.headers?.get?.(name);
  if (value == null) return null;
  const n = Number(String(value).trim());
  return Number.isFinite(n) && n >= 0 && Number.isInteger(n) ? n : null;
}

function bodySize(body) {
  if (body == null) return null;
  if (typeof body === 'string') return new TextEncoder().encode(body).length;
  if (body instanceof Uint8Array) return body.byteLength;
  if (body instanceof ArrayBuffer) return body.byteLength;
  if (typeof body.size === 'number' && Number.isFinite(body.size)) return body.size;
  if (typeof body.byteLength === 'number' && Number.isFinite(body.byteLength)) return body.byteLength;
  return null;
}

/**
 * Create a browser/fetch WebDAV client. Config is held only in this closure;
 * it is never logged or persisted by this module.
 * @param {any} rawConfig
 * @param {{
 *   fetchImpl?: typeof fetch,
 *   allowInsecureLocal?: boolean,
 *   timeoutMs?: number,
 *   uploadTimeoutMs?: number,
 *   signal?: AbortSignal,
 *   maxResponseBytes?: number,
 *   maxBackupBytes?: number,
 * }} [options]
 */
export function createWebDavClient(rawConfig, options = {}) {
  const config = validateWebDavConfig(rawConfig, { allowInsecureLocal: options.allowInsecureLocal === true });
  const fetchImpl = options.fetchImpl || /** @type {any} */ (globalThis).fetch;
  if (typeof fetchImpl !== 'function') {
    throw new WebDavError('unavailable', 'WebDAV networking is unavailable on this device.');
  }
  const timeoutMs = Math.max(1000, Number(options.timeoutMs) || WEBDAV_DEFAULT_TIMEOUT_MS);
  const uploadTimeoutMs = Math.max(1000, Number(options.uploadTimeoutMs) || WEBDAV_UPLOAD_TIMEOUT_MS);
  const maxResponseBytes = Math.max(1024, Number(options.maxResponseBytes) || WEBDAV_MAX_LISTING_BYTES);
  const maxBackupBytes = Math.max(1024, Number(options.maxBackupBytes) || WEBDAV_MAX_BACKUP_BYTES);
  const auth = basicAuthHeader(config.username, config.password);
  const baseFolderUrl = webDavUrl(config);

  /** @param {string} method @param {URL} url @param {{ headers?: Record<string,string>, body?: any, timeoutMs?: number, signal?: AbortSignal, stage?: string }} [req] */
  async function request(method, url, req = {}) {
    if (url.origin !== new URL(config.url).origin) {
      throw new WebDavError('unsafe-origin', 'Refusing to send WebDAV credentials to a different server.');
    }
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, req.timeoutMs || timeoutMs);
    const external = req.signal || options.signal;
    const onAbort = () => controller.abort();
    if (external) {
      if (external.aborted) { clearTimeout(timer); throw Object.assign(new Error('The WebDAV operation was cancelled.'), { name: 'AbortError', code: 'cancelled' }); }
      external.addEventListener('abort', onAbort, { once: true });
    }
    try {
      const headers = {
        Authorization: auth,
        ...(req.headers || {}),
      };
      let response;
      try {
        response = await fetchImpl(url.href, {
          method,
          headers,
          body: req.body,
          redirect: 'manual',
          credentials: 'omit',
          cache: 'no-store',
          signal: controller.signal,
        });
      } catch (error) {
        if (timedOut) {
          throw new WebDavError('timeout', 'The WebDAV server timed out. Check that your VPN or Tailscale connection is active and the server is reachable.', { retryable: true });
        }
        if (external?.aborted || /** @type {any} */ (error)?.name === 'AbortError') {
          throw Object.assign(new Error('The WebDAV operation was cancelled.'), { name: 'AbortError', code: 'cancelled' });
        }
        throw new WebDavError('unreachable', 'The WebDAV server could not be reached. Check that your VPN or Tailscale connection is active, then try again.', { retryable: true });
      }
      const status = Number(response.status);
      if ([301, 302, 303, 307, 308].includes(status)) {
        throw new WebDavError('redirected', 'The WebDAV server redirected the request. Update the server address to its final HTTPS URL; redirects are not followed to protect your app password.', { status, retryable: false });
      }
      return response;
    } finally {
      clearTimeout(timer);
      if (external) external.removeEventListener('abort', onAbort);
    }
  }

  async function propfind(url, depth, signal) {
    const response = await request('PROPFIND', url, {
      headers: { Depth: String(depth), 'Content-Type': 'application/xml; charset=utf-8' },
      body: WEBDAV_PROPFIND_BODY,
      signal,
      stage: 'listing',
    });
    if (response.status !== 207 && response.status !== 200) throw statusError(response.status, 'listing');
    const bytes = await boundedBody(response, maxResponseBytes);
    return parseMultiStatus(new TextDecoder().decode(bytes), { maxEntries: WEBDAV_MAX_ENTRIES });
  }

  async function ensureFolder(signal) {
    let current = new URL(config.url);
    let path = current.pathname.endsWith('/') ? current.pathname : `${current.pathname}/`;
    for (const part of config.folderParts) {
      path += `${encodeURIComponent(part)}/`;
      current.pathname = path;
      const response = await request('MKCOL', new URL(current.href), { signal, stage: 'folder creation' });
      if (response.status === 201 || response.status === 405 || response.status === 200 || response.status === 204) {
        // 201 created; 405 already exists on Nextcloud/SabreDAV.
        continue;
      }
      throw statusError(response.status, 'folder creation');
    }
  }

  async function testConnection(signal) {
    const baseResponse = await request('PROPFIND', new URL(config.url), {
      headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
      body: WEBDAV_PROPFIND_BODY,
      signal,
      stage: 'connection test',
    });
    if (baseResponse.status !== 207 && baseResponse.status !== 200) throw statusError(baseResponse.status, 'connection test');
    const baseBytes = await boundedBody(baseResponse, maxResponseBytes);
    const baseEntries = parseMultiStatus(new TextDecoder().decode(baseBytes), { maxEntries: 20 });
    let folderExists = false;
    const folderResponse = await request('PROPFIND', baseFolderUrl, {
      headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
      body: WEBDAV_PROPFIND_BODY,
      signal,
      stage: 'folder check',
    });
    if (folderResponse.status === 207 || folderResponse.status === 200) {
      folderExists = true;
      await boundedBody(folderResponse, maxResponseBytes).catch(() => new Uint8Array(0));
    } else if (folderResponse.status === 404) {
      folderExists = false;
    } else {
      throw statusError(folderResponse.status, 'folder check');
    }
    /** @type {any} */
    const rootEntry = baseEntries[0] || {};
    return {
      ok: true,
      status: baseResponse.status,
      folderExists,
      folder: config.folder,
      host: config.host,
      url: config.url,
      username: config.username,
      quotaAvailableBytes: rootEntry.quotaAvailableBytes ?? null,
      quotaUsedBytes: rootEntry.quotaUsedBytes ?? null,
    };
  }

  async function listBackups(signal) {
    let entries;
    try {
      entries = await propfind(baseFolderUrl, 1, signal);
    } catch (error) {
      if (error instanceof WebDavError && error.code === 'not-found') return [];
      throw error;
    }
    const backups = [];
    const seen = new Set();
    for (const entry of entries) {
      if (entry.isCollection) continue;
      const parsed = parseRemoteBackupName(entry.name);
      if (!parsed || seen.has(parsed.name)) continue;
      seen.add(parsed.name);
      backups.push({
        name: parsed.name,
        kind: parsed.kind,
        managed: parsed.managed,
        protected: parsed.protected,
        size: entry.size,
        lastModified: entry.lastModified,
        timestamp: parsed.timestamp,
        at: parsed.at.toISOString(),
      });
    }
    backups.sort((a, b) => b.timestamp - a.timestamp || b.name.localeCompare(a.name));
    return backups;
  }

  async function verifyRemoteSize(url, expectedSize, signal) {
    if (expectedSize == null) return true;
    const head = await request('HEAD', url, { signal, stage: 'upload verification' });
    if (head.status === 200 || head.status === 204) {
      const length = headerLength(head, 'content-length');
      if (length != null) return length === expectedSize;
      return true;
    }
    if (head.status === 405 || head.status === 501) {
      const entries = await propfind(url, 0, signal);
      if (!entries.length || entries[0].size == null) return true;
      return entries[0].size === expectedSize;
    }
    throw statusError(head.status, 'upload verification');
  }

  async function putTo(url, body, size, signal) {
    const headers = { 'Content-Type': 'application/vnd.openhybrid.backup' };
    if (size != null) headers['Content-Length'] = String(size);
    const response = await request('PUT', url, {
      headers,
      body,
      timeoutMs: uploadTimeoutMs,
      signal,
      stage: 'upload',
    });
    if (![200, 201, 204].includes(response.status)) throw statusError(response.status, 'upload');
    return response;
  }

  /**
   * Upload a backup atomically: PUT to `.part`, verify its length, MOVE to a
   * unique final name with Overwrite:F, verify the final object, then apply
   * retention. Never overwrites an existing backup.
   * @param {{ name?: string, body: any, kind?: 'auto'|'manual'|'protected', now?: Date, retention?: { daily?: number, weekly?: number, monthly?: number }|false, signal?: AbortSignal }} requestOptions
   */
  async function uploadBackup(requestOptions = /** @type {any} */ ({})) {
    const body = requestOptions.body;
    const size = bodySize(body);
    if (size == null || size <= 0) throw new WebDavError('invalid-upload', 'There is no backup file to upload.');
    if (size > maxBackupBytes) throw new WebDavError('file-too-large', 'That backup is larger than the supported WebDAV upload limit.');
    const signal = requestOptions.signal;
    await ensureFolder(signal);
    let name = requestOptions.name || remoteBackupFilename({ kind: requestOptions.kind || 'auto', now: requestOptions.now });
    let parsed = parseRemoteBackupName(name);
    if (!parsed) throw new WebDavError('invalid-name', 'That remote backup name is not a valid OpenHybrid backup name.');
    if (!requestOptions.name) {
      const existing = await listBackups(signal);
      const unique = disambiguateBackupFilename(name, existing.map((entry) => entry.name));
      if (!unique) throw new WebDavError('name-conflict', 'Could not choose a unique remote backup name.');
      name = unique;
      parsed = parseRemoteBackupName(name);
      if (!parsed) throw new WebDavError('invalid-name', 'That remote backup name is not valid.');
    }
    const finalUrl = webDavUrl(config, name);
    const tempName = `${name}.part`;
    const tempUrl = webDavUrl(config, tempName);
    let moved = false;
    try {
      // A previous interrupted attempt may have left this temporary object.
      await request('DELETE', tempUrl, { timeoutMs: 15000, signal, stage: 'temporary cleanup' }).catch(() => null);
      await putTo(tempUrl, body, size, signal);
      const tempVerified = await verifyRemoteSize(tempUrl, size, signal);
      if (!tempVerified) throw new WebDavError('verification-failed', 'The uploaded backup did not match the expected size on the server. Nothing was replaced.', { retryable: true });
      const moveResponse = await request('MOVE', tempUrl, {
        headers: {
          Destination: finalUrl.href,
          Overwrite: 'F',
        },
        timeoutMs: uploadTimeoutMs,
        signal,
        stage: 'upload commit',
      });
      if (![200, 201, 204].includes(moveResponse.status)) {
        throw statusError(moveResponse.status, 'upload commit');
      }
      moved = true;
      const finalVerified = await verifyRemoteSize(finalUrl, size, signal);
      if (!finalVerified) {
        throw new WebDavError('verification-failed', 'The uploaded backup is on the server but its size did not match. It was not treated as a successful backup.', { retryable: true });
      }
    } catch (error) {
      if (!moved) {
        await request('DELETE', tempUrl, { timeoutMs: 10000, stage: 'temporary cleanup' }).catch(() => null);
      }
      throw error;
    }

    let retentionPlan = null;
    const deleted = [];
    let pruneWarning = false;
    if (requestOptions.retention !== false) {
      try {
        const existing = await listBackups(signal);
        const names = existing.map((entry) => entry.name);
        if (!names.includes(name)) names.push(name);
        retentionPlan = planRetention(names, normalizeRetentionSettings(requestOptions.retention));
        for (const candidate of retentionPlan.delete) {
          if (candidate === name) continue;
          const parsedCandidate = parseRemoteBackupName(candidate);
          if (!parsedCandidate || !parsedCandidate.managed) continue;
          try {
            const delResponse = await request('DELETE', webDavUrl(config, candidate), { signal, timeoutMs: 20000, stage: 'retention cleanup' });
            if (delResponse.status === 204 || delResponse.status === 200) deleted.push(candidate);
            else pruneWarning = true;
          } catch {
            pruneWarning = true;
          }
        }
      } catch {
        pruneWarning = true;
      }
    }
    return {
      ok: true,
      name,
      size,
      kind: parsed.kind,
      deleted,
      pruneWarning,
      retention: retentionPlan,
    };
  }

  async function downloadBackup(name, downloadOptions = {}) {
    const parsed = parseRemoteBackupName(name);
    if (!parsed) throw new WebDavError('invalid-name', 'That remote file is not an OpenHybrid backup.');
    const url = webDavUrl(config, parsed.name);
    const response = await request('GET', url, {
      timeoutMs: uploadTimeoutMs,
      signal: downloadOptions.signal,
      stage: 'download',
    });
    if (response.status !== 200) throw statusError(response.status, 'download');
    const length = headerLength(response, 'content-length');
    const maxBytes = Math.max(1024, Number(downloadOptions.maxBytes) || maxBackupBytes);
    if (length != null && length > maxBytes) throw new WebDavError('file-too-large', 'That remote backup is larger than the supported limit.');
    let source;
    if (downloadOptions.asBytes === true) {
      const bytes = await boundedBody(response, maxBytes);
      source = bytes;
    } else if (typeof response.blob === 'function') {
      source = await response.blob();
      if (source.size > maxBytes) throw new WebDavError('file-too-large', 'That remote backup is larger than the supported limit.');
    } else {
      source = await boundedBody(response, maxBytes);
    }
    const actualSize = typeof source?.size === 'number' ? source.size : bodySize(source);
    if (length != null && actualSize != null && actualSize !== length) {
      throw new WebDavError('truncated', 'The remote backup download was incomplete.', { retryable: true });
    }
    return { name: parsed.name, source, size: actualSize, kind: parsed.kind };
  }

  async function deleteBackup(name, deleteOptions = {}) {
    const parsed = parseRemoteBackupName(name);
    if (!parsed) throw new WebDavError('invalid-name', 'Only positively identified OpenHybrid backups can be deleted.');
    const url = webDavUrl(config, parsed.name);
    const response = await request('DELETE', url, { signal: deleteOptions.signal, stage: 'delete' });
    if (![200, 202, 204].includes(response.status)) throw statusError(response.status, 'delete');
    return { ok: true, name: parsed.name, status: response.status };
  }

  return {
    config: publicWebDavConfig(config),
    testConnection,
    listBackups,
    uploadBackup,
    downloadBackup,
    deleteBackup,
    ensureFolder,
  };
}

/** Convenience: test a config without creating a persistent client. */
export async function testWebDavConnection(rawConfig, options = {}) {
  const client = createWebDavClient(rawConfig, options);
  return client.testConnection(options.signal);
}

/** Human-readable status copy for structured WebDAV failures. */
export function describeWebDavError(error) {
  if (!error) return 'The WebDAV request failed.';
  if (error instanceof WebDavError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'The WebDAV request failed.';
}
