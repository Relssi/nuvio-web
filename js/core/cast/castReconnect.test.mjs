import test from "node:test";
import assert from "node:assert/strict";
import { CastManager } from "./castManager.js";
import { closeCastStreams, handleCastRequest } from "../../../scripts/castServer.mjs";

test("a tap that finds no TV is sent again once the TV is back", async () => {
  const previous = { fetch: globalThis.fetch, EventSource: globalThis.EventSource };
  const sent = [];
  globalThis.EventSource = class {
    addEventListener() {}
    close() {}
  };
  globalThis.fetch = async (path, options = {}) => {
    if (path !== "/api/cast/send") return { ok: true, json: async () => ({}) };
    sent.push(JSON.parse(options.body));
    const missing = sent.length === 1;
    return { ok: !missing, status: missing ? 404 : 200, json: async () => ({}) };
  };
  try {
    await CastManager.connectToTv("A4K9", "TV");
    assert.equal(await CastManager.sendCommand("toggle"), true);
    assert.equal(sent.length, 2);
    assert.equal(sent[1].payload.cmd, "toggle");
  } finally {
    await CastManager.disconnect();
    globalThis.fetch = previous.fetch;
    globalThis.EventSource = previous.EventSource;
  }
});

test("a restarting server ends the open streams so devices move to the new one", async () => {
  const request = { method: "POST", headers: {}, socket: {}, handlers: {} };
  request.on = (name, handler) => (request.handlers[name] = handler);
  const reply = (chunks) => ({
    ended: false,
    writeHead() {},
    write: (text) => chunks.push(text),
    end(text) {
      this.ended = true;
      if (text) chunks.push(text);
    }
  });
  const registered = [];
  const pending = handleCastRequest(
    request,
    reply(registered),
    new URL("http://x/api/cast/register")
  );
  request.handlers.data(Buffer.from(JSON.stringify({ deviceId: "tv-restart" })));
  request.handlers.end();
  await pending;
  const { code } = JSON.parse(registered.join(""));
  const stream = reply([]);
  await handleCastRequest(
    { method: "GET", headers: {}, socket: {}, on() {} },
    stream,
    new URL(`http://x/api/cast/events?code=${code}&role=tv&deviceId=tv-restart`)
  );
  closeCastStreams();
  assert.equal(stream.ended, true);
});
