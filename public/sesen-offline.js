const CACHE = "sesen-offline-bench-v1";
const SHELL = "/mobile-bench";
const asset = (pathname) =>
  pathname.startsWith("/_next/static/") || pathname.startsWith("/fonts/") ||
  pathname === "/brand/icon-192.png";

self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

async function fetchPublic(path) {
  const response = await fetch(path, {
    credentials: "omit",
    cache: "reload",
    redirect: "error",
  });
  if (!response.ok) throw new Error("Could not cache " + path);
  return response;
}

async function prepare() {
  const manifest = await fetchPublic("/sesen-offline-assets.json");
  const paths = await manifest.json();
  if (!Array.isArray(paths) || !paths.length || paths.length > 250 ||
      !paths.every((path) => typeof path === "string" && asset(path) && new URL(path, self.location).pathname === path))
    throw new Error("Invalid offline assets");

  const response = await fetchPublic(SHELL);
  if (!response.headers.get("content-type")?.includes("text/html"))
    throw new Error("Invalid offline page");
  const cache = await caches.open(CACHE);
  // Keep the previous offline page usable until the new page's assets are ready.
  for (let i = 0; i < paths.length; i += 8) {
    await Promise.all(paths.slice(i, i + 8).map(async (path) => {
      await cache.put(path, await fetchPublic(path));
    }));
  }
  await cache.put(SHELL, response);
  const keep = new Set([...paths, SHELL]);
  for (const req of await cache.keys()) {
    const pathname = new URL(req.url).pathname;
    if (!keep.has(pathname)) await cache.delete(req);
  }
}

self.addEventListener("message", (event) => {
  if (event.data !== "PREPARE_BENCH" || !event.ports[0]) return;
  event.waitUntil(prepare().then(
    () => event.ports[0].postMessage(true),
    () => event.ports[0].postMessage(false),
  ));
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.mode === "navigate" && url.pathname === SHELL) {
    event.respondWith(
      fetch(event.request)
        .then(async (res) => {
          if (res.ok) return res;
          const cache = await caches.open(CACHE);
          return (await cache.match(SHELL, { ignoreVary: true })) || res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          return (await cache.match(SHELL, { ignoreVary: true })) || Response.error();
        }),
    );
  } else if (asset(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(url.pathname, { ignoreVary: true })) || fetch(event.request);
    })());
  }
});
