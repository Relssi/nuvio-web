import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { DirectDebridResolver } = await import("../../../core/debrid/directDebridResolver.js");
const { findDubSource } = await import("./playerDubAudio.js");

test("findDubSource prefers a dubbed source with the same title", () => {
  DirectDebridResolver.canResolveStream = () => true;
  const current = { id: "c", title: "Wicker.2026.2160p.WEB-DL.DDP5.1", infoHash: "c".repeat(40) };
  const otherFilm = {
    id: "o",
    title: "A.Ladra.Solitaria.2026.WEB-DL.1080p.DUAL.5.1",
    infoHash: "o".repeat(40)
  };
  const sameFilm = { id: "s", title: "Wicker.2026.DUAL.1080p.WEB.H265", infoHash: "s".repeat(40) };
  const picked = findDubSource(current, [current, otherFilm, sameFilm], { title: "Wicker" });
  assert.equal(picked.id, "s");
  // Without a title the usual order still works.
  assert.ok(findDubSource(current, [current, otherFilm, sameFilm]));
});

test("findDubSources lists every dubbed source and skips refused ones (B43)", async () => {
  const { findDubSources } = await import("./playerDubAudio.js");
  DirectDebridResolver.canResolveStream = () => true;
  const current = { id: "c", title: "Wicker.2026.2160p.WEB-DL", infoHash: "c".repeat(40) };
  const a = { id: "a", title: "A.Ladra.Solitaria.2026.DUAL", infoHash: "a".repeat(40), fileIdx: 3 };
  const b = { id: "b", title: "Wicker.2026.DUAL.1080p", infoHash: "b".repeat(40), fileIdx: 0 };
  assert.equal(findDubSources(current, [current, a, b], { title: "Wicker" }).length, 2);
  const rejected = new Set([`${"b".repeat(40)}:0`]);
  const left = findDubSources(current, [current, a, b], { title: "Wicker", rejected });
  assert.deepEqual(
    left.map((s) => s.id),
    ["a"]
  );
});

test("B306: of the voices measured together, the first one ready is played", async () => {
  const { firstMeasured } = await import("./playerDubAudio.js");
  const later = (ms, value) => new Promise((resolve) => setTimeout(() => resolve(value), ms));
  const ok = { status: "success" };
  // Voice 0 is still measuring (another cut), voice 1 was turned down, voice 2 is ready.
  const prepared = [
    Promise.resolve({ resolved: ok, check: { ok: true }, measure: later(200, null) }),
    Promise.resolve({ resolved: ok, check: { ok: false } }),
    Promise.resolve({ resolved: ok, check: { ok: true }, measure: later(20, { offset: 0 }) })
  ];
  assert.equal(await firstMeasured(prepared, 0, 3), 2);
  // Measured before (remembered): ready at once.
  const known = [
    later(50, { resolved: ok, check: { ok: true }, measure: later(100, { offset: 1 }) }),
    Promise.resolve({ resolved: ok, check: { ok: true }, measure: null, known: true })
  ];
  assert.equal(await firstMeasured(known, 0, 2), 1);
  // All failed: in the list's order.
  const failed = [
    Promise.resolve({ resolved: ok, check: { ok: false } }),
    Promise.resolve({ resolved: { status: "failed" } })
  ];
  assert.equal(await firstMeasured(failed, 0, 2), 0);
});

test("B306: a voice whose track is tagged with another language is not a dub", async () => {
  const { foreignTrack } = await import("./playerDubAudio.js");
  assert.equal(foreignTrack({ track: 0, languages: ["eng"] }), true);
  assert.equal(foreignTrack({ track: 0, languages: ["spa"] }), true);
  assert.equal(foreignTrack({ track: 1, languages: ["eng", "por"] }), false);
  assert.equal(foreignTrack({ track: 0, languages: ["pt-BR"] }), false);
  assert.equal(foreignTrack({ track: 1, languages: ["eng", "?"] }), false);
  assert.equal(foreignTrack({ track: 0, languages: [] }), false);
  assert.equal(foreignTrack(null), false);
});

test("B307: the same TorBox voice from two add-ons is measured once, and one that failed with this movie is not measured again", async () => {
  const { sameVoice, forgetVoiceFile } = await import("./playerDubAudio.js");
  const screen = {};
  const seen = new Set();
  const voice = { key: "torbox:1:2", url: "https://file.example/a", movie: "https://movie/4k" };
  const sameFileOtherLink = { ...voice, url: "https://hls.example/a" };
  assert.equal(sameVoice(screen, seen, voice), "");
  assert.equal(sameVoice(screen, seen, sameFileOtherLink), "a mesma voz de outra fonte");
  assert.equal(sameVoice(screen, seen, { ...voice, key: "torbox:9:1" }), "");
  forgetVoiceFile(screen, voice);
  assert.equal(sameVoice(screen, new Set(), voice), "já descartada antes");
  // Another version of the movie may match it.
  assert.equal(sameVoice(screen, new Set(), { ...voice, movie: "https://movie/1080" }), "");
  // Without a key the link is the voice.
  assert.equal(sameVoice(screen, seen, { url: "https://x.example/v" }), "");
  assert.equal(
    sameVoice(screen, seen, { url: "https://x.example/v" }),
    "a mesma voz de outra fonte"
  );
});

test("B308: the automatic dub that did not work points to a source with its own dub", async () => {
  const { AUTO_DUB_UNAVAILABLE } = await import("./playerDubAudio.js");
  assert.match(AUTO_DUB_UNAVAILABLE, /^Dublagem automática indisponível/);
  assert.match(AUTO_DUB_UNAVAILABLE, /dublagem nativa/);
  const fs = await import("node:fs/promises");
  const autoDub = await fs.readFile(new URL("./movieAutoDub.js", import.meta.url), "utf8");
  // The server asleep, every round tried, an error and no source found (B351).
  assert.equal(autoDub.match(/showAspectToast\?\.\(AUTO_DUB_UNAVAILABLE/g)?.length, 4);
  const dub = await fs.readFile(new URL("./playerDubAudio.js", import.meta.url), "utf8");
  assert.ok(
    dub.includes("if (movieMode) {\n    screen.showAspectToast?.(AUTO_DUB_UNAVAILABLE, 5000);")
  );
});

test("B309: once a voice plays, or the person turns the dub off, the measurings left stop on the server", async (t) => {
  const { stopDubAudio } = await import("./playerDubAudio.js");
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    sent.push({ url, body: init?.body ? JSON.parse(init.body) : null });
    return { status: 200, json: async () => ({ ok: true }) };
  });
  const screen = { dubAudioLoading: {}, dubMeasureJobs: ["a", "b"] };
  stopDubAudio(screen);
  const cancels = sent.filter((item) => /\/remux\/cancel$/.test(item.url));
  assert.deepEqual(
    cancels.map((item) => item.body),
    [{ jobs: ["a", "b"] }]
  );
  assert.deepEqual(screen.dubMeasureJobs, []);
  stopDubAudio(screen);
  assert.equal(sent.filter((item) => /\/remux\/cancel$/.test(item.url)).length, 1);
  // The search itself drops them when it ends, whatever way it ends.
  const fs = await import("node:fs/promises");
  const dub = await fs.readFile(new URL("./playerDubAudio.js", import.meta.url), "utf8");
  assert.ok(
    /\} finally \{\n\s+\/\/ A voice is playing[^\n]*\n\s+dropDubMeasures\(screen, measureJobs\);/.test(
      dub
    )
  );
  assert.ok(dub.includes("{ timeoutMs: 210000, stillWanted: stillLoading, job }"));
});
