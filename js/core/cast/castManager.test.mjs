import test from "node:test";
import assert from "node:assert/strict";
import { CastManager } from "./castManager.js";

test("TV mode registers even if account lookup is stuck and shows failures", async () => {
  const originalFetch = globalThis.fetch;
  const originalEventSource = globalThis.EventSource;
  let registerCalls = 0;
  globalThis.EventSource = class {
    addEventListener() {}
    close() {}
  };
  globalThis.fetch = async (path) => {
    if (path === "/api/cast/register") registerCalls++;
    return { ok: true, json: async () => ({ ok: true, code: "A4K9" }) };
  };
  CastManager.init({ getAccountId: () => new Promise(() => {}) });
  try {
    const pending = CastManager.startTvMode();
    assert.equal(CastManager.getState().tvStarting, true);
    assert.equal(await CastManager.startTvMode(), null);
    assert.equal(await pending, "A4K9");
    assert.equal(registerCalls, 1);
    assert.equal(CastManager.getState().mode, "tv");
    assert.equal(CastManager.getState().tvStarting, false);
    await CastManager.disconnect();
    globalThis.fetch = async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: "Servidor indisponível" })
    });
    assert.equal(await CastManager.startTvMode(), null);
    assert.equal(CastManager.getState().mode, null);
    assert.equal(CastManager.getState().error, "Servidor indisponível");
    assert.equal(CastManager.getState().tvStarting, false);
    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: "Login required" })
    });
    assert.equal(await CastManager.startTvMode(), null);
    assert.equal(CastManager.getState().authRequired, true);
    assert.match(CastManager.getState().error, /sessão de acesso ao site expirou/i);
  } finally {
    await CastManager.disconnect();
    globalThis.fetch = originalFetch;
    globalThis.EventSource = originalEventSource;
  }
});
