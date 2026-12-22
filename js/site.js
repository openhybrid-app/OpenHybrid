// @ts-check
// ==========================================
// SITE ORIGIN (js/site.js)
// ==========================================
// ONE declaration of where the hosted app lives.
//
// The app itself is origin-agnostic on purpose: every asset URL in index.html is
// relative (./…), the service worker registers ./sw.js and resolves its precache
// list against self.location, and routing is hash-based. That is what let the
// same files serve from a GitHub Pages sub-path, the Android asset origin and a
// custom domain without a rebuild.
//
// This build/test metadata owns the crawler/social facts in index.html
// (<link rel="canonical">, og:url, og:image), which must be absolute. The old
// Pages deployment is retired; the legacy host list is only a guard against
// accidentally reintroducing that address into the shipped app.
//
// index.html carries the absolute tags as literal text because crawlers do not
// run JavaScript; `tests/site_origin.test.js` fails if those literals and this
// constant ever disagree, so there is still exactly one owner.
// ==========================================

/** Canonical origin, no trailing slash. Changing the address starts here. */
export const SITE_ORIGIN = 'https://openhybrid.app';

export const SITE_NAME = 'openHybrid';

/**
 * The one-line description used by <meta name="description"> and the social
 * cards. Deliberately describes the product, not a promise: no sync, no
 * account, training data stays on the device.
 */
export const SITE_DESCRIPTION =
  'Offline-first hybrid strength and running tracker. Log lifts and runs, track recovery and keep your training data on your own device.';

/** Social card, rendered from assets/brand/icon.svg by `npm run icons:gen`. */
export const SITE_IMAGE_PATH = '/assets/brand/og-image.png';
export const SITE_IMAGE_WIDTH = 1200;
export const SITE_IMAGE_HEIGHT = 630;

/**
 * Hostnames that served a PREVIOUS address of this app. A browser keeps
 * localStorage, IndexedDB and the installed-PWA entry per origin, so training
 * logged here does not follow the domain and must be exported before the old
 * address stops answering.
 *
 * A hostname, not a URL: the GitHub Pages path (/openHybrid/) is irrelevant to
 * storage, and comparing the path would break if the repository were renamed.
 * @type {ReadonlyArray<string>}
 */
export const LEGACY_ORIGIN_HOSTS = Object.freeze(['openhybrid-app.github.io']);
