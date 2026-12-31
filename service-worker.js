/*
  ECO TRACK — service worker (offline app shell only)
  ==================================================
  What this does:
  - Caches ONLY the app shell files listed below, so the installed app
    opens fast and works offline.
  - NEVER caches user data. Your activities live in localStorage, which
    this file never reads or copies.
  - Only handles same-origin GET requests. Everything else is left alone.

  HOW TO EDIT:
  - When you change index.html / styles.css / app.js, bump CACHE_VERSION
    (e.g. "eco-track-v2") so phones download the fresh files.
  - If you add a new shell file, add its name to APP_SHELL below.
*/

"use strict";

// Bump this version whenever the app shell files change.
// v16: full ownership pass — Light/Dark/Auto (theme.js), AI Assistant
// Pro, quick add, favourites, goal, reminders, checklist; ecoScore fix.
// v15: yellow "did not load fully" banner fix — it now shows only
// when the visible section really fails and auto-clears on the next
// successful render; page reloads once when a new worker takes over
// (skipWaiting + clients.claim below), so stale-cache mixes heal.
// v14: AI Assistant top menu button/section removed — corner robot
// pop-up only. Menu: Home, Settings, Add activity, My activities,
// Report, How we calculate. Old #assistant links open Home + pop-up.
// v13: menu order — Home, Settings, Add activity, My activities,
// Report, How we calculate, AI Assistant.
// v12: simple Home — welcome, how it works, location/map only.
// v10: small OpenStreetMap map box in location card (ON only; tiles
// are cross-origin and are NEVER cached by this worker).
// v8: AI Assistant section (on-device, private, no data sent out).
// v6: chart shows last 12 months + Years view (Year 1, 2, 3...).
// v5: nav fix — nav.js added; app.js/index/styles now network-first so
// phones never mix a new page with an old cached script (dead buttons).
const CACHE_VERSION = "eco-track-v16";

// The complete list of files that may be cached. Nothing else is cached.
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./theme.js",
  "./nav.js",
  "./app.js",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  "./privacy.html"
];

// Install: save a fresh copy of the app shell.
self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(function (cache) {
      return cache.addAll(APP_SHELL);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

// Activate: delete old cache versions, keep only the current one.
self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (name) {
        if (name !== CACHE_VERSION) return caches.delete(name);
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

// Fetch: same-origin GET only.
// - Page navigations: try the network first (fresh page), fall back to
//   the cached shell when offline.
// - Code files (html/js/css): network first, cache only offline.
// - Other shell files (icons/manifest): cache, refresh in background.
// - Anything else (other origins, POST, etc.): do not touch it.
self.addEventListener("fetch", function (event) {
  const request = event.request;

  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch (error) {
    return;
  }
  // Cross-origin requests (OpenStreetMap map tiles / place-name lookup)
  // are left completely alone: never cached, never stored.
  if (url.origin !== self.location.origin) return;

  const path = url.pathname;
  const isShellFile = APP_SHELL.some(function (entry) {
    // Compare file names, so this works under /eco-track/ on GitHub Pages.
    const name = entry.replace("./", "");
    return name !== "" && path.endsWith("/" + name);
  });

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(function () {
        return caches.match("./index.html");
      })
    );
    return;
  }

  if (!isShellFile) return; // not part of the shell: normal network, no caching

  // Code/page files: NETWORK FIRST, so an update reaches the phone on
  // the next open and versions never mix. Cache is only the offline
  // fallback. (Cache-first here caused stale-script dead buttons.)
  const isCodeFile = /\/(index\.html|theme\.js|nav\.js|app\.js|styles\.css|service-worker\.js)$/.test(path);
  event.respondWith(
    caches.open(CACHE_VERSION).then(function (cache) {
      return cache.match(request).then(function (cached) {
        const network = fetch(request).then(function (response) {
          // Only cache successful, same-origin ("basic") responses.
          if (response && response.ok && response.type === "basic") {
            cache.put(request, response.clone());
          }
          return response;
        }).catch(function () {
          return cached;
        });
        return isCodeFile ? network : (cached || network);
      });
    })
  );
});
