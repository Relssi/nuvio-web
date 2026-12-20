import test from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key)
};

const { rememberedAddonMissing } = await import("./seriesPreference.js");
const { keepsRememberedAddon } = await import("../../ui/screens/player/sourceRace.js");

const installed = new Set(["Fênix Flix", "Outro"]);

test("B316: waits while the add-on the series was watched on has not answered", () => {
  const choice = { addon: "Fênix Flix" };
  assert.equal(rememberedAddonMissing(choice, [{ addonName: "Outro" }], installed), "Fênix Flix");
  assert.equal(rememberedAddonMissing(choice, [{ addonName: "Fênix Flix" }], installed), "");
  // Uninstalled or never chosen: nothing to wait for.
  assert.equal(rememberedAddonMissing({ addon: "Velho" }, [], installed), "");
  assert.equal(rememberedAddonMissing(null, [], installed), "");
});

test("B316: a source from the remembered add-on is not raced against others", () => {
  const load = () => ({ addon: "Fênix Flix" });
  const series = { params: { itemId: "tt4052886", season: 3 } };
  assert.equal(keepsRememberedAddon(series, { addonName: "Fênix Flix" }, load), true);
  assert.equal(keepsRememberedAddon(series, { addonName: "Outro" }, load), false);
  assert.equal(
    keepsRememberedAddon({ params: { itemId: "x" } }, { addonName: "Fênix Flix" }, load),
    false
  );
});
