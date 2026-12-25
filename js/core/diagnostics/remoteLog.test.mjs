import { test } from "node:test";
import assert from "node:assert/strict";
import { findCrashes, scrub } from "./remoteLog.js";
import { isLiteMode, isTvBrowser, rememberCrash } from "./liteMode.js";
import { noteServer, reportName, serverReport } from "../../../scripts/logServer.mjs";

function fakeStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i],
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

const record = (session, extra) =>
  JSON.stringify({ session, clean: false, hidden: false, at: 1000, ...extra });

test("a visit that stopped without closing is a crash; a closed or live one is not", () => {
  const now = 1000000;
  const storage = fakeStorage({
    "vipLog:alive:dead": record("dead"),
    "vipLog:alive:closed": record("closed", { clean: true }),
    "vipLog:alive:other-tab": record("other-tab", { at: now - 5000 }),
    "vipLog:alive:reloaded": record("reloaded", { at: now - 5000 })
  });
  const found = findCrashes(storage, "reloaded", now).map((r) => r.session);
  assert.deepEqual(found.sort(), ["dead", "reloaded"]);
  assert.equal(storage.getItem("vipLog:alive:dead"), null);
  assert.notEqual(storage.getItem("vipLog:alive:other-tab"), null);
});

test("links, keys and e-mails never leave the device", () => {
  const text = scrub("https://host.com/x?token=abc fulano@mail.com " + "k".repeat(40));
  assert.doesNotMatch(text, /token|fulano|kkkk/);
});

test("lite mode: TV browsers, and any device for a week after a crash", () => {
  assert.equal(
    isTvBrowser({ navigator: { userAgent: "Mozilla/5.0 (Web0S; Linux/SmartTV)" } }),
    true
  );
  assert.equal(isTvBrowser({ navigator: { userAgent: "Mozilla/5.0 (Windows NT 10.0)" } }), false);
  globalThis.localStorage = fakeStorage();
  assert.equal(isLiteMode(), false);
  rememberCrash();
  assert.equal(isLiteMode(), true);
  delete globalThis.localStorage;
});

test("a crash report has its own file and nothing escapes the folder", () => {
  const name = reportName({ reason: "queda", device: "../x", session: "a/b" }, new Date(0));
  assert.equal(name, "1970-01-01/x-ab-queda.json");
});

test("the server's own log hides links and counts only problems", () => {
  noteServer("info", "ligado");
  noteServer("error", "falhou https://a.com/x?token=1");
  const report = serverReport();
  assert.equal(report.errors, 1);
  assert.doesNotMatch(report.trail.at(-1).d, /token/);
});
