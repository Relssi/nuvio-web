import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { audioColumnMarkup, buildAudioRows, planPicture } = await import("./playerAudioMenu.js");

const dub = {
  infoHash: "abc",
  addonName: "Torrentio",
  name: "Show 1080p WEB-DL Dublado"
};

test("lists the dubbed voices before the other tracks of the video", () => {
  const rows = buildAudioRows({
    tracks: [{ label: "Inglês", selected: true }, { label: "Japonês" }],
    sources: [dub]
  });
  assert.deepEqual(
    rows.map((row) => [row.kind, row.title, row.selected]),
    [
      ["dub", "Dublado? (pelo nome)", false],
      ["track", "Inglês", true],
      ["track", "Japonês", false]
    ]
  );
  assert.match(rows[0].detail, /Torrentio · 1080p · WEB-DL/);
});

test("a borrowed voice is the one marked while it plays", () => {
  const rows = buildAudioRows({ sources: [dub], borrowedKey: "abc:*" });
  assert.deepEqual(
    rows.map((row) => row.selected),
    [true, false]
  );
  assert.equal(rows[1].index, -1);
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

test("Portuguese comes first, then the original sound", () => {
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
      ["Português", 0],
      ["English", 2],
      ["Japonês", 1]
    ]
  );
});

const dubbed1080 = { name: "Show 1080p Dublado PT-BR", url: "d" };
const original1080 = { name: "Show 1080p WEB-DL", url: "o" };
const original4k = { name: "Show 2160p WEB-DL", url: "k" };

test("changing quality keeps Portuguese when the new resolution has it", () => {
  const plan = planPicture({ intent: { kind: "pt" }, choices: [dubbed1080, original1080] });
  assert.equal(plan.target, dubbed1080);
  assert.equal(plan.voice, null);
});

test("changing quality keeps Portuguese by borrowing a voice when it has none", () => {
  const plan = planPicture({
    intent: { kind: "pt" },
    choices: [original4k],
    findVoice: () => dubbed1080
  });
  assert.equal(plan.target, original4k);
  assert.equal(plan.voice, dubbed1080);
});

test("changing quality keeps the original sound, and a borrowed voice", () => {
  assert.equal(
    planPicture({ intent: { kind: "original" }, choices: [dubbed1080, original1080] }).target,
    original1080
  );
  const plan = planPicture({
    intent: { kind: "borrowed" },
    choices: [dubbed1080, original1080],
    borrowed: dubbed1080
  });
  assert.deepEqual([plan.target, plan.voice], [original1080, dubbed1080]);
});

test("B88: every sound is offered: dubbed files, voices and all tracks", () => {
  const files = [dub, { ...dub, infoHash: "def" }];
  const rows = buildAudioRows({
    tracks: [{ label: "English" }, { label: "Português" }],
    files,
    sources: [dub, { ...dub, infoHash: "ghi" }],
    failed: new Set(["abc:*"])
  });
  assert.deepEqual(
    rows.map((row) => row.kind),
    ["track", "file", "file", "dub", "dub", "track"]
  );
  assert.equal(rows[0].title, "Português");
  assert.match(rows[3].detail, /não sincronizou antes/);
  assert.equal((audioColumnMarkup(rows).match(/player-audio-section/g) || []).length, 4);
});
