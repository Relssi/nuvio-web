import { test } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k)
};
const load = async (file, n) =>
  (await import(`./playerScreenMethods-${file}.js`))[`createPlayerScreenMethods${n}`]();
const m25 = await load("25-get-subtitle-cue-track-list", 25);
const m34 = await load("34-play-stream-by-url", 34);
const m39 = await load("39-refresh-track-dialogs", 39);
const m41 = await load("41-build-subtitle-track-signature", 41);
const m42 = await load("42-create-subtitle-object-url", 42);
const m43 = await load("43-get-ass-subtitle-container", 43);
const m48 = await load("48-get-subtitle-entries", 48);
const m49 = await load("49-collect-subtitle-option-items", 49);
const m52 = await load("52-apply-startup-audio-fallback", 52);
const m53 = await load("53-render-subtitle-style-control-in-place", 53);
const m56 = await load("56-render-subtitle-options-markup", 56);
const m74 = await load("74-automatic-subtitle-sync", 74);
const { decodeSubtitleBytes } = await import("../../../core/player/subtitleCharsetDetector.js");
const { findAutoSyncTimeline } = await import("../../../core/player/subtitleAutoSyncEngine.js");
const parser = { ...m25, ...m42, ...m43 };
const latin1 = (text) => Uint8Array.from(Buffer.from(text, "latin1"));

test("latin-1 em portugues do Brasil (pob/pb) nao vira vietnamita", () => {
  const text = "Eu não sei das suas ações. As lições são importantes. Então vamos, irmão.";
  for (const languageHint of ["pob", "pb", "Portuguese (Brazil)"]) {
    assert.equal(decodeSubtitleBytes(latin1(text), { languageHint }), text);
  }
});

test("charset=utf-8 no cabecalho nao apaga os acentos de um arquivo latin-1", () => {
  const text = "Não é você, coração.";
  assert.equal(
    decodeSubtitleBytes(latin1(text), {
      languageHint: "por",
      contentType: "text/plain; charset=utf-8"
    }),
    text
  );
});

test("um byte invalido nao estraga uma legenda utf-8 inteira", () => {
  const good = "Não é você, coração.\n".repeat(500);
  const bytes = Buffer.concat([
    Buffer.from(good),
    Buffer.from("Jo"),
    Buffer.from([0xe3]),
    Buffer.from("o\n")
  ]);
  const out = decodeSubtitleBytes(Uint8Array.from(bytes), { languageHint: "por" });
  assert.ok(out.startsWith(good));
  assert.ok(!out.includes("Ã"));
});

test("o atraso salvo sobrevive a selecao automatica e zera na troca manual", async () => {
  const { SubtitleDelayPreferencesStore: store } =
    await import("../../../data/local/subtitleDelayPreferencesStore.js");
  store.set("tt1:1:1", 2500);
  const self = {
    ...m53,
    ...m56,
    subtitleDelayPreferenceVideoId: "tt1:1:1",
    subtitleDelayMs: 2500,
    selectedAddonSubtitleId: "a",
    startupSubtitlePreferenceApplying: true,
    resetSubtitleAutoSyncState() {},
    applySubtitlePresentationSettings() {},
    isAssAddonSubtitleActive: () => false
  };
  self.resetSubtitleDelayAfterSelectionChange("off");
  assert.equal(self.subtitleDelayMs, 2500);
  assert.equal(store.get("tt1:1:1"), 2500);
  self.startupSubtitlePreferenceApplying = false;
  self.selectedAddonSubtitleId = "b";
  self.resetSubtitleDelayAfterSelectionChange("addon:a");
  assert.equal(self.subtitleDelayMs, 0);
  assert.equal(store.get("tt1:1:1"), 0);
});

test("preferencia pt-br escolhe pob mesmo com por na frente", () => {
  for (const [order, target, expected] of [
    [["por", "pob"], "pt-br", "pob"],
    [["pob", "por"], "pt-br", "pob"],
    [["por"], "pt-br", "por"],
    [["por", "pob"], "pt", "por"]
  ]) {
    const self = {
      ...m48,
      ...m49,
      ...m52,
      ...m39,
      trackDialogCache: {},
      subtitles: order.map((l) => ({
        id: l,
        url: `https://s.test/${l}`,
        lang: l,
        addonName: "OS"
      })),
      getTextTracks: () => [],
      resolveBuiltInSubtitleBoundary: () => 0,
      dedupeBuiltInSubtitleTracks: () => [],
      shouldUseEmbeddedSubtitleTracks: () => false,
      isCurrentSourceAdaptiveManifest: () => false,
      manifestSubtitleTracks: [],
      embeddedSubtitleTracks: [],
      externalTrackNodes: [],
      isSubtitleOffEntrySelected: () => true
    };
    assert.equal(self.findStartupPreferredSubtitleOption([target])?.entry?.track?.lang, expected);
  }
});

test("SRT servido como text/vtt ganha o cabecalho WEBVTT; VTT real nao duplica", async () => {
  let blob;
  const original = URL.createObjectURL;
  URL.createObjectURL = (b) => ((blob = b), "blob:x");
  try {
    const self = { ...parser, ...m41, externalSubtitleObjectUrls: [] };
    self.createSubtitleObjectUrl(
      "1\n00:00:01,000 --> 00:00:02,000\nOi",
      "https://s.test/download/123",
      "text/vtt"
    );
    assert.equal(await blob.text(), "WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\nOi");
    self.createSubtitleObjectUrl(
      "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nOi",
      "https://s.test/a",
      "text/vtt"
    );
    assert.equal(await blob.text(), "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nOi");
  } finally {
    URL.createObjectURL = original;
  }
});

test("linha separadora com espaco ou tab separa as falas", () => {
  const srt =
    "1\n00:00:01,000 --> 00:00:02,000\nPrimeira\n \n2\n00:00:03,000 --> 00:00:04,000\nSegunda\n\t\n3\n00:00:05,000 --> 00:00:06,000\nTerceira\n";
  assert.deepEqual(
    parser.parseSubtitleCues(srt).map((c) => c.text),
    ["Primeira", "Segunda", "Terceira"]
  );
  const inside = "1\n00:00:01,000 --> 00:00:02,000\nUma\n \nDuas\n";
  assert.deepEqual(
    parser.parseSubtitleCues(inside).map((c) => c.text),
    ["Uma\n\nDuas"]
  );
});

test("trocar de fonte invalida o download de legenda em voo", async () => {
  const stop = new Error("stop");
  for (const preserve of [false, true]) {
    const base = {
      ...m34,
      subtitleSelectionToken: 5,
      selectedAddonSubtitleId: null,
      streamCandidates: [],
      silentAudioFallbackAttempts: new Map(),
      isActiveMountToken: () => true,
      isExternalFrameMode: () => false,
      getCurrentStreamCandidate: () => null,
      getStreamCandidateByUrl: () => null,
      shouldPreserveWebOsTrackSelections: () => preserve,
      clearStartupAudioPreferenceRetry() {
        throw stop;
      }
    };
    const self = new Proxy(base, {
      get: (target, key) => (key in target ? target[key] : () => null)
    });
    await assert.rejects(
      self.playStreamByUrl("https://b.test/video.mp4"),
      (error) => error === stop
    );
    assert.equal(base.subtitleSelectionToken, preserve ? 5 : 6);
  }
});

test("auto-sync aplica em legenda com fala duplicada", async () => {
  let t = 10000,
    seed = 7;
  const list = [];
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 300; i++) {
    const d = 900 + Math.floor(rnd() * 2500);
    list.push({ start: t / 1000, end: (t + d) / 1000, text: `fala ${i}` });
    t += d + 300 + Math.floor(rnd() * 7000);
  }
  const ref = list.map((c) => ({
    startTimeMs: Math.round(c.start * 1000) + 3000,
    endTimeMs: Math.round(c.end * 1000) + 3000,
    text: ""
  }));
  const cues = list.slice();
  cues.splice(50, 0, { ...list[50] });
  const timeline = findAutoSyncTimeline(ref, cues);
  assert.equal(timeline.confident, true);
  assert.equal(timeline.cues.length, 300);
  const self = {
    ...m74,
    selectedAddonSubtitleId: "x",
    currentAddonSubtitleSource: { subtitleUrl: "u" },
    htmlSubtitleSelectedId: "x",
    htmlSubtitleCues: cues,
    persistSubtitleDelayPreference() {},
    renderHtmlSubtitleOverlayAtCurrentTime() {},
    scheduleHtmlSubtitleOverlayRender() {},
    applySubtitlePresentationSettings() {}
  };
  const source = { subtitleId: "x", subtitleUrl: "u" };
  assert.equal(await self.applyAutomaticSubtitleSyncTimeline({ source, timeline }), true);
  assert.equal(self.htmlSubtitleCues.length, 301);
  self.htmlSubtitleCues.forEach((cue, index) => {
    assert.equal(cue.text, cues[index].text);
    assert.ok(Math.abs(cue.start - cues[index].start - 3) < 0.5);
  });
  self.htmlSubtitleCues = cues.slice(0, 200);
  assert.equal(await self.applyAutomaticSubtitleSyncTimeline({ source, timeline }), false);
});
