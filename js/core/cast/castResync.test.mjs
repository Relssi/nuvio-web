import test from "node:test";
import assert from "node:assert/strict";
import { CastManager } from "./castManager.js";

test("a phone reconnecting gets the title and progress of the video already playing", async () => {
  const previous = {
    fetch: globalThis.fetch,
    document: globalThis.document,
    EventSource: globalThis.EventSource
  };
  const sent = [];
  let eventSource;
  const video = {
    paused: false,
    ended: false,
    muted: false,
    volume: 1,
    currentTime: 42,
    duration: 500,
    readyState: 4,
    addEventListener() {},
    removeEventListener() {}
  };
  globalThis.document = { getElementById: () => video, querySelector: () => null };
  globalThis.EventSource = class {
    constructor() {
      this.handlers = {};
      eventSource = this;
    }
    addEventListener(type, handler) {
      this.handlers[type] = handler;
    }
    close() {}
  };
  globalThis.fetch = async (path, options = {}) => {
    if (path === "/api/cast/send") sent.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ ok: true, code: "A4K9" }) };
  };
  const params = {
    itemId: "tt123",
    videoId: "tt123:1:2",
    playerTitle: "Filme em andamento",
    streamUrl: "https://secret"
  };
  CastManager.init({
    getAccountId: () => "account",
    Router: { getCurrent: () => "player", getCurrentScreen: () => ({ params }) }
  });
  try {
    assert.equal(await CastManager.startTvMode(), "A4K9");
    eventSource.handlers.connected({ data: "{}" });
    eventSource.handlers.cast({
      data: JSON.stringify({ type: "hello", payload: { from: "Celular", syncOnly: true } })
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const welcome = sent.find((entry) => entry.type === "welcome");
    assert.equal(welcome.payload.now.playerTitle, "Filme em andamento");
    assert.equal(welcome.payload.playback.currentTime, 42);
    assert.doesNotMatch(JSON.stringify(welcome.payload), /https:\/\/secret/);
  } finally {
    await CastManager.disconnect();
    globalThis.fetch = previous.fetch;
    globalThis.document = previous.document;
    globalThis.EventSource = previous.EventSource;
  }
});
