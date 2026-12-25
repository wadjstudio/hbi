import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const origin = "http://127.0.0.1:3255";
const browser = await chromium.launch({ channel: process.env.HBI_BROWSER_CHANNEL || "chrome" });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const initial = await context.newPage();
  const browserErrors = [];
  const monitor = (page) => page.on("pageerror", (error) => browserErrors.push(error.message));
  monitor(initial);
  assert.equal((await initial.goto(origin + "/mobile-bench")).status(), 200);
  await initial.getByRole("link", { name: "افتح مساحة المدرب" }).waitFor();
  await initial.evaluate(async () => {
    const user = "10000000-0000-4000-8000-000000000001";
    const org = "20000000-0000-4000-8000-000000000001";
    const match = "30000000-0000-4000-8000-000000000001";
    const home = "40000000-0000-4000-8000-000000000001";
    const away = "40000000-0000-4000-8000-000000000002";
    const scope = user + ":" + org;
    const request = indexedDB.open("hbi-local-v1", 10);
    request.onupgradeneeded = () => {
      const db = request.result;
      const records = db.createObjectStore("records", { keyPath: "key" });
      records.createIndex("scope", "scope");
      records.createIndex("[scope+table]", ["scope", "table"]);
      const operations = db.createObjectStore("operations", { keyPath: "id" });
      operations.createIndex("scope", "scope");
      operations.createIndex("queuedAt", "queuedAt");
    };
    await new Promise((resolve, reject) => {
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("records", "readwrite");
        const records = transaction.objectStore("records");
        function put(table, row) {
          records.put({ key: scope + ":" + table + ":" + row.id, scope, table, row: { ...row, organization_id: org } });
        }
        put("matches", { id: match, home_team_id: home, away_team_id: away });
        put("teams", { id: home, name: "Home Team", is_own_team: true });
        put("teams", { id: away, name: "Away Team", is_own_team: false });
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error);
      };
    });
    await navigator.serviceWorker.register("/sesen-offline.js");
    const active = (await navigator.serviceWorker.ready).active;
    await new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = ({ data }) => {
        channel.port1.close();
        if (data === true) resolve();
        else reject(new Error("Mobile shell could not be cached."));
      };
      active.postMessage("PREPARE_BENCH", [channel.port2]);
    });
    localStorage.setItem("sesen:offline-bench:v1", JSON.stringify({
      user, org, match, role: "head_coach", expires: Date.now() + 3600000,
    }));
  });
  await initial.close();
  await context.setOffline(true);

  const bench = await context.newPage();
  monitor(bench);
  assert.equal((await bench.goto(origin + "/mobile-bench")).status(), 200);
  const score = bench.getByTestId("bench-home-score");
  await score.waitFor();
  assert.equal(await score.textContent(), "0");
  await bench.getByRole("button", { name: "هدف لنا", exact: true }).click();
  await bench.getByText("1", { exact: true }).first().waitFor();
  assert.equal(await score.textContent(), "1");
  await bench.close();

  const reopened = await context.newPage();
  monitor(reopened);
  assert.equal((await reopened.goto(origin + "/mobile-bench")).status(), 200);
  const saved = reopened.getByTestId("bench-home-score");
  await saved.waitFor();
  assert.equal(await saved.textContent(), "1");
  assert.deepEqual(browserErrors, []);
  console.log("PASS: production Pages mobile shell opened offline, recorded and restored a goal after closing the page.");
} finally {
  await browser.close();
}
