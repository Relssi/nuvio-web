import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDownloadSize, pickLightDownload } from "./lightDownload.js";

const GB = 1024 ** 3;
const file = (title, gb) => ({ title, behaviorHints: { videoSize: gb * GB, filename: title } });

const heavy = file("Filme 2160p Dublado.mkv", 20);
const big = file("Filme 1080p Dublado.mkv", 8);
const light = file("Filme 720p Dublado.mkv", 1.2);
const mp4 = file("Filme 1080p Dublado.mp4", 2);
const english = file("Movie 720p.mp4", 0.9);
const cam = file("Filme 720p Dublado HDCAM.mp4", 0.8);
const sample = file("Filme 1080p Dublado sample.mkv", 0.05);

test("picks a light mp4 with the same sound", () => {
  assert.equal(pickLightDownload([heavy, big, light, mp4, english, cam, sample], heavy), mp4);
});

test("takes the smallest when the mp4 is much larger", () => {
  assert.equal(pickLightDownload([big, light, file("Filme 1080p Dublado.mp4", 6)], big), light);
});

test("keeps the playing source when nothing is lighter", () => {
  assert.equal(pickLightDownload([big, light], light), null);
  assert.equal(pickLightDownload([heavy, english], heavy), null);
});

test("avoids remux, lossless sound and HDR when a plain release exists", () => {
  const remux = file("Filme 1080p Dublado REMUX TrueHD.mkv", 1.1);
  const hdr = file("Filme 1080p Dublado HDR10.mkv", 1.0);
  const plain = file("Filme 1080p Dublado.mkv", 1.4);
  assert.equal(pickLightDownload([heavy, remux, hdr, plain], heavy), plain);
  // Only heavy ones left: still returns the smallest.
  assert.equal(pickLightDownload([heavy, remux, hdr], heavy), hdr);
});

test("prefers a modern codec when it costs little extra", () => {
  const x264 = file("Filme 1080p Dublado x264.mkv", 2.0);
  const x265 = file("Filme 1080p Dublado x265 HEVC.mkv", 2.3);
  const huge265 = file("Filme 1080p Dublado x265.mkv", 3.5);
  assert.equal(pickLightDownload([heavy, x264, x265, huge265], heavy), x265);
  const hevcMp4 = file("Filme 1080p Dublado HEVC.mp4", 2.6);
  assert.equal(pickLightDownload([heavy, x264, x265, hevcMp4], heavy), hevcMp4);
  assert.equal(pickLightDownload([heavy, x264, huge265], heavy), x264);
});

test("shows the size in Portuguese", () => {
  assert.equal(formatDownloadSize(1.5 * GB), "1,5 GB");
  assert.equal(formatDownloadSize(700 * 1024 ** 2), "700 MB");
  assert.equal(formatDownloadSize(0), "");
});
