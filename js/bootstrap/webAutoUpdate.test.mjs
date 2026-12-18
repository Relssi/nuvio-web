import test from "node:test";
import assert from "node:assert/strict";
import { fetchOnlineBuildId, installWebAutoUpdate, shouldReload } from "./webAutoUpdate.js";

test("reloads only for a different, new build (B217)", () => {
  assert.equal(shouldReload({ loaded: "1", online: "2" }), true);
  assert.equal(shouldReload({ loaded: "1", online: "1" }), false);
  assert.equal(shouldReload({ loaded: "1", online: "" }), false);
  assert.equal(shouldReload({ loaded: "", online: "2" }), false);
  assert.equal(shouldReload({ loaded: "1", online: "2", alreadyReloadedFor: "2" }), false);
});

test("a failed or login-page answer is no build id", async () => {
  assert.equal(await fetchOnlineBuildId(async () => ({ ok: false })), "");
  assert.equal(
    await fetchOnlineBuildId(async () => ({
      ok: true,
      json: async () => {
        throw new Error("html");
      }
    })),
    ""
  );
  assert.equal(
    await fetchOnlineBuildId(async () => ({ ok: true, json: async () => ({ id: "9" }) })),
    "9"
  );
});

test("the page reloads when it comes back and a newer build is online, never in the player", async () => {
  const listeners = {};
  const doc = {
    visibilityState: "visible",
    addEventListener: (name, fn) => (listeners[name] = fn),
    removeEventListener() {}
  };
  const memory = new Map();
  const storage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) };
  let reloads = 0;
  let route = "player";
  const stop = installWebAutoUpdate({
    getRoute: () => route,
    fetchImpl: async () => ({ ok: true, json: async () => ({ id: "2" }) }),
    reload: () => (reloads += 1),
    storage,
    doc,
    loaded: "1"
  });
  listeners.visibilitychange();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(reloads, 0, "not while a movie plays");
  route = "home";
  listeners.visibilitychange();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(reloads, 1);
  listeners.visibilitychange();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(reloads, 1, "one reload per new build");
  stop();
});
