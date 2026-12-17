import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { availableResolutions, chosenResolution, languageChoices, languageLabel } =
  await import("./playerQualityMenu.js");

const dub1080a = { name: "A 1080p Dublado", url: "u1" };
const dub1080b = { name: "B 1080p Dublado", url: "u2" };
const eng1080 = { name: "C 1080p WEB-DL", url: "u3" };
const eng4k = { name: "D 2160p", url: "u4" };
const list = [dub1080a, dub1080b, eng1080, eng4k];

test("offers only the resolutions that exist", () => {
  assert.deepEqual(availableResolutions(list), ["res-2160", "res-1080"]);
});

test("one choice per language in the resolution", () => {
  assert.deepEqual(languageChoices(list, "res-1080"), [dub1080a, eng1080]);
  assert.deepEqual(languageChoices(list, "res-2160").map(languageLabel), ["Original"]);
});

test("the source playing stands for its choice and opens its resolution", () => {
  assert.deepEqual(languageChoices(list, "res-1080", dub1080b), [dub1080b, eng1080]);
  assert.equal(chosenResolution("all", list, dub1080b), "res-1080");
  assert.equal(chosenResolution("res-2160", list, dub1080b), "res-2160");
});

test("auto dub is offered only without Portuguese and with a voice to borrow", async () => {
  const { autoDubTarget } = await import("../../ui/screens/player/playerAutoDub.js");
  const voice = () => dub1080a;
  assert.equal(autoDubTarget([eng4k], voice), eng4k);
  assert.equal(autoDubTarget([dub1080a, eng1080], voice, eng4k), eng4k);
  // Offered even when a name promises Portuguese: names can be wrong.
  assert.equal(autoDubTarget([dub1080a, eng1080], voice), eng1080);
  assert.equal(autoDubTarget([dub1080a, eng1080], voice, dub1080a), dub1080a);
  assert.equal(
    autoDubTarget([eng4k], () => null),
    null
  );
});

test("warns when the resolution has no Portuguese audio", async () => {
  const { lacksPortuguese } = await import("../../ui/screens/player/playerAutoDub.js");
  assert.equal(lacksPortuguese([eng4k], true), true);
  assert.equal(lacksPortuguese([dub1080a, eng1080], true), false);
  assert.equal(lacksPortuguese([], true), false);
  assert.equal(lacksPortuguese([eng4k], false), false);
});

test("only a TorBox answer is stated as Portuguese", async () => {
  const { languageLabel } = await import("./playerQualityMenu.js");
  assert.equal(languageLabel(dub1080a), "Dublado? (pelo nome)");
  assert.equal(languageLabel({ name: "Show 1080p Dual" }), "Dual (a conferir)");
});

test("an explicit 1080p is not turned into 4K by the word 4K", () => {
  assert.deepEqual(availableResolutions([{ name: "Movie 4K Remaster 1080p BluRay" }]), [
    "res-1080"
  ]);
  assert.deepEqual(availableResolutions([{ name: "Movie UHD 2160p HDR" }]), ["res-2160"]);
  assert.deepEqual(availableResolutions([{ name: "Movie 4K HDR" }]), ["res-2160"]);
});
