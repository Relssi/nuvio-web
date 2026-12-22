import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, unlinkSync, rmdirSync, writeFileSync, readFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { audioCodecArgs, parseAudioProbe } from "./audioProbe.mjs";
process.env.TRANSCODER_ALLOW_LOOPBACK = "1";
const { downloadArgs, prepareMedia, handle } = await import("./server.mjs");

const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
const ffprobe = process.env.FFPROBE_PATH || "ffprobe";
const available =
  spawnSync(ffmpeg, ["-version"], { stdio: "ignore" }).status === 0 &&
  spawnSync(ffprobe, ["-version"], { stdio: "ignore" }).status === 0;

function run(binary, args) {
  const result = spawnSync(binary, args, { maxBuffer: 40 * 1024 * 1024 });
  assert.equal(result.status, 0, result.stderr?.toString().slice(-1500));
  return result;
}

test(
  "synthetic Dolby 5.1 movie: ffprobe metadata, AAC output, untouched video and conversion timing",
  { skip: !available },
  async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "vip-audio-test-"));
    const input = path.join(dir, "input.mkv");
    const output = path.join(dir, "converted.mp4");
    const fragment = path.join(dir, "audio.mp4");
    try {
      run(ffmpeg, [
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=1280x720:rate=24",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:sample_rate=48000",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=660:sample_rate=48000",
        "-t",
        "12",
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-map",
        "2:a",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-g",
        "48",
        "-c:a:0",
        "aac",
        "-ac:a:0",
        "2",
        "-c:a:1",
        "eac3",
        "-ac:a:1",
        "6",
        "-metadata:s:a:0",
        "language=eng",
        "-metadata:s:a:1",
        "language=por",
        input
      ]);
      const inspect = (file) =>
        JSON.parse(
          run(ffprobe, [
            "-v",
            "error",
            "-show_streams",
            "-show_format",
            "-of",
            "json",
            file
          ]).stdout.toString()
        );
      const start = performance.now();
      const info = parseAudioProbe(inspect(input));
      const probeMs = performance.now() - start;
      assert.equal(info.selected.codec, "eac3");
      assert.equal(info.selected.channels, 6);
      const args = downloadArgs(input, {}, info);
      args[args.indexOf("error")] = "info";
      args.unshift("-benchmark");
      const conversionStart = performance.now();
      const converted = run(ffmpeg, args);
      const conversionMs = performance.now() - conversionStart;
      writeFileSync(output, converted.stdout);
      const result = parseAudioProbe(inspect(output));
      assert.equal(result.video, info.video);
      assert.deepEqual(
        result.tracks.map((track) => [track.codec, track.channels]),
        [
          ["aac", 2],
          ["aac", 2]
        ]
      );
      const videoHashes = (file) =>
        JSON.parse(
          run(ffprobe, [
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_packets",
            "-show_data_hash",
            "sha256",
            "-show_entries",
            "packet=data_hash",
            "-of",
            "json",
            file
          ]).stdout.toString()
        ).packets.map((packet) => packet.data_hash);
      assert.deepEqual(videoHashes(output), videoHashes(input));
      const bench = converted.stderr
        .toString()
        .split(/\r?\n/)
        .find((line) => /utime=.*stime=.*rtime=/.test(line));
      console.log(
        `Fixture 12s 720p: probe ${probeMs.toFixed(0)}ms; MP4 conversion ${conversionMs.toFixed(0)}ms; ${bench || ""}`
      );
      const audioStart = performance.now();
      const onlyAudio = run(ffmpeg, [
        "-benchmark",
        "-hide_banner",
        "-i",
        input,
        "-vn",
        "-map",
        "0:a:1",
        ...audioCodecArgs(info.selected),
        "-f",
        "adts",
        "pipe:1"
      ]);
      assert.ok(onlyAudio.stdout.length > 0);
      const audioBench = onlyAudio.stderr
        .toString()
        .split(/\r?\n/)
        .find((line) => /utime=.*stime=.*rtime=/.test(line));
      console.log(
        `Dolby 5.1 to AAC stereo only: ${(performance.now() - audioStart).toFixed(0)}ms; ${audioBench || ""}; ${Math.round(onlyAudio.stdout.length / 1024)} KiB audio`
      );
      const movie = readFileSync(input);
      let sourceRequests = 0;
      const server = http.createServer(async (request, response) => {
        try {
          if (request.url === "/source.mkv") {
            sourceRequests++;
            const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || "");
            const from = range ? Number(range[1]) : 0;
            const to =
              range && range[2] ? Math.min(movie.length - 1, Number(range[2])) : movie.length - 1;
            response.writeHead(range ? 206 : 200, {
              "Content-Type": "video/x-matroska",
              "Accept-Ranges": "bytes",
              "Content-Length": to - from + 1,
              ...(range ? { "Content-Range": `bytes ${from}-${to}/${movie.length}` } : {})
            });
            response.end(movie.subarray(from, to + 1));
          } else if (request.url === "/start") await prepareMedia(request, response);
          else await handle(request, response);
        } catch (error) {
          response.writeHead(500);
          response.end(String(error.message));
        }
      });
      try {
        await new Promise((resolve, reject) => {
          server.once("error", reject);
          server.listen(0, "127.0.0.1", resolve);
        });
        const base = `http://127.0.0.1:${server.address().port}`;
        const requestStart = performance.now();
        const request = () =>
          fetch(`${base}/start`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              url: `${base}/source.mkv`,
              mode: "audio",
              identity: { hash: "a".repeat(40), file: "index:1" }
            })
          }).then((response) => response.json());
        const prepared = await request();
        const prepareMs = performance.now() - requestStart;
        assert.equal(prepared.probe.selected.codec, "eac3");
        const before = sourceRequests;
        assert.equal((await request()).cached, true);
        assert.equal(sourceRequests, before);
        const manifest = await (await fetch(base + prepared.url)).text();
        const init = manifest.match(/#EXT-X-MAP:URI="([^"]+)"/)[1];
        const segment = manifest.split("\n").find((line) => line.endsWith("seg-0.m4s"));
        const firstStart = performance.now();
        const initResponse = await fetch(base + init);
        const segmentResponse = await fetch(base + segment);
        assert.equal(initResponse.status, 200);
        assert.equal(segmentResponse.status, 200);
        writeFileSync(
          fragment,
          Buffer.concat([
            Buffer.from(await initResponse.arrayBuffer()),
            Buffer.from(await segmentResponse.arrayBuffer())
          ])
        );
        const only = inspect(fragment).streams;
        assert.equal(only.length, 1);
        assert.equal(only[0].codec_type, "audio");
        assert.equal(only[0].codec_name, "aac");
        console.log(
          `HTTP probe (cold local): ${prepareMs.toFixed(0)}ms; first HLS audio fragment: ${(performance.now() - firstStart).toFixed(0)}ms`
        );
      } finally {
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
      }
    } finally {
      for (const file of [input, output, fragment]) {
        try {
          unlinkSync(file);
        } catch (_) {}
      }
      rmdirSync(dir);
    }
  }
);
