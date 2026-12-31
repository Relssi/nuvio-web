/* The offline library reads videos from OPFS; only its static interface is cached here. */
const CACHE_PREFIX = "vipclub-offline-";
const CACHE_NAME = `${CACHE_PREFIX}__VIP_OFFLINE_BUILD_ID__`;
const OFFLINE_PAGE = "/offline-downloads.html";
const OFFLINE_ASSETS = [
  OFFLINE_PAGE,
  "/offline-downloads.js",
  "/js/core/downloads/downloadQueueStore.js",
  "/js/core/downloads/opfsSink.js",
  "/js/core/downloads/downloadFile.js",
  "/js/core/downloads/fileKind.js",
  "/js/core/downloads/saveToDevice.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(OFFLINE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

const offlinePage = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#000000">
  <title>Vip's Club</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #080808; color: #fff; font: 16px system-ui, sans-serif; text-align: center; }
    main { max-width: 28rem; padding: 1.5rem; }
    a { display: inline-block; padding: .75rem 1.5rem; margin-top: .5rem; border-radius: 999px; background: #fff; color: #080808; font-weight: 600; text-decoration: none; }
  </style>
</head>
<body><main><h1>Sem conexão</h1><p>Confira sua internet para abrir o Vip's Club.</p><a href="/">Tentar novamente</a></main></body>
</html>`;

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (OFFLINE_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches
        .open(CACHE_NAME)
        .then((cache) => cache.match(url.pathname))
        .then((response) => response || fetch(request))
    );
    return;
  }
  if (request.mode !== "navigate" || !["/", "/index.html", "/__login"].includes(url.pathname))
    return;

  event.respondWith(
    fetch(request).catch(async () => {
      const cached = await caches
        .open(CACHE_NAME)
        .then((cache) => cache.match(OFFLINE_PAGE))
        .catch(() => null);
      return (
        cached ||
        new Response(offlinePage, {
          status: 503,
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
        })
      );
    })
  );
});
