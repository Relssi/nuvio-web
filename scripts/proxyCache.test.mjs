import test from "node:test";
import assert from "node:assert/strict";
import { isCatalogRequest, rememberCatalog, savedCatalog } from "./proxyCache.mjs";

test("only catalogs and manifests are kept", () => {
  assert.ok(isCatalogRequest("GET", new URL("https://a.test/x/manifest.json")));
  assert.ok(isCatalogRequest("GET", new URL("https://a.test/catalog/movie/tmdb.top.json")));
  assert.equal(isCatalogRequest("GET", new URL("https://a.test/stream/movie/tt1.json")), false);
  assert.equal(isCatalogRequest("POST", new URL("https://a.test/manifest.json")), false);
});

test("the last good answer is returned", () => {
  rememberCatalog("k", { text: "{}", type: "application/json" });
  assert.equal(savedCatalog("k").text, "{}");
  assert.equal(savedCatalog("other"), null);
});
