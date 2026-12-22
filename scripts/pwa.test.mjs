import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { localDownloads } from "../offline-downloads.js";
import { downloadFilename } from "../js/core/downloads/downloadFile.js";
import { readDownloadRecords, saveItems } from "../js/core/downloads/downloadQueueStore.js";

const worker = readFileSync(new URL("../pwa-sw.js", import.meta.url), "utf8");
const registration = readFileSync(new URL("../pwa-register.js", import.meta.url), "utf8");

function dispatch({ path = "/", method = "GET", mode = "navigate", fetch, cached = null } = {}) {
  let handle;
  let result;
  const request = { url: `https://example.test${path}`, method, mode, credentials: "include" };
  runInNewContext(worker, {
    self: {
      location: { origin: "https://example.test" },
      addEventListener: (type, listener) => {
        if (type === "fetch") handle = listener;
      }
    },
    URL,
    Response,
    caches: { open: async () => ({ match: async () => cached }) },
    fetch
  });
  handle({
    request,
    respondWith: (promise) => {
      result = promise;
    }
  });
  return { result, request };
}

test("PWA installation metadata uses the existing root and bundled icons", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../manifest.webmanifest", import.meta.url), "utf8")
  );
  assert.equal(manifest.id, manifest.start_url);
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  for (const icon of manifest.icons) {
    assert.ok(readFileSync(new URL(`../${icon.src}`, import.meta.url)).length > 0);
  }
});

test("online navigation preserves the original request and response, including access denied", async () => {
  const response = new Response("login required", { status: 401 });
  let sent;
  const { result, request } = dispatch({
    fetch: async (value) => {
      sent = value;
      return response;
    }
  });
  assert.equal(await result, response);
  assert.equal(sent, request);
});

test("offline navigation displays a temporary page without private data", async () => {
  const { result } = dispatch({
    fetch: async () => {
      throw new TypeError("Offline");
    }
  });
  const response = await result;
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(await response.text(), /Sem conexão/);
});

test("offline navigation and library assets are served from the installed cache", async () => {
  const cached = new Response("Downloads offline");
  const fetch = async () => {
    throw new TypeError("Offline");
  };
  assert.equal(await dispatch({ fetch, cached }).result, cached);
  assert.equal(
    await dispatch({ path: "/offline-downloads.js", mode: "cors", fetch, cached }).result,
    cached
  );
});

test("only completed downloads actually stored on this device appear offline", async () => {
  const records = [
    { id: "good", fileId: "a", status: "done", total: 4 },
    { id: "old", fileId: "b", status: "saved", total: 4 },
    { id: "partial", fileId: "c", status: "done", total: 10 },
    { id: "external", fileId: "a", status: "saved", storedLocally: false },
    { id: "paused", fileId: "a", status: "paused" }
  ];
  const result = await localDownloads(records, async (id) => {
    if (id === "b") throw new Error("missing");
    return new Blob(["test"]);
  });
  assert.deepEqual(
    result.map(({ item }) => item.id),
    ["good"]
  );
});

test("download library keeps every record and names movies and episodes from metadata", () => {
  let value;
  const storage = {
    setItem: (_, data) => {
      value = data;
    },
    getItem: () => value
  };
  saveItems(
    Array.from({ length: 100 }, (_, i) => ({ id: String(i), status: "done" })),
    storage
  );
  assert.equal(readDownloadRecords(storage).length, 100);
  assert.equal(
    downloadFilename({ media: { title: "Filme", year: "2025" }, filename: "release.mkv" }),
    "Filme (2025).mkv"
  );
  assert.equal(
    downloadFilename({
      media: { title: "Série", episodeTitle: "Piloto" },
      context: { season: 1, episode: 2 },
      filename: "source.mp4"
    }),
    "Série - S01E02 - Piloto.mp4"
  );
});

test("worker leaves media, proxy, build updates and password submissions alone", () => {
  for (const input of [
    { path: "/__nuvio_proxy", mode: "cors" },
    { path: "/movie.mp4", mode: "no-cors" },
    { path: "/build-id.json", mode: "cors" },
    { path: "/__login", method: "POST" },
    { path: "/__logout" }
  ]) {
    assert.equal(
      dispatch({ ...input, fetch: () => assert.fail("Worker intercepted a private request") })
        .result,
      undefined
    );
  }
});

test("only the hosted browser registers the worker after startup", async () => {
  const calls = [];
  for (const platform of ["webos", "tizen", "browser"]) {
    let load;
    runInNewContext(registration, {
      window: {
        __NUVIO_PLATFORM__: platform,
        isSecureContext: true,
        addEventListener: (_, listener) => {
          load = listener;
        }
      },
      navigator: { serviceWorker: { register: async (...args) => calls.push(args) } },
      console
    });
    load?.();
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "./pwa-sw.js");
});
