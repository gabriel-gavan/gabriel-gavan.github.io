/* Service worker for the installable app (registered by js/neon-progress.js).
   Network first: when online, everything comes fresh from the site, exactly as without it.
   Each page and file of this site that loads is also kept in a cache, so pages already
   visited still open offline. Other sites (ads, analytics, fonts) are never touched. */
var CACHE = "neon-hub-v1";
var MAX_ENTRIES = 400;          // oldest entries are dropped past this
var MAX_BYTES = 8 * 1024 * 1024; // large files (music, big game data) are not cached

self.addEventListener("install", function () { self.skipWaiting(); });

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function trim(cache) {
  return cache.keys().then(function (keys) {
    if (keys.length <= MAX_ENTRIES) return;
    return Promise.all(keys.slice(0, keys.length - MAX_ENTRIES).map(function (k) { return cache.delete(k); }));
  });
}

var OFFLINE_PAGE =
  "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
  "<title>Offline - Neon Mini Game Hub</title></head>" +
  "<body style=\"margin:0;min-height:100vh;display:grid;place-items:center;background:#020617;color:#e5e7eb;font-family:system-ui,sans-serif;text-align:center\">" +
  "<div><div style=\"font-size:48px\">📡</div><h1 style=\"color:#22d3ee\">You're offline</h1>" +
  "<p>This page hasn't been saved yet. Games you've already played still work.</p>" +
  "<p><a href=\"/\" style=\"color:#f0abfc\">Go to the home page</a></p></div></body></html>";

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  e.respondWith(fetch(req).then(function (res) {
    var len = Number(res.headers.get("content-length") || 0);
    if (res.ok && res.type === "basic" && !res.redirected && len <= MAX_BYTES) {
      var copy = res.clone();
      var saving = caches.open(CACHE).then(function (c) { return c.put(req, copy).then(function () { return trim(c); }); }).catch(function () { });
      try { e.waitUntil(saving); } catch (err) { /* the save still runs */ }
    }
    return res;
  }).catch(function () {
    return caches.match(req).then(function (hit) {
      if (hit) return hit;
      if (req.mode !== "navigate") return Response.error();
      // the home page also answers to /, /index.html and /?source=app
      return caches.match("/", { ignoreSearch: true }).then(function (home) {
        if (home && (url.pathname === "/" || url.pathname === "/index.html")) return home;
        return new Response(OFFLINE_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } });
      });
    });
  }));
});
