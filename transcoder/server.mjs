// Nuvio audio converter (docs/TRANSCODER.md).
//
// Browsers drop Dolby (AC-3/E-AC-3), DTS and TrueHD audio and iPhones do not
// open MKV at all. This small server takes a direct video link (TorBox, Real
// Debrid...), keeps the picture as it is (no video re-encoding) and converts
// only the selected audio to stereo AAC, delivered as fragmented MP4 HLS.
// In the web player the video remains on its original connection; MP4 video
// stream copy is used for explicit compatible downloads.
//
// - Only links signed by the Nuvio site are accepted (TRANSCODER_SECRET, the
//   same value on Render as NUVIO_TRANSCODER_SECRET).
// - Seeking: the playlist lists every 6-second segment of the movie. When a
//   segment far from the running conversion is asked for, the conversion
//   restarts from that point.
// - Links to private/local addresses are refused unless
//   TRANSCODER_ALLOW_LOOPBACK=1 (local tests only).
//
// Needs ffmpeg and ffprobe on PATH. No npm dependencies.

import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import dns from "node:dns/promises";
import net from "node:net";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseAudioProbe, probeCacheKey, createProbeCache, audioCodecArgs } from "./audioProbe.mjs";

const PORT = Number(process.env.PORT || 8090);
const SECRET = String(process.env.TRANSCODER_SECRET || crypto.randomBytes(32).toString("hex"));
const ALLOW_LOOPBACK = process.env.TRANSCODER_ALLOW_LOOPBACK === "1";
const SEGMENT_SECONDS = 6;
const MAX_SESSIONS = Number(process.env.TRANSCODER_MAX_SESSIONS || 4);
const IDLE_MS = 90_000;
const AHEAD_SEGMENTS = 3;
// Disk guard: the conversion runs at download speed, far ahead of the viewer.
// It pauses once it is MAX_AHEAD segments ahead of the last segment asked
// for (about 2 minutes) and resumes when the viewer catches up. Segments well
// behind the viewer are deleted.
const MAX_AHEAD = 20;
const RESUME_AHEAD = 10;
const KEEP_BEHIND = 5;
const CAN_PAUSE = process.platform !== "win32";
const WORK_ROOT = path.join(os.tmpdir(), "nuvio-transcoder");
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";
const cachedProbe = createProbeCache();

const mediaTickets = new Map();
const ALLOWED_HEADERS = new Set([
  "authorization",
  "cookie",
  "user-agent",
  "referer",
  "origin",
  "accept",
  "accept-language"
]);

function filterMediaHeaders(headers) {
  const accepted = {};
  for (const [name, value] of Object.entries(headers || {})) {
    const key = name.toLowerCase();
    if (ALLOWED_HEADERS.has(key) && typeof value === "string" && !/[\r\n]/.test(value))
      accepted[key] = value;
  }
  return accepted;
}

function inputHeaders(headers) {
  const lines = Object.entries(filterMediaHeaders(headers)).map(
    ([key, value]) => `${key}: ${value}\r\n`
  );
  return lines.length ? ["-headers", lines.join("")] : [];
}

function requireSecret() {
  if (!process.env.TRANSCODER_SECRET || SECRET.length < 16) {
    console.error("TRANSCODER_SECRET must be set (16+ characters).");
    process.exit(1);
  }
}

// ---- Signed links ---------------------------------------------------------
// Token = base64url(JSON {u: url, e: expiry seconds}) + "." + HMAC-SHA256.

function b64url(buffer) {
  return Buffer.from(buffer).toString("base64url");
}

export function signToken(url, secret = SECRET, ttlSeconds = 12 * 3600, options = {}) {
  const payload = b64url(
    JSON.stringify({ u: url, e: Math.floor(Date.now() / 1000) + ttlSeconds, ...options })
  );
  const mac = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${mac}`;
}

function readToken(token) {
  const [payload, mac] = String(token || "").split(".");
  if (!payload || !mac) return null;
  const expected = crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data || typeof data.u !== "string" || Number(data.e) < Date.now() / 1000) return null;
    return data;
  } catch (_) {
    return null;
  }
}

// ---- Source checks --------------------------------------------------------

function isPrivateAddress(address) {
  if (net.isIPv4(address)) {
    const [a, b] = address.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  const lower = address.toLowerCase();
  return (
    lower === "::1" ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80") ||
    lower.startsWith("::ffff:")
  );
}

async function checkSource(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch (_) {
    return "bad link";
  }
  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    parsed.username ||
    parsed.password
  )
    return "bad link";
  if (ALLOW_LOOPBACK) return "";
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  const addresses = net.isIP(host)
    ? [host]
    : (await dns.lookup(host, { all: true })).map((entry) => entry.address);
  if (!addresses.length || addresses.some(isPrivateAddress)) return "private address";
  return "";
}

// ---- Media probe ----------------------------------------------------------

function run(command, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(err.trim().split("\n").slice(-2).join(" ") || `exit ${code}`));
    });
  });
}

async function probe(url, headers) {
  try {
    if (!/\.m3u8(?:[?#]|$)/i.test(url)) {
      const range = await fetch(url, {
        headers: { ...filterMediaHeaders(headers), Range: "bytes=0-0" },
        signal: AbortSignal.timeout(4000)
      });
      const allowed =
        range.status === 206 && /bytes\s+0-0\//i.test(range.headers.get("content-range") || "");
      const adaptive = /mpegurl/i.test(range.headers.get("content-type") || "");
      await range.body?.cancel();
      if (!allowed && !adaptive)
        return { ...parseAudioProbe(), status: "probe_failed", reason: "range_unavailable" };
    }
    // HTTP seeking lets ffprobe read the container headers and the MP4 index at
    // the tail without downloading the picture or audio payload in full.
    const out = await run(
      FFPROBE,
      [
        "-v",
        "error",
        "-rw_timeout",
        "5000000",
        "-probesize",
        "4194304",
        "-analyzeduration",
        "3000000",
        "-max_probe_packets",
        "512",
        ...inputHeaders(headers),
        "-show_entries",
        "format=duration:stream=index,codec_type,codec_name,profile,channels,start_time:stream_tags=language,title:stream_disposition=default,comment",
        "-of",
        "json",
        url
      ],
      10_000
    );
    const result = parseAudioProbe(JSON.parse(out));
    if (!result.video) return { ...result, status: "probe_failed" };
    return result;
  } catch (_) {
    return { ...parseAudioProbe(), status: "probe_failed" };
  }
}

export function downloadArgs(url, headers, info = {}) {
  const tracks = info.tracks || [];
  const audioArgs = tracks.length
    ? tracks.flatMap((track, index) => audioCodecArgs(track, `a:${index}`))
    : audioCodecArgs(null);
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    ...inputHeaders(headers),
    "-i",
    url,
    "-map",
    "0:v:0",
    "-map",
    "0:a?",
    "-c:v",
    "copy",
    ...audioArgs,
    "-movflags",
    "+frag_keyframe+empty_moov+default_base_moof",
    ...(info.video === "hevc" ? ["-tag:v", "hvc1"] : []),
    "-f",
    "mp4",
    "pipe:1"
  ];
}

let activeDownloads = 0;
async function sendDownload(response, url, filename, headers, info) {
  if (activeDownloads + sessions.size + pendingSessions.size >= MAX_SESSIONS)
    return send(response, 503, "Conversor ocupado");
  activeDownloads += 1;
  const child = spawn(FFMPEG, downloadArgs(url, headers, info), {
    stdio: ["ignore", "pipe", "ignore"]
  });
  const close = () => {
    if (child.exitCode === null) child.kill("SIGKILL");
  };
  response.once("close", close);
  let started = false;
  child.stdout.on("data", (chunk) => {
    if (!started) {
      started = true;
      const safe = String(filename || "video.mp4").replace(/[\r\n]/g, "");
      response.writeHead(200, {
        "Content-Type": "video/mp4",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(safe)}`,
        "Cache-Control": "no-store"
      });
    }
    if (!response.write(chunk)) child.stdout.pause();
  });
  response.on("drain", () => child.stdout.resume());
  child.on("error", () => {
    if (!started) send(response, 503, "Conversor indisponível");
    else response.destroy();
  });
  child.on("close", (code) => {
    activeDownloads -= 1;
    response.removeListener("close", close);
    if (response.destroyed || response.writableEnded) return;
    if (code === 0 && started) response.end();
    else if (!started) send(response, 502, "Não foi possível converter o vídeo");
    else response.destroy();
  });
}

// ---- Sessions -------------------------------------------------------------
// One session per signed link. A session runs at most one ffmpeg job, which
// writes seg-N.ts files into the session folder.

const sessions = new Map();
const pendingSessions = new Map();

function sessionKey(url, headers, selected, audioOnly) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify([url, headers || {}, selected?.audioIndex, audioOnly]))
    .digest("hex")
    .slice(0, 24);
}

async function getSession(url, headers, info, requestedTrack, audioOnly = false) {
  const selected =
    info.tracks?.find((track) => track.audioIndex === requestedTrack) || info.selected;
  const key = sessionKey(url, headers, selected, audioOnly);
  let session = sessions.get(key);
  if (session) {
    session.lastUsed = Date.now();
    return session;
  }
  if (pendingSessions.has(key)) return pendingSessions.get(key);
  if (sessions.size + pendingSessions.size + activeDownloads >= MAX_SESSIONS) {
    const oldest = [...sessions.values()].sort((a, b) => a.lastUsed - b.lastUsed)[0];
    if (oldest && Date.now() - oldest.lastUsed > 15_000) await closeSession(oldest);
    else throw Object.assign(new Error("busy"), { status: 503 });
  }
  if (pendingSessions.has(key)) return pendingSessions.get(key);
  if (sessions.has(key)) return sessions.get(key);
  const pending = (async () => {
    await fsp.mkdir(WORK_ROOT, { recursive: true });
    const dir = await fsp.mkdtemp(path.join(WORK_ROOT, `${key}-`));
    session = {
      key,
      url,
      headers,
      dir,
      info,
      selected,
      audioOnly,
      segmentSeconds: audioOnly ? 2 : SEGMENT_SECONDS,
      job: null,
      lastUsed: Date.now(),
      lastRequested: 0
    };
    sessions.set(key, session);
    console.log(`[session ${key}] ${info.video}/${info.audio} ${Math.round(info.duration)}s`);
    return session;
  })();
  pendingSessions.set(key, pending);
  try {
    return await pending;
  } finally {
    pendingSessions.delete(key);
  }
}

async function closeSession(session) {
  stopJob(session);
  sessions.delete(session.key);
  if (path.dirname(path.resolve(session.dir)) === path.resolve(WORK_ROOT)) {
    await fsp.rm(session.dir, { recursive: true, force: true }).catch(() => {});
  }
}

function stopJob(session) {
  const child = session.job?.child;
  if (child && child.exitCode === null) {
    if (session.job.paused) child.kill("SIGCONT");
    child.kill("SIGKILL");
  }
  session.job = null;
}

function pauseJob(job, paused) {
  if (!CAN_PAUSE || !job || job.done || job.paused === paused) return;
  try {
    job.child.kill(paused ? "SIGSTOP" : "SIGCONT");
    job.paused = paused;
  } catch (_) {
    // The process already ended.
  }
}

async function tidySession(session) {
  const produced = producedUpTo(session);
  const ahead = produced - session.lastRequested;
  if (ahead >= MAX_AHEAD) pauseJob(session.job, true);
  else if (ahead <= RESUME_AHEAD) pauseJob(session.job, false);
  const names = await fsp.readdir(session.dir).catch(() => []);
  for (const name of names) {
    const match = name.match(/^seg-(\d+)\.m4s$/);
    if (match && Number(match[1]) < session.lastRequested - KEEP_BEHIND) {
      await fsp.rm(path.join(session.dir, name), { force: true }).catch(() => {});
    }
  }
}

function segmentPath(session, index) {
  return path.join(session.dir, `seg-${index}.m4s`);
}

function startJob(session, startIndex) {
  stopJob(session);
  const startSeconds = startIndex * session.segmentSeconds;
  const args = [
    "-hide_banner",
    "-loglevel",
    "error",
    "-reconnect",
    "1",
    "-reconnect_streamed",
    "1",
    "-reconnect_delay_max",
    "5",
    "-ss",
    String(startSeconds),
    ...inputHeaders(session.headers),
    "-i",
    session.url,
    "-copyts",
    ...(session.audioOnly ? ["-vn", "-sn", "-dn"] : ["-map", "0:v:0", "-c:v", "copy"]),
    "-map",
    `0:a:${session.selected?.audioIndex ?? 0}?`,
    ...audioCodecArgs(session.selected),
    "-f",
    "hls",
    "-hls_time",
    String(session.segmentSeconds),
    ...(!session.audioOnly && session.info.video === "hevc" ? ["-tag:v", "hvc1"] : []),
    "-hls_segment_type",
    "fmp4",
    "-hls_fmp4_init_filename",
    "init.mp4",
    "-start_number",
    String(startIndex),
    "-hls_segment_filename",
    "seg-%d.m4s",
    "-hls_flags",
    "temp_file",
    "-hls_playlist_type",
    "event",
    "job.m3u8"
  ];
  // Run inside the session folder so relative segment names land there.
  const child = spawn(FFMPEG, args, { cwd: session.dir, stdio: ["ignore", "ignore", "pipe"] });
  const job = { child, startIndex, highest: startIndex - 1, error: "" };
  child.stderr.on("data", (chunk) => (job.error = String(chunk).trim().slice(-300)));
  child.on("close", (code) => {
    job.done = true;
    if (code && job.error) console.warn(`[session ${session.key}] ffmpeg failed`);
  });
  child.on("error", () => {
    job.done = true;
    job.error = "Conversor indisponível";
  });
  session.job = job;
  console.log(`[session ${session.key}] converting from ${startSeconds}s`);
  return job;
}

// Highest segment already written by the running job (it writes in order).
function producedUpTo(session) {
  const job = session.job;
  if (!job) return -1;
  let index = job.highest;
  while (fs.existsSync(segmentPath(session, index + 1))) index += 1;
  job.highest = index;
  return index;
}

async function waitForFile(file, job, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(file)) return true;
    if (job?.done) return fs.existsSync(file);
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return false;
}

async function ensureSegment(session, index) {
  session.lastRequested = index;
  pauseJob(session.job, false);
  const file = segmentPath(session, index);
  if (fs.existsSync(file)) return file;
  const job = session.job;
  const produced = producedUpTo(session);
  const jobCovers =
    job && !job.done && index >= job.startIndex && index <= produced + AHEAD_SEGMENTS + 1;
  const activeJob = jobCovers ? job : startJob(session, index);
  return (await waitForFile(file, activeJob, 60_000)) ? file : null;
}

function playlist(session, token) {
  const count = Math.ceil(session.info.duration / session.segmentSeconds);
  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    `#EXT-X-TARGETDURATION:${session.segmentSeconds + 4}`,
    "#EXT-X-MEDIA-SEQUENCE:0",
    "#EXT-X-PLAYLIST-TYPE:VOD",
    "#EXT-X-INDEPENDENT-SEGMENTS",
    `#EXT-X-MAP:URI="/t/${token}/init.mp4"`
  ];
  for (let i = 0; i < count; i += 1) {
    const length = Math.min(
      session.segmentSeconds,
      session.info.duration - i * session.segmentSeconds
    );
    lines.push(`#EXTINF:${length.toFixed(3)},`, `/t/${token}/seg-${i}.m4s`);
  }
  lines.push("#EXT-X-ENDLIST", "");
  return lines.join("\n");
}

// ---- HTTP -----------------------------------------------------------------

function send(response, status, body, type = "text/plain; charset=utf-8") {
  response.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*"
  });
  response.end(body);
}

async function sendFile(response, file, type) {
  const data = await fsp.readFile(file);
  response.writeHead(200, {
    "Content-Type": type,
    "Content-Length": data.length,
    "Cache-Control": "private, max-age=3600",
    "Access-Control-Allow-Origin": "*"
  });
  response.end(data);
}

export async function handle(request, response) {
  const { pathname } = new URL(request.url, "http://local");
  if (request.method === "OPTIONS") return send(response, 204, "");
  if (pathname === "/healthz") return send(response, 200, "ok");
  const match = pathname.match(
    /^\/t\/([A-Za-z0-9_.-]+)\/(master\.m3u8|seg-(\d+)\.m4s|download\.mp4|init\.mp4)$/
  );
  if (!match || request.method !== "GET") return send(response, 404, "not found");
  const [, token, file, segment] = match;
  const data = readToken(token);
  if (!data) return send(response, 403, "invalid link");
  const url = data.u;
  const ticket = data.ticketId ? mediaTickets.get(data.ticketId) : null;
  const headers = ticket?.headers;
  if (data.ticketId && !ticket) return send(response, 403, "Link expirado");
  const problem = await checkSource(url);
  if (problem) return send(response, 403, problem);
  const info =
    ticket?.info ||
    (await cachedProbe(data.probeKey || probeCacheKey(url, {}, headers), () => probe(url, headers)))
      .info;
  if (file === "download.mp4" && data.mode === "download")
    return sendDownload(response, url, data.filename, headers, info);
  if (file === "download.mp4" || data.mode === "download")
    return send(response, 403, "invalid link");
  const session = await getSession(url, headers, info, data.audioIndex, data.mode === "audio");

  if (file === "master.m3u8") {
    if (session.info.duration)
      return send(response, 200, playlist(session, token), "application/vnd.apple.mpegurl");
    const job = session.job || startJob(session, 0);
    const manifest = path.join(session.dir, "job.m3u8");
    if (!(await waitForFile(manifest, job, 25_000)))
      return send(response, 504, "O servidor não conseguiu abrir o vídeo");
    const actual = await fsp.readFile(manifest, "utf8");
    return send(
      response,
      200,
      actual
        .replace(/^seg-(\d+)\.m4s$/gm, `/t/${token}/seg-$1.m4s`)
        .replace('URI="init.mp4"', `URI="/t/${token}/init.mp4"`),
      "application/vnd.apple.mpegurl"
    );
  }
  if (file === "init.mp4") {
    const job = session.job || startJob(session, 0);
    const init = path.join(session.dir, file);
    // FFmpeg creates init.mp4 before filling it. The first completed fragment
    // proves the initialization segment has been fully written.
    if (
      !(await waitForFile(segmentPath(session, job.startIndex), job, 25_000)) ||
      !(await waitForFile(init, job, 1000))
    )
      return send(response, 504, "O servidor não conseguiu abrir o áudio");
    return sendFile(response, init, session.audioOnly ? "audio/mp4" : "video/mp4");
  }
  const index = Number(segment);
  if (session.info.duration && index * session.segmentSeconds >= session.info.duration)
    return send(response, 404, "past the end");
  const segmentFile = await ensureSegment(session, index);
  if (!segmentFile) return send(response, 504, "Segmento ainda indisponível");
  return sendFile(response, segmentFile, "video/iso.segment");
}

export async function prepareMedia(request, response) {
  if (request.method !== "POST") return send(response, 405, "Method not allowed");
  let text = "";
  for await (const chunk of request) {
    text += chunk;
    if (text.length > 32000) return send(response, 413, "Request too large");
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch (_) {
    return send(response, 400, "Invalid JSON");
  }
  const url = String(body?.url || "");
  if (await checkSource(url)) return send(response, 403, "Fonte inválida");
  const mode = body.mode === "download" ? "download" : "audio";
  const filename = String(body.filename || "Vídeo").replace(/\.[a-z0-9]{2,5}$/i, "") + ".mp4";
  const headers = filterMediaHeaders(body.headers);
  const key = probeCacheKey(url, body.identity, headers);
  const { info, cached } = await cachedProbe(key, () => probe(url, headers));
  if (body.mode === "probe")
    return send(response, 200, JSON.stringify({ probe: info, cached }), "application/json");
  const options = { mode, filename, probeKey: key };
  if (Number.isInteger(body.audioIndex)) options.audioIndex = body.audioIndex;
  const ticketId = crypto.randomUUID();
  mediaTickets.set(ticketId, { info, headers, expires: Date.now() + 12 * 3600 * 1000 });
  while (mediaTickets.size > 1000) mediaTickets.delete(mediaTickets.keys().next().value);
  options.ticketId = ticketId;
  const token = signToken(url, SECRET, 12 * 3600, options);
  return send(
    response,
    200,
    JSON.stringify({
      url: `/t/${token}/${mode === "download" ? "download.mp4" : "master.m3u8"}`,
      probe: info,
      cached
    }),
    "application/json"
  );
}

// Drop sessions nobody asked for in a while (viewer closed the movie) and
// keep running conversions within the disk guard.
setInterval(() => {
  for (const [id, entry] of mediaTickets) {
    if (entry.expires < Date.now()) mediaTickets.delete(id);
  }
  for (const session of sessions.values()) {
    if (Date.now() - session.lastUsed > IDLE_MS) {
      console.log(`[session ${session.key}] idle, closing`);
      void closeSession(session);
    } else {
      void tidySession(session);
    }
  }
}, 2_000).unref();

const isMain =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  requireSecret();
  await fsp.mkdir(WORK_ROOT, { recursive: true });
  http
    .createServer((request, response) => {
      handle(request, response).catch((error) => {
        console.warn(`request failed: ${error.message}`);
        if (!response.headersSent)
          send(response, error.status || 500, error.status ? error.message : "error");
        else response.destroy();
      });
    })
    .listen(PORT, () => console.log(`Nuvio audio converter on port ${PORT}`));
}
