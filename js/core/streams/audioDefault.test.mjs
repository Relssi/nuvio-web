import test from "node:test";
import assert from "node:assert/strict";
import { audioSettings, isAnimeTitle, setAnimeContext } from "./audioDefault.js";

test("recognises anime, and not other animation", () => {
  assert.equal(isAnimeTitle({ genres: ["Animation"], country: "Japan" }), true);
  assert.equal(isAnimeTitle({ genre: ["Anime"] }), true);
  assert.equal(isAnimeTitle({}, { itemId: "kitsu:123" }), true);
  assert.equal(isAnimeTitle({ genres: ["Animation"], country: "United States" }), false);
  assert.equal(isAnimeTitle({ genres: ["Drama"], country: "Japan" }), false);
});

test("on the website dubbing is the default, except for anime", () => {
  const synced = { preferredAudioLanguage: "system" };
  setAnimeContext(false);
  assert.equal(audioSettings(synced, true).preferredAudioLanguage, "pt-br");
  setAnimeContext(true);
  assert.equal(audioSettings(synced, true).preferredAudioLanguage, "original");
  assert.equal(audioSettings(synced, false), synced);
  setAnimeContext(false);
});
