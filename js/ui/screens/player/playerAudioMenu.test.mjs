import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { audioColumnMarkup, buildAudioRows, planPicture } = await import("./playerAudioMenu.js");

test("paused auto dub never starts a new voice or interrupts playback", async () => {
  const { startAutoDub, autoDubButtonMarkup } = await import("./playerAutoDub.js");
  const screen = { closeSourcesPanel: () => assert.fail("auto dub started") };
  assert.equal(autoDubButtonMarkup(screen, dub, true), "");
  await startAutoDub(screen, dub);
  assert.equal(screen.dubAudioLoading, undefined);
});

const dub = {
  infoHash: "abc",
  addonName: "Torrentio",
  name: "Show 1080p WEB-DL Dublado"
};

test("paused dubbing only offers native tracks and blocks external audio entry points", async () => {
  const { audioRows, chooseAudioRow, watchDubDownloads } = await import("./playerAudioMenu.js");
  const { toggleDubAudio, canOfferDubAudio } = await import("./playerDubAudio.js");
  const screen = {
    params: {},
    streamCandidates: [dub],
    getOrderedStreamCandidates: () => assert.fail("looked up another file"),
    getAudioEntries: () => [{ label: "English", selected: true }, { label: "Português" }],
    closeSourcesPanel: () => assert.fail("started external audio")
  };
  const rows = audioRows(screen);
  assert.equal(rows.length, 2);
  assert.ok(rows.every((row) => row.kind === "track"));
  assert.ok(!audioColumnMarkup(rows).includes("só o áudio"));
  assert.equal(canOfferDubAudio(screen), false);
  for (const kind of ["file", "dub", "download"]) {
    await chooseAudioRow(screen, { kind, source: dub });
  }
  await toggleDubAudio(screen, {}, { source: dub });
  watchDubDownloads(screen);
  assert.equal(screen.dubAudioLoading, undefined);
  assert.equal(screen.dubDownloadWatch, undefined);
});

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

test("B205: a resolution without a dubbed file plays with the best dubbed voice over it", () => {
  const findVoice = () => dub;
  const plan = planPicture({ intent: { kind: "pt" }, choices: [original4k], findVoice });
  assert.equal(plan.target, original4k);
  assert.equal(plan.voice, dub);
  const kept = planPicture({ intent: { kind: "original" }, choices: [original4k], findVoice });
  assert.equal(kept.voice, null);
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

test("B89: dubbed downloads are offered between the files and the voices", () => {
  const stream = {
    infoHash: "aaa",
    addonName: "Torrentio",
    title: "Filme 1080p DUAL 💾 2.6 GB 👤 44"
  };
  const rows = buildAudioRows({
    files: [dub],
    downloads: [{ hash: "aaa", stream, state: null }],
    sources: [dub]
  });
  assert.deepEqual(
    rows.map((row) => row.kind),
    ["file", "download", "dub", "track"]
  );
  assert.equal(rows[1].title, "Baixar versão dublada");
  assert.match(rows[1].detail, /1080p · 2.6 GB · 44 compartilhando/);
  const busy = buildAudioRows({
    downloads: [{ hash: "aaa", stream, state: { status: "downloading", percent: 45, minutes: 6 } }]
  });
  assert.equal(busy[0].title, "Baixando… 45%");
  assert.match(busy[0].detail, /~6 min/);
});

test("B90: the same file from two add-ons is listed and marked once", () => {
  const rows = buildAudioRows({
    files: [dub, { ...dub, addonName: "Meteor" }],
    sources: [dub, { ...dub, addonName: "Meteor" }],
    borrowedKey: "abc:*"
  });
  assert.deepEqual(
    rows.map((row) => row.kind),
    ["file", "dub", "track"]
  );
  assert.equal(rows.filter((row) => row.selected).length, 1);
});
