// Browser history is the ordering authority. Entries carry local callbacks to
// the screen owners. The document token keeps a reload from reviving callbacks
// against a different app instance.
const entries = new Map();
let current;
let nextId = 0;
let documentId;
let pendingBack = false;
let processingPop = false;
let queued = [];

export function initNavigationHistory() {
  if (documentId || typeof window === 'undefined' || typeof history === 'undefined') return;
  documentId = Math.random().toString(36).slice(2);
  current = { id: 0 };
  entries.set(0, current);
  history.scrollRestoration = 'manual';
  writeEntry(current, 'replaceState');
  window.addEventListener('popstate', handlePop);
}

function writeEntry(entry, method) {
  history[method]({ openHybridNavigation: documentId, id: entry.id }, '', entry.url);
}

function insert(entry) {
  // A new push discards the forward branch in the browser and in this document.
  for (const id of entries.keys()) if (id > current.id) entries.delete(id);
  entry.parent = current;
  writeEntry(entry, 'pushState');
  entries.set(entry.id, entry);
  current = entry;
}

/** @param {{back: () => boolean|void, forward?: () => void, url?: string, label?: string, owner?: string}} options */
export function pushNavigation({ back, forward, url, label, owner }) {
  initNavigationHistory();
  if (!current) return null;
  const entry = { id: ++nextId, back, forward, url, label, owner, parent: null, closed: false };
  // Visible sheet dismissal is synchronous. History traversal is asynchronous.
  // A handoff to another screen or sheet attaches after the old marker is gone.
  if (pendingBack || processingPop) queued.push(entry);
  else insert(entry);
  return entry;
}

export function navigationOrigin(owner) {
  const top = queued.at(-1) || current;
  return top?.owner === owner && !top.closed ? top.label : null;
}

export function navigationIsTraversing() { return pendingBack || processingPop; }

export function goBack(owner) {
  if (pendingBack) return true;
  let entry = current;
  let steps = 1;
  while (owner && entry?.closed && entry.parent) {
    entry = entry.parent;
    steps++;
  }
  if (!entry?.parent || (owner && entry.owner !== owner)) return false;
  pendingBack = true;
  history.go(-steps);
  return true;
}

// External close handlers have already updated their DOM. Consume their
// marker without running Back again. Lower layers can close out of order.
export function retireNavigation(entry, traverse = true) {
  if (!entry || entry.closed) return;
  entry.closed = true;
  if (traverse && entry === current) goBack();
}

function handlePop(event) {
  const state = event.state;
  const target = state?.openHybridNavigation === documentId ? entries.get(state.id) : null;
  pendingBack = false;
  if (!target) return;
  processingPop = true;
  try {
    const goingBack = target.id < current.id;
    if (goingBack) {
      while (current !== target && current.parent) {
        const leaving = current;
        current = leaving.parent;
        if (!leaving.closed && leaving.back?.() === false) {
          insert(leaving);
          break;
        }
      }
      if (current.closed) {
        goBack();
        return;
      }
    } else if (target.id > current.id) {
      const entering = [];
      for (let entry = target; entry && entry !== current; entry = entry.parent) entering.unshift(entry);
      for (const entry of entering) {
        current = entry;
        if (!entry.closed) entry.forward?.();
      }
    }
  } finally {
    processingPop = false;
  }
  const next = queued;
  queued = [];
  for (const entry of next) if (!entry.closed) insert(entry);
}

// Resolve a replacement by identity within its original surface. An ambiguous
// match is as stale as a missing control.
const FOCUS_IDENTITY = [
  'data-context', 'data-target', 'data-entity', 'data-activity-id',
  'data-date', 'data-week', 'data-day', 'data-program-id', 'data-routine-id',
  'data-exname', 'data-setting-key', 'data-anchor', 'data-page', 'data-band-origin', 'data-action',
  'data-record-setup-key', 'data-record-cohort', 'data-record-convention-label', 'data-record-date',
];

/** @param {Element|null} root @param {Element|null} trigger @param {Window|HTMLElement} scroller */
export function captureReturn(root, trigger = document.activeElement, scroller = window) {
  if (!root) return () => {};
  const scroll = scroller instanceof HTMLElement ? scroller.scrollTop : window.scrollY;
  const source = root.contains(trigger) && trigger instanceof HTMLElement ? trigger : null;
  const id = source?.id;
  const attributes = source ? FOCUS_IDENTITY.filter((name) => source.hasAttribute(name))
    .map((name) => [name, source.getAttribute(name)]) : [];
  const fallbackIds = (source?.getAttribute('data-coaching-fallback') || '').split(/\s+/).filter(Boolean);
  const localSection = source?.closest('section[id]');
  const sectionId = localSection?.id;
  const details = [];
  for (let node = source?.closest('details[open]'); node && root.contains(node); node = node.parentElement?.closest('details[open]')) {
    if (node.id) details.push(node.id);
  }
  return () => {
    for (const key of details) {
      const disclosure = document.getElementById(key);
      if (disclosure instanceof HTMLDetailsElement && root.contains(disclosure)) disclosure.open = true;
    }
    const visible = (el) => el instanceof HTMLElement && root.contains(el)
      && el.getClientRects().length && !el.closest('[inert], [hidden]') && !el.matches(':disabled');
    const matches = attributes.length ? [...root.querySelectorAll(`[${attributes[0][0]}]`)]
      .filter((el) => visible(el) && attributes.every(([name, value]) => el.getAttribute(name) === value)) : [];
    const byId = id ? document.getElementById(id) : null;
    const sameIdentity = (el) => attributes.every(([name, value]) => el?.getAttribute(name) === value);
    const headings = (section) => [...(section?.querySelectorAll('h1, h2, [role="heading"]') || [])];
    const fallback = [
      ...fallbackIds.map((key) => document.getElementById(key)),
      ...headings(sectionId ? document.getElementById(sectionId) : null),
      ...headings(root),
    ].find(visible);
    const target = [
      sameIdentity(source) && source,
      sameIdentity(byId) && byId,
      matches.length === 1 && matches[0],
      fallback,
    ].find(visible) || root;
    if (target instanceof HTMLElement && target.getClientRects().length) {
      if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
    if (scroller instanceof HTMLElement) scroller.scrollTop = scroll;
    else window.scrollTo({ top: scroll, behavior: 'instant' });
  };
}
