import assert from "node:assert/strict";
import test from "node:test";

import { readRemoteExtras, runRemoteExtra } from "./playerRemoteOptions.js";

function fakeScreen() {
  const calls = [];
  return {
    calls,
    params: { videoId: "tt1:1:1", season: 1 },
    episodes: [
      { id: "tt1:1:1", season: 1, episode: 1, title: "Bolo" },
      { id: "tt1:1:2", season: 1, episode: 2, title: "Pão" }
    ],
    playerChapters: [
      { startMs: 0, title: "" },
      { startMs: 60000, title: "Prova" }
    ],
    getPlaybackCurrentSeconds: () => 70,
    userSeekTo: (s) => calls.push(["seek", s]),
    playNextEpisode: (o) => calls.push(["episode", o.targetVideoId])
  };
}

test("the phone gets episodes and chapters only when a sheet asks for them", () => {
  const screen = fakeScreen();
  const idle = readRemoteExtras(screen);
  assert.equal(idle.hasEpisodes, true);
  assert.equal(idle.episodes, undefined);
  const episodes = readRemoteExtras(screen, { wantOptions: true, kind: "episodes" }).episodes;
  assert.deepEqual(
    episodes.map((r) => [r.id, r.selected]),
    [
      ["episode:tt1:1:1", true],
      ["episode:tt1:1:2", false]
    ]
  );
  const chapters = readRemoteExtras(screen, { wantOptions: true, kind: "chapters" }).chapters;
  assert.equal(chapters[1].selected, true);
});

test("picking on the phone does it on the TV", () => {
  const screen = fakeScreen();
  runRemoteExtra(screen, "episode:tt1:1:2");
  runRemoteExtra(screen, "episode:tt1:1:1");
  runRemoteExtra(screen, "chapter:60000");
  assert.deepEqual(screen.calls, [
    ["episode", "tt1:1:2"],
    ["seek", 60]
  ]);
});
