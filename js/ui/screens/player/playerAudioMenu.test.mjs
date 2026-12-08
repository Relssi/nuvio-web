import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { audioColumnMarkup, buildAudioRows } = await import("./playerAudioMenu.js");

const dub = {
  infoHash: "abc",
  addonName: "Torrentio",
  name: "Show 1080p WEB-DL Dublado"
};

test("lists the video's own tracks and then the borrowed voices", () => {
  const rows = buildAudioRows({
    tracks: [{ label: "Inglês", selected: true }, { label: "Japonês" }],
    sources: [dub]
  });
  assert.deepEqual(
    rows.map((row) => [row.kind, row.title, row.selected]),
    [
      ["track", "Inglês", true],
      ["track", "Japonês", false],
      ["dub", "Dublado? (pelo nome)", false]
    ]
  );
  assert.match(rows[2].detail, /Torrentio · 1080p · WEB-DL/);
});

test("a borrowed voice is the one marked while it plays", () => {
  const rows = buildAudioRows({ sources: [dub], borrowedKey: "abc:*" });
  assert.deepEqual(
    rows.map((row) => row.selected),
    [false, true]
  );
  assert.equal(rows[0].index, -1);
});

test("names from addons are escaped", () => {
  const markup = audioColumnMarkup([{ title: "<img>", detail: '"x"' }]);
  assert.ok(!markup.includes("<img>"));
});

test("a voice that failed to load leaves the list", async () => {
  const { workingSources } = await import("./playerAudioMenu.js");
  assert.deepEqual(workingSources([dub], new Set(["abc:*"])), []);
  assert.deepEqual(workingSources([dub], null), [dub]);
});

test("the original sound comes first, then Portuguese", () => {
  const rows = buildAudioRows({
    tracks: [
      { label: "Português" },
      { label: "Japonês", languageText: "jpn" },
      { label: "English" }
    ],
    original: "en"
  });
  assert.deepEqual(
    rows.map((row) => [row.title, row.index]),
    [
      ["English", 2],
      ["Português", 0],
      ["Japonês", 1]
    ]
  );
});
