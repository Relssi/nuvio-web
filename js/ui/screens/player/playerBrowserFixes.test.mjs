import assert from "node:assert/strict";
import test from "node:test";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { createPlayerScreenMethods42 } =
  await import("./playerScreenMethods-42-create-subtitle-object-url.js");
const { createPlayerScreenMethods21 } =
  await import("./playerScreenMethods-21-resolve-next-episode-info.js");
const { formatVttTimestamp } =
  await import("../../../core/player/assSubtitleHelpers-01-ass-content-types.js");

const srt = { ...createPlayerScreenMethods42(), applySubtitleAssAlignmentToVtt: (text) => text };

test("SRT com milissegundos curtos vira VTT valido (B195)", () => {
  const vtt = srt.convertSrtToVtt("1\n00:01:02,5 --> 01:05,25\nOi");
  assert.match(vtt, /00:01:02\.500 --> 00:01:05\.250/);
});

test("horario dentro da fala nao e reescrito (B195)", () => {
  const vtt = srt.convertSrtToVtt("1\n00:00:01,000 --> 00:00:02,000\nplacar 12:30,000");
  assert.match(vtt, /placar 12:30,000/);
});

test("o episodio seguinte pula os Especiais (B191)", () => {
  const episodes = [
    { id: "a", season: 1, episode: 1 },
    { id: "x", season: 0, episode: 1 },
    { id: "b", season: 1, episode: 2 }
  ];
  const screen = { ...createPlayerScreenMethods21(), episodes };
  assert.equal(screen.getNextEpisodeInSequence(episodes[0]).id, "b");
});

test("tempo de legenda ASS sobe o segundo ao arredondar (B185)", () => {
  assert.equal(formatVttTimestamp(59.9999), "00:01:00.000");
});
