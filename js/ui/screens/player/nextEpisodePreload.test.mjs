import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { preloadNextEpisode, shouldPreload, warmVideo } = await import("./nextEpisodePreload.js");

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
    // This episode's dub is still loading: only the link is looked up here.
    dubAudioLoading: {},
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

test("paused auto dub skips early preparation of the next episode's voice", async () => {
  const asked = [];
  let seconds = 10;
  const screen = {
    params: { season: 1, itemType: "series" },
    playerMountToken: 1,
    getPlaybackCurrentSeconds: () => seconds,
    getPlaybackDurationSeconds: () => 2700,
    resolveNextEpisodeInfo: () => ({ videoId: "tt1:1:2", season: 1, episode: 2 }),
    getPlayableStreamsForVideo: async (videoId) => {
      asked.push(videoId);
      return [];
    }
  };
  preloadNextEpisode(screen, true);
  assert.deepEqual(asked, []);
  seconds = 40;
  preloadNextEpisode(screen, true);
  preloadNextEpisode(screen, true);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(asked, []);
});

test("warms an HLS stream down to its first piece", async () => {
  const asked = [];
  const lists = {
    "https://t/a/master.m3u8": "#EXTM3U\r\n#EXT-X-STREAM-INF:X\r\nlow/index.m3u8\r\n",
    "https://t/a/low/index.m3u8": "#EXTM3U\n#EXTINF:6,\nseg0.ts\nseg1.ts\n"
  };
  await warmVideo("https://t/a/master.m3u8", async (url) => {
    asked.push(url);
    return { text: async () => lists[url], arrayBuffer: async () => new ArrayBuffer(0) };
  });
  assert.deepEqual(asked, [...Object.keys(lists), "https://t/a/low/seg0.ts"]);
});

test("on a TV no hidden video is opened next to the episode (B352)", async (t) => {
  let made = 0;
  globalThis.document = {
    createElement: () => {
      made += 1;
      return { load() {}, removeAttribute() {} };
    }
  };
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => delete globalThis.document);
  await warmVideo("https://example.com/e2.mkv", undefined, () => true);
  assert.equal(made, 0);
  await warmVideo("https://example.com/e2.mkv", undefined, () => false);
  assert.equal(made, 1);
});
