import test from "node:test";
import assert from "node:assert/strict";
import {
  shouldSendNuvioUserAgentHeader,
  withNuvioUserAgentFallback
} from "./nuvioClientHeaders.js";
import { fetchWithBrowserCorsFallback } from "./browserProxy.js";

test("the custom header carries the Nuvio user agent", async () => {
  const calls = [];
  const result = await withNuvioUserAgentFallback(
    "https://addon.example/manifest.json",
    { Accept: "application/json" },
    async (headers) => {
      calls.push(headers);
      return "ok";
    }
  );
  assert.equal(result, "ok");
  assert.deepEqual(calls, [
    {
      Accept: "application/json",
      "X-User-Agent": "Nuvio/0.0.0"
    }
  ]);
});

test("a CORS failure retries once without the header and is remembered", async () => {
  const url = "https://cors-rejecting.example/manifest.json";
  const calls = [];
  const result = await withNuvioUserAgentFallback(url, undefined, async (headers) => {
    calls.push(headers);
    if (headers?.["X-User-Agent"]) throw new TypeError("Failed to fetch");
    return "ok";
  });

  assert.equal(result, "ok");
  assert.equal(calls.length, 2);
  assert.equal(calls[0]["X-User-Agent"], "Nuvio/0.0.0");
  assert.deepEqual(calls[1], {});
  assert.equal(shouldSendNuvioUserAgentHeader(url), false);

  const headersAfterFailure = [];
  await withNuvioUserAgentFallback(url, undefined, async (headers) => {
    headersAfterFailure.push(headers);
    return "ok";
  });
  assert.deepEqual(headersAfterFailure, [{}]);
});

test("non-CORS errors are not retried", async () => {
  const url = "https://http-error.example/manifest.json";
  const calls = [];
  await assert.rejects(
    withNuvioUserAgentFallback(url, undefined, async (headers) => {
      calls.push(headers);
      throw new Error("HTTP 500");
    }),
    /HTTP 500/
  );
  assert.equal(calls.length, 1);
});

test("ElfHosted requests stay on the device connection without a CORS preflight", async (t) => {
  const originalProxy = globalThis.__NUVIO_WEB_PROXY__;
  globalThis.__NUVIO_WEB_PROXY__ = "/__nuvio_proxy";
  t.after(() => {
    globalThis.__NUVIO_WEB_PROXY__ = originalProxy;
  });
  const url = "https://aiostreams.elfhosted.com/stremio/config/stream/movie/tt1.json";
  const calls = [];
  t.mock.method(globalThis, "fetch", async (address, init) => {
    calls.push({ address, headers: init.headers });
    return { ok: true };
  });
  await withNuvioUserAgentFallback(url, undefined, (headers) =>
    fetchWithBrowserCorsFallback(url, { headers })
  );
  assert.deepEqual(calls, [{ address: url, headers: {} }]);
  globalThis.fetch.mock.mockImplementation(async (address) => {
    calls.push({ address });
    throw new TypeError("Failed to fetch");
  });
  await assert.rejects(fetchWithBrowserCorsFallback(url), TypeError);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].address, url);
});
