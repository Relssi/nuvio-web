import test from "node:test";
import assert from "node:assert/strict";
import { requestDubOffset, requestRemuxStream } from "./remuxDubClient.js";
import { DubAudioSync } from "./dubAudioSync.js";

test("a missing offset never becomes a measured zero", async (t) => {
  t.mock.method(globalThis, "fetch", async () => ({
    json: async () => ({ ok: true, offset: null, ratio: 1 })
  }));
  assert.equal(
    await requestDubOffset({ mainUrl: "https://example.com/a", dubUrl: "https://example.com/b" }),
    null
  );
});

test("B305: a server restarting (a page, not its reply) is asked once more", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    return calls === 1
      ? { status: 503, json: async () => JSON.parse("<html>") }
      : { status: 200, json: async () => ({ ok: true, offset: 0.25, ratio: 1 }) };
  });
  const answer = await requestDubOffset(
    { mainUrl: "https://example.com/a", dubUrl: "https://example.com/b" },
    { retryMs: 1 }
  );
  assert.equal(calls, 2);
  assert.equal(answer.offset, 0.25);
});

test("the remux start distinguishes a real zero from an omitted time", async (t) => {
  let start = 0;
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => ({ ok: true, video_start: start, hls_url: "/audio.m3u8" })
  }));
  const args = { audioUrl: "https://example.com/b", start: 1205 };
  assert.equal((await requestRemuxStream(args)).videoStart, 0);
  start = undefined;
  assert.equal((await requestRemuxStream(args)).videoStart, 1205);
});

test("a late HLS start is distinct from clock drift", () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let entry;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: () => null,
      setItem: (_, value) => {
        entry = JSON.parse(value)[0];
      }
    }
  });
  try {
    DubAudioSync.prototype.logDriftSample.call(
      {
        heard: true,
        alignedStart: 2375,
        offset: -2375,
        ratio: 1,
        main: { currentTime: 2384 }
      },
      -0.098
    );
    assert.match(entry.detail, /deriva -98ms · início do trecho 2375s · ajuste local 0.00s/);
  } finally {
    if (old) Object.defineProperty(globalThis, "localStorage", old);
    else delete globalThis.localStorage;
  }
});

test("B308: a voice measured beside the one now playing does not log its failure", async (t) => {
  const memory = new Map();
  const real = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => memory.set(key, value),
      removeItem: (key) => memory.delete(key)
    },
    configurable: true
  });
  t.mock.method(globalThis, "fetch", async () => ({
    status: 200,
    json: async () => ({ ok: false, detail: "slow-source" })
  }));
  const ask = (stillWanted) =>
    requestDubOffset(
      { mainUrl: "https://example.com/a", dubUrl: "https://example.com/b" },
      { stillWanted }
    );
  try {
    assert.equal(await ask(() => false), null);
    assert.equal(memory.size, 0);
    assert.equal(await ask(() => true), null);
    assert.match(memory.get("nuvioProblemLog"), /O servidor não achou a sincronia/);
  } finally {
    if (real) Object.defineProperty(globalThis, "localStorage", real);
    else delete globalThis.localStorage;
  }
});
