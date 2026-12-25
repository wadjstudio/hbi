import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const worker = await readFile(new URL("../../public/sesen-offline.js", import.meta.url), "utf8");
const origin = "https://hbi.wadj.online";
const chunk = "/_next/static/bench-test.js";

function setup() {
  const listeners = new Map();
  const entries = new Map();
  const fetched = [];
  const cache = {
    put: async (path, response) => entries.set(path, response.clone()),
    match: async (path) => entries.get(typeof path === "string" ? path : new URL(path.url).pathname)?.clone(),
    keys: async () => [...entries.keys()].map((path) => ({ url: origin + path })),
    delete: async (req) => entries.delete(typeof req === "string" ? req : new URL(req.url).pathname),
  };
  let offline = false;
  runInNewContext(worker, {
    URL, Response,
    self: { location: new URL(origin), addEventListener: (name, fn) => listeners.set(name, fn) },
    caches: { open: async () => cache },
    fetch: async (path, options) => {
      if (offline) throw new Error("offline");
      fetched.push({ path, options });
      if (path === "/sesen-offline-assets.json") return Response.json([chunk]);
      if (path === chunk) return new Response("bench code");
      if (path === "/mobile-bench") return new Response("public bench shell", { headers: { "content-type": "text/html" } });
      throw new Error("unexpected fetch");
    },
  });
  return { listeners, entries, fetched, setOffline: () => { offline = true; } };
}

test("prepares the anonymous mobile shell and restores it offline", async () => {
  const { listeners, entries, fetched, setOffline } = setup();
  entries.set("/_next/static/stale.js", new Response("old"));
  let result;
  let pending;
  listeners.get("message")({
    data: "PREPARE_BENCH",
    ports: [{ postMessage: (value) => { result = value; } }],
    waitUntil: (promise) => { pending = promise; },
  });
  await pending;
  assert.equal(result, true);
  assert.deepEqual([...entries.keys()], [chunk, "/mobile-bench"]);
  assert.ok(fetched.every(({ options }) => options.credentials === "omit" && options.redirect === "error"));

  setOffline();
  listeners.get("fetch")({
    request: { url: origin + "/mobile-bench", method: "GET", mode: "navigate" },
    respondWith: (promise) => { pending = promise; },
  });
  assert.equal(await (await pending).text(), "public bench shell");
});

test("lets protected pages and cross-origin requests pass without caching", () => {
  const { listeners, entries } = setup();
  for (const url of [origin + "/matches/private", "https://example.net" + chunk]) {
    listeners.get("fetch")({
      request: { url, method: "GET", mode: "navigate" },
      respondWith: () => assert.fail("Request should stay outside the offline worker"),
    });
  }
  assert.equal(entries.size, 0);
});
