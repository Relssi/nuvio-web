import test from "node:test";
import assert from "node:assert/strict";
import { playingMetadata } from "./playingMetadata.js";

test("rebuilds the current video without sharing stream URLs or credentials", () => {
  const params = {
    itemId: "tt1",
    videoId: "tt1:1:2",
    playerTitle: "Série",
    season: 1,
    episode: 2,
    streamUrl: "https://secret",
    streamHeaders: { Authorization: "secret" },
    streamCandidates: [{ url: "secret" }]
  };
  const now = playingMetadata(params);
  assert.equal(now.videoId, "tt1:1:2");
  assert.equal(now.playerTitle, "Série");
  assert.equal(now.episode, 2);
  assert.doesNotMatch(JSON.stringify(now), /secret|streamUrl|streamHeaders|streamCandidates/);
});

test("does not reuse metadata from another episode", () => {
  const previous = {
    itemId: "tt1",
    videoId: "tt1:1:1",
    playerTitle: "old",
    playerEpisodeTitle: "old episode"
  };
  const now = playingMetadata({ itemId: "tt1", videoId: "tt1:1:2", playerTitle: "new" }, previous);
  assert.equal(now.playerTitle, "new");
  assert.equal(now.playerEpisodeTitle, "");
  assert.equal(playingMetadata({}, null), null);
});
