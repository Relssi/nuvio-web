import assert from "node:assert/strict";
import test from "node:test";

import { playingAddon, sameAddon, visibleSources } from "./sourcesPanelPage.js";

const src = (addonName, n) => ({ addonName, url: `https://x/${addonName}/${n}` });
const ranked = [
  src("Brazuca", 1),
  src("Torrentio", 1),
  src("Brazuca", 2),
  src("Brazuca", 3),
  src("Brazuca", 4),
  src("Brazuca", 5),
  src("Brazuca", 6),
  src("Torrentio", 2)
];

test("B330: the page of the add-on in use keeps the source playing, even the sixth", () => {
  const playing = { ...ranked[5] }; // a copy, matched by its link
  const page = visibleSources(ranked, { addon: "Brazuca", keep: [playing], limit: 4 });
  assert.equal(page.length, 5);
  assert.ok(page.some((stream) => stream.url === playing.url));
  assert.equal(
    visibleSources(ranked, { addon: "Brazuca", keep: [], limit: 4 }).length,
    4,
    "otherwise four"
  );
});

test("B330: names with spaces or other capitals are the same add-on", () => {
  assert.ok(sameAddon({ addonName: " Brazuca Torrents " }, "brazuca torrents"));
  assert.equal(visibleSources(ranked, { addon: " brazuca" }).length, 4);
  assert.equal(playingAddon({ addonName: " Torrentio\n" }), "Torrentio");
  assert.equal(playingAddon(null, "Brazuca"), "Brazuca");
});

test("B330: in Todos, the add-on in use is shown by the source in use", () => {
  const all = visibleSources(ranked, { addon: "", keep: [ranked[7]] });
  assert.deepEqual(
    all.map((stream) => stream.url),
    ["https://x/Brazuca/1", "https://x/Torrentio/2"]
  );
});

test("B330: the source being switched to is on its add-on page", () => {
  const page = visibleSources(ranked, { addon: "Brazuca", keep: [ranked[0], ranked[6]], limit: 4 });
  assert.equal(page.at(-1).url, "https://x/Brazuca/6");
});
