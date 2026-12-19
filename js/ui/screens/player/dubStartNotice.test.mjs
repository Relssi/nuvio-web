import test from "node:test";
import assert from "node:assert/strict";
import { waitForRemuxServer, isRemuxServerUp } from "./remuxDubClient.js";

test("waitForRemuxServer waits while the server sleeps and says so once (B283)", async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls < 3) throw new TypeError("Load failed");
    return { json: async () => ({ ok: true }) };
  };
  let waiting = 0;
  const up = await waitForRemuxServer({ stepMs: 5, onWaiting: () => (waiting += 1) });
  assert.equal(up, true);
  assert.equal(waiting, 1);
  assert.equal(calls, 3);
});

test("waitForRemuxServer gives up when told to or when time is out", async () => {
  globalThis.fetch = async () => {
    throw new TypeError("Load failed");
  };
  assert.equal(await waitForRemuxServer({ maxMs: 30, stepMs: 5 }), false);
  assert.equal(await waitForRemuxServer({ stepMs: 5, cancelled: () => true }), false);
  assert.equal(await isRemuxServerUp(50), false);
});
