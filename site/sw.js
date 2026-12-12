// MovieMarkey's service worker: lets the installed app open with no internet.
// build.mjs swaps in a new VERSION every time the page changes, so the browser sees a new
// worker and throws the old saved copies away. The page is always fetched fresh first;
// the saved copy is only used when the internet is gone.
//
// If you do this: serve the saved page first ("cache first") instead of the network
// Then this happens: people keep getting an old MovieMarkey, even after a new one is published.
//
// If you do this: cache requests to Supabase (sign-in, your movies)
// Then this happens: you'd see stale or someone else's data. Only the page, its icons,
// fonts and TMDB posters are kept here. Your movies are kept by store/offline.js.
const VERSION = "__VERSION__";
const PAGE = `mm-page-${VERSION}`;     // the page and its icons: replaced with each version
const POSTERS = "mm-posters";          // posters you've seen: kept across versions
const FONTS = "mm-fonts";
const MAX_POSTERS = 200;               // oldest go first, so it can't fill the phone
const START = ["./", "manifest.webmanifest", "favicon.svg", "icon-192.png", "icon-512.png"];
const SKIP = /\/(catalog\.json|roku\/)/; // big files only the Roku app uses

self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(PAGE).then((c) => c.addAll(START)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith("mm-page-") && n !== PAGE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cache, max) {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(k);
}

// Network first; keep a copy; use the copy only when the network fails.
async function fresh(req, key) {
  const cache = await caches.open(PAGE);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(key || req, res.clone());
    return res;
  } catch (e) {
    const saved = await cache.match(key || req);
    if (saved) return saved;
    throw e;
  }
}

// Saved copy first (posters and fonts never change at the same address).
async function kept(req, name, max) {
  const cache = await caches.open(name);
  const saved = await cache.match(req);
  if (saved) return saved;
  const res = await fetch(req);
  if (res.ok || res.type === "opaque") {
    await cache.put(req, res.clone());
    if (max) trim(cache, max);
  }
  return res;
}

self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (SKIP.test(url.pathname)) return;
    // Every page address (with ?friend=, #tabs...) is the same one-page app: keep it as "./".
    if (req.mode === "navigate" && !/\.html$/.test(url.pathname)) { ev.respondWith(fresh(req, "./")); return; }
    ev.respondWith(fresh(req));
    return;
  }
  if (url.hostname === "image.tmdb.org") { ev.respondWith(kept(req, POSTERS, MAX_POSTERS)); return; }
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") { ev.respondWith(kept(req, FONTS)); return; }
  // Anything else (Supabase, TMDB's API, YouTube) goes straight to the internet, untouched.
});
