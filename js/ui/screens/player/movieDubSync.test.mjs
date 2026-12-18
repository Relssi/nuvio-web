import assert from "node:assert/strict";
import test from "node:test";
import {
  MovieDubSync,
  durationCompatibility,
  choosePortugueseTrack,
  planMovieAudioCorrection
} from "./movieDubSync.js";
import { movieDubEnabledFor } from "./autoDubEnabled.js";
import { findMovieDubSources } from "./playerDubAudio.js";

test("the official experiment is limited to movies, not the preview or series", () => {
  assert.equal(movieDubEnabledFor({ params: { itemType: "movie" } }), true);
  assert.equal(movieDubEnabledFor({ params: { itemType: "series", season: 1 } }), false);
  assert.equal(movieDubEnabledFor({ params: { itemType: "movie", playerPreview: true } }), false);
});

test("duration mismatch, PAL release and Portuguese audio are checked", () => {
  assert.equal(durationCompatibility(7200, (7200 * 24) / 25).compatible, true);
  assert.equal(durationCompatibility(70, 15).compatible, false);
  assert.equal(durationCompatibility(6350, 5765).compatible, false);
  assert.deepEqual(choosePortugueseTrack([{ lang: "en" }, { lang: "pt-PT" }, { lang: "pt-BR" }]), {
    index: 2,
    explicit: true
  });
  assert.equal(choosePortugueseTrack([{ lang: "en" }]).index, -1);
});

test("cached and playable Portuguese donors are selected without a second 4K stream", () => {
  const picture = { title: "Movie 2160p WEB-DL English", url: "https://example.test/pic" };
  const ready = { title: "Movie 1080p WEB-DL Dublado", url: "https://example.test/pt" };
  const heavy = { title: "Movie 2160p WEB-DL Dublado", url: "https://example.test/heavy" };
  const cached = { title: "Movie 720p Dublado", url: "https://example.test/second" };
  const unknown = { title: "Movie 720p Dual", url: "https://example.test/unknown" };
  const screen = {
    params: { playerTitle: "Movie" },
    streamCandidates: [picture, heavy, ready, cached, unknown]
  };
  assert.deepEqual(
    findMovieDubSources(screen, picture).map((source) => source.url),
    [ready.url, cached.url]
  );
});

test("the donor follows the picture and small corrections never change picture speed", () => {
  const main = { currentTime: 100, playbackRate: 1, muted: false };
  const sync = new MovieDubSync(main);
  sync.dub = { currentTime: 90, playbackRate: 1, muted: true };
  sync.graph = {};
  sync.realign(0.96, 0.8);
  assert.equal(main.currentTime, 100);
  assert.equal(main.playbackRate, 1);
  assert.equal(sync.dub.currentTime, 96.8);
  sync.nudgeOffset(0.1);
  assert.equal(main.currentTime, 100);
  assert.equal(planMovieAudioCorrection(0.09).action, "rate");
  assert.equal(planMovieAudioCorrection(1.1).action, "jump");
});

test("a donor that ends before the picture restores its own audio and signals fallback", () => {
  const main = {
    currentTime: 30,
    duration: 100,
    playbackRate: 1,
    readyState: 4,
    paused: false,
    muted: true
  };
  const sync = new MovieDubSync(main);
  sync.dub = {
    currentTime: 20,
    duration: 20,
    readyState: 4,
    paused: false,
    muted: false,
    pause() {
      this.paused = true;
    }
  };
  sync.graph = { context: { state: "running" } };
  sync.active = true;
  sync.heard = true;
  sync.tick();
  assert.equal(main.currentTime, 30);
  assert.equal(main.muted, false);
  assert.equal(sync.dub.muted, true);
  assert.equal(sync.autoStatus, "unsure");
});
