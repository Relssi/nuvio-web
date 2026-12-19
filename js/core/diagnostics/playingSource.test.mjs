import test from "node:test";
import assert from "node:assert/strict";
import { describePlayingSource, getPlayingSource, setPlayingSource } from "./playingSource.js";

test("B263: the playing source is told without the link's token", () => {
  const text = describePlayingSource(
    {
      addonName: "Meteor",
      quality: "1080p",
      title: "Filme.2024.1080p.HEVC.mkv\n👤 12",
      url: "https://cdn.example.com/hls/abc?token=SECRET"
    },
    "hls.js"
  );
  assert.equal(text, "Meteor · 1080p · Filme.2024.1080p.HEVC.mkv · cdn.example.com · hls.js");
  assert.ok(!text.includes("SECRET"));
});

test("B263: the last source set is the one read", () => {
  setPlayingSource({ addonName: "SELection", title: "a.mkv" }, "hls.js");
  assert.match(getPlayingSource(), /SELection/);
  setPlayingSource(null);
  assert.equal(getPlayingSource(), "");
});
