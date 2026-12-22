import assert from "node:assert/strict";
import test from "node:test";
import { parseAudioProbe, probeCacheKey, createProbeCache, audioCodecArgs } from "./audioProbe.mjs";

const audio = (index, codec_name, language, channels = 6, title = "") => ({
  index,
  codec_type: "audio",
  codec_name,
  channels,
  tags: { language, title }
});

test("ffprobe tags choose a Brazilian track over Portuguese generic or English", () => {
  const info = parseAudioProbe({
    streams: [audio(1, "aac", "eng"), audio(2, "ac3", "por"), audio(3, "eac3", "pt-BR")]
  });
  assert.equal(info.status, "tagged_brazilian");
  assert.equal(info.selected.index, 3);
  assert.equal(info.selected.audioIndex, 2);
  assert.equal(info.selected.codec, "eac3");
  assert.equal(info.languageVerified, false);
  assert.equal(info.tracks.length, 3);
});

test("unlabelled or conflicting language is unverified, not claimed as a dub", () => {
  const info = parseAudioProbe({
    streams: [audio(1, "aac", "eng"), audio(2, "ac3", "und"), audio(3, "eac3", "por", 6, "English")]
  });
  assert.equal(info.status, "unverified");
  assert.equal(info.selected.language, "eng");
  assert.equal(info.tracks[2].conflict, true);
  assert.equal(parseAudioProbe({ streams: [audio(1, "aac", "eng")] }).status, "no_portuguese_tag");
});

test("a generic Portuguese tag confirms only the label, not the regional accent", () => {
  const info = parseAudioProbe({ streams: [audio(1, "ac3", "por")] });
  assert.equal(info.status, "tagged_portuguese");
  assert.equal(info.selected.brazilian, false);
  assert.equal(info.languageVerified, false);
});

test("probe cache uses hash and file, deduplicates concurrent probes and never shares different episodes", async () => {
  const hash = "a".repeat(40);
  const first = probeCacheKey("https://example.test/file?token=a", { hash, file: "index:0" });
  const renewed = probeCacheKey("https://example.test/file?token=b", { hash, file: "index:0" });
  const second = probeCacheKey("https://example.test/file?token=b", { hash, file: "index:1" });
  assert.equal(first, renewed);
  assert.notEqual(first, second);
  assert.notEqual(
    probeCacheKey("https://example.test/a", { hash }),
    probeCacheKey("https://example.test/b", { hash })
  );
  const cache = createProbeCache();
  let count = 0;
  await Promise.all([
    cache(first, async () => {
      count++;
      return { status: "tagged_portuguese" };
    }),
    cache(renewed, async () => {
      count++;
    })
  ]);
  assert.equal(count, 1);
});

test("AAC-LC stereo passes through and Dolby is encoded in AAC-LC stereo", () => {
  assert.deepEqual(audioCodecArgs({ codec: "aac", profile: "LC", channels: 2 }), ["-c:a", "copy"]);
  assert.deepEqual(audioCodecArgs({ codec: "eac3", channels: 6 }), [
    "-c:a",
    "aac",
    "-profile:a",
    "aac_low",
    "-ac:a",
    "2",
    "-b:a",
    "192k"
  ]);
});
