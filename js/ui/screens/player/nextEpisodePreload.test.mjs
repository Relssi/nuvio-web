import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { preloadNextEpisode, shouldPreload } = await import("./nextEpisodePreload.js");

test("prepares only near the end of an episode", () => {
  assert.equal(shouldPreload(30, 1500), false);
  assert.equal(shouldPreload(100, 2700), false);
  assert.equal(shouldPreload(1000, 1500), true);
});

test("looks the next episode up once, and only for series", async () => {
  const asked = [];
  const screen = {
    params: { season: 1, itemType: "series" },
    playerMountToken: 1,
    getPlaybackCurrentSeconds: () => 1200,
    getPlaybackDurationSeconds: () => 1500,
    resolveNextEpisodeInfo: () => ({ videoId: "tt1:1:2", season: 1, episode: 2 }),
    getPlayableStreamsForVideo: async (videoId) => {
      asked.push(videoId);
      return [];
    },
    selectNextEpisodeStreamByAutoPlayPolicy: async () => null
  };
  preloadNextEpisode(screen, true);
  preloadNextEpisode(screen, true);
  preloadNextEpisode({ ...screen, params: {}, preloadedEpisodeKey: "" }, true);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(asked, ["tt1:1:2"]);
});
