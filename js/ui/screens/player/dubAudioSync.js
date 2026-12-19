import { logProblem } from "../../../core/diagnostics/problemLog.js";
import { judgeDubEstimate } from "./dubOffsetMemory.js";
import { followVolume, soundOutput } from "./soundLeveler.js";
import { requestDubOffset } from "./remuxDubClient.js";
import { takePreparedDub } from "./dubPrepared.js";
// Dubbed audio from another source (B37, beta, browser only).
//
// The main <video> keeps playing the best picture; a hidden second <video>
// plays the dubbed source (converted by TorBox at a low resolution) and only
// its sound is heard. They are kept in line as
//   dubTime = mainTime * ratio + offset
// - ratio corrects the common speed difference between releases (a 25 fps
//   dub against a 23.976 fps movie): the ratio of the two durations when
//   they differ by 0.4%-6%, otherwise 1.
// - offset is found automatically (B39, dubOffsetEstimator.js) by comparing
//   the loudness of both soundtracks, and refined every few seconds; the
//   -0.5 s / +0.5 s buttons switch to manual fine-tuning.
// The dubbed sound always plays at a constant speed so it never stutters
// (B39): small drifts are corrected by speeding the picture up or down by at
// most 3% (invisible), big ones (a stall, a new offset) by moving the
// picture. The viewer seeking the movie moves the dub. Before the sound
// switches, ~15 s of the dub is loaded while the original sound keeps playing.

import { loadStreamingLibs } from "../../../runtime/loadStreamingLibs.js";
import { COMMON_SPEED_RATIOS, estimateDubAlignment } from "./dubOffsetEstimator.js";

// Movies this module silenced itself (B258): after a reload that mute must not
// be mistaken for the person's own choice.
export const mutedByDub = new WeakSet();

function muteForDub(main) {
  if (!main) return;
  mutedByDub.add(main);
  main.muted = true;
}

const TICK_MS = 250;
const SAMPLE_MS = 50;
const ESTIMATE_EVERY_MS = 5000;
// Until the first match, check more often (B81). The amount of sound listened
// to stays the same: less of it gave more false matches.
const SEARCHING_EVERY_MS = 3000;
const MIN_ANALYSIS_S = 20;
const ANALYSIS_WINDOW_S = 45;
const PRELOAD_AHEAD_S = 6;
// With the delay already known there is nothing to listen for first (B207).
const KNOWN_PRELOAD_AHEAD_S = 2;
const METADATA_TIMEOUT_MS = 30000;
const PRELOAD_TIMEOUT_MS = 25000;
const JUMP_THRESHOLD_S = 1;
// B298: a voice 0.1 s late is seen on the lips; the picture is nudged from
// 0.07 s (it was 0.12 s) until the voice is within 0.025 s.
const START_NUDGE_S = 0.07;
const STOP_NUDGE_S = 0.025;
const MAX_NUDGE = 0.03;
const RATE_CHANGE_GAP_MS = 1000;
const SETTLE_AFTER_JUMP_MS = 2000;
const WIDE_SEARCH_S = 20;
const DRIFT_SMOOTHING = 0.3;
// The dub is only heard once it is in sync (B87); until then the original
// sound plays. Sync lost for this many checks in a row: back to the original
// sound while it searches again. Listened this long without a match: give up.
const LOST_AFTER_MISSES = 6;
const GIVE_UP_AFTER_MS = 75000;
const HEAR_WHEN_DRIFT_BELOW_S = 0.15;
// The dub stopped loading while the movie plays: the original sound comes back
// after the first, the dub is given up after the second.
const STARVED_QUIET_MS = 4000;
const STARVED_GIVE_UP_MS = 30000;
// The server's aligned dub stopped loading this long: the original sound back (B304).
const ALIGNED_HOLD_AFTER_MS = 1500;
// B305: how far ahead of the picture the paused dub waits (grows when the
// phone was slower to load it than that), and the look after a start.
const ALIGNED_FIRST_LEAD_S = 1;
const ALIGNED_MAX_LEAD_S = 6;
const ALIGNED_SETTLE_MS = 700;
const ALIGNED_FIRST_LATENCY_S = 0.15;
// After a stall the late dub is moved to the picture this many times before
// falling back to moving the picture.
const MAX_DUB_CATCH_UPS = 3;

// What to do about the (averaged) drift, seen from the dub (positive = the
// dub is ahead of the picture): "jump", change the picture "rate", or "none".
// The returned rate is a factor for the picture: > 1 lets it catch up.
export function planDubCorrection({
  drift = 0,
  currentFactor = 1,
  msSinceRateChange = Infinity,
  nudging = false
} = {}) {
  const size = Math.abs(drift);
  if (size > JUMP_THRESHOLD_S) return { action: "jump" };
  if (msSinceRateChange < RATE_CHANGE_GAP_MS) return { action: "none" };
  if (size < STOP_NUDGE_S || (!nudging && size < START_NUDGE_S)) {
    return Math.abs(currentFactor - 1) > 0.0005
      ? { action: "rate", factor: 1, nudging: false }
      : { action: "none" };
  }
  const factor = 1 + Math.max(-MAX_NUDGE, Math.min(MAX_NUDGE, drift * 0.25));
  return Math.abs(currentFactor - factor) > 0.004
    ? { action: "rate", factor, nudging: true }
    : { action: "none" };
}

// Loading progress (B41): 40% when the stream is open, 100% when ~15 s of
// the dub is loaded. Time left = what is missing / loading speed (seconds of
// dub per second), never beyond the 25 s limit; null while unknown.
export function preloadProgress({ ahead = 0, speed = null, msLeft = PRELOAD_TIMEOUT_MS } = {}) {
  const share = Math.max(0, Math.min(1, Number(ahead) / PRELOAD_AHEAD_S));
  const percent = Math.round(40 + 60 * share);
  const missing = Math.max(0, PRELOAD_AHEAD_S - Number(ahead));
  const limit = Math.max(0, Number(msLeft) / 1000);
  let etaSeconds = null;
  if (missing <= 0) etaSeconds = 0;
  else if (Number(speed) > 0.05) etaSeconds = Math.ceil(Math.min(limit, missing / Number(speed)));
  return { percent, etaSeconds };
}

// Speed guess from the two durations (B42): only when the difference is
// exactly a known frame-rate change (25 / 24 / 23.976 fps, within 0.15%).
// A different cut (longer credits, an extra scene) also changes the duration
// and must not be read as a speed change.
export function durationRatio(mainDuration, dubDuration) {
  const main = Number(mainDuration);
  const dub = Number(dubDuration);
  if (!(main > 0) || !(dub > 0) || !Number.isFinite(main) || !Number.isFinite(dub)) return 1;
  const ratio = dub / main;
  const known = COMMON_SPEED_RATIOS.find((candidate) => Math.abs(ratio / candidate - 1) < 0.0015);
  return known || 1;
}

// Is the dub the same movie at all (B43)? Its duration, at one of the
// known frame-rate speeds, must be within 3 min (or 3%) of the movie. An
// addon can list another film under this title (Wicker: "A Ladra Solitaria",
// 96 min against 106 min), and no offset can sync that.
export function dubDurationMatches(mainDuration, dubDuration) {
  const main = Number(mainDuration);
  const dub = Number(dubDuration);
  if (!(main > 0) || !(dub > 0) || !Number.isFinite(main) || !Number.isFinite(dub)) return true;
  const tolerance = Math.max(180, main * 0.03);
  return [1, ...COMMON_SPEED_RATIOS].some((ratio) => Math.abs(dub / ratio - main) <= tolerance);
}

export class DubDurationMismatch extends Error {
  constructor(mainDuration, dubDuration) {
    super("dub duration mismatch");
    this.code = "duration-mismatch";
    this.mainDuration = mainDuration;
    this.dubDuration = dubDuration;
  }
}

// Waits for the dubbed source to answer. A fatal error from hls.js ends the
// wait at once (after two retries), instead of sitting at 35% (B75).
export function waitForDubMetadata(video, hls, Hls, timeoutMs) {
  return new Promise((resolve, reject) => {
    if (Number(video?.readyState) >= 1 && Number(video?.duration) > 0) {
      resolve();
      return;
    }
    let retries = 0;
    const finish = (error) => {
      clearTimeout(timer);
      video.removeEventListener("loadedmetadata", onLoaded);
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("canplay", onLoaded);
      video.removeEventListener("error", onVideoError);
      if (error) reject(error);
      else resolve();
    };
    const onLoaded = () => finish();
    const onVideoError = () => {
      const code = video?.error?.code;
      const detail = String(video?.error?.message || "").trim();
      finish(
        new Error(
          code ? `dub video error (${code}${detail ? `: ${detail}` : ""})` : "dub video error"
        )
      );
    };
    const timer = setTimeout(() => finish(new Error("timeout")), timeoutMs);
    video.addEventListener("loadedmetadata", onLoaded);
    video.addEventListener("loadeddata", onLoaded);
    video.addEventListener("canplay", onLoaded);
    video.addEventListener("error", onVideoError);
    hls?.on?.(Hls?.Events?.ERROR, (_, data) => {
      if (!data?.fatal) return;
      if (retries < 2) {
        retries += 1;
        // TorBox may still be preparing the converted stream.
        setTimeout(() => {
          if (data.type === Hls.ErrorTypes?.MEDIA_ERROR) hls.recoverMediaError?.();
          else hls.loadSource?.(hls.url);
        }, 2000);
        return;
      }
      finish(new Error(`dub stream error: ${data.details || data.type}`));
    });
  });
}

// Chrome counts the sound it decoded; Safari lists the sound tracks it can
// play. A streamed playlist may list none while it plays fine, so only a file
// is judged by its tracks (B211).
export function hasNoSound(media) {
  if (typeof media?.webkitAudioDecodedByteCount === "number")
    return media.webkitAudioDecodedByteCount === 0;
  const src = String(media?.currentSrc || media?.src || "");
  if (!/^https?:/i.test(src) || /m3u8|\/hls\b|request_hls/i.test(src)) return false;
  return media.audioTracks?.length === 0;
}

// Where the element's sound ends for now: for the server's aligned dub, what it
// has made so far (B304). Infinity when the element does not say.
function availableEnd(media) {
  const ranges = media?.seekable?.length ? media.seekable : media?.buffered;
  if (!ranges?.length) return Infinity;
  const end = Number(ranges.end(ranges.length - 1));
  return Number.isFinite(end) ? end : Infinity;
}

function bufferedAhead(media) {
  const now = Number(media?.currentTime || 0);
  const ranges = media?.buffered;
  if (!ranges) return 0;
  for (let i = 0; i < ranges.length; i += 1) {
    if (ranges.start(i) <= now + 0.25 && ranges.end(i) >= now) return ranges.end(i) - now;
  }
  return 0;
}

// One audio engine and one source per <video> for the whole page: a media
// element can be attached to the engine only once.
let sharedContext = null;
const mediaSources = new WeakMap();

export function getDubAudioContext() {
  if (!sharedContext) {
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    sharedContext = AudioContextClass ? new AudioContextClass() : null;
    if (sharedContext) installContextKeeper(sharedContext);
  }
  return sharedContext;
}

// A movie whose sound goes through the audio engine FREEZES while the engine
// is suspended (the picture follows the audio clock), and pressing play does
// not help (B40). The browser may suspend it (no tap yet, phone call, ...),
// so any tap, click or key wakes it up again.
function installContextKeeper(context) {
  const wake = () => {
    if (context.state !== "running" && context.state !== "closed") {
      void Promise.resolve(context.resume?.()).catch(() => {});
    }
  };
  for (const type of ["pointerdown", "touchend", "keydown", "click"]) {
    document.addEventListener(type, wake, { capture: true, passive: true });
  }
}

async function ensureRunning(context, timeoutMs = 1200) {
  if (!context) return false;
  if (context.state === "running") return true;
  try {
    await Promise.race([
      Promise.resolve(context.resume?.()),
      new Promise((resolve) => setTimeout(resolve, timeoutMs))
    ]);
  } catch (_) {
    // Not allowed without a tap.
  }
  return context.state === "running";
}

// iPhone / iPad Safari: the engine does not work reliably with video, so
// the dub stays in manual mode there.
function isAppleMobile() {
  const agent = String(globalThis.navigator?.userAgent || "");
  return (
    /iPhone|iPad|iPod/i.test(agent) ||
    (/Macintosh/i.test(agent) && Number(globalThis.navigator?.maxTouchPoints || 0) > 1)
  );
}

function sourceFor(context, media) {
  let source = mediaSources.get(media);
  if (!source) {
    source = context.createMediaElementSource(media);
    mediaSources.set(media, source);
  }
  return source;
}

// The picture's sound can only be listened to when the browser is allowed to
// read it: hls.js (blob:) or this site. Otherwise the engine would silence it.
export function canAnalyse(media) {
  const src = String(media?.currentSrc || media?.src || "");
  if (!src) return false;
  if (src.startsWith("blob:")) return true;
  // Loaded with permission to read it (TorBox's converted stream, B94).
  if (media.crossOrigin === "anonymous") return true;
  try {
    return new URL(src, globalThis.location?.href).origin === globalThis.location?.origin;
  } catch (_) {
    return false;
  }
}

// Can the dub be synced automatically here (B87)? Needs the audio engine,
// a picture whose sound the page may read, and not iPhone/iPad.
export function canAutoSyncDub(media) {
  const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
  return Boolean(AudioContextClass) && !isAppleMobile() && canAnalyse(media);
}

export function canUseAudioEngine() {
  return Boolean(globalThis.AudioContext || globalThis.webkitAudioContext) && !isAppleMobile();
}

// Has this <video> been attached to the audio engine? It stays attached.
export function isRouted(media) {
  return Boolean(media) && mediaSources.has(media);
}

// Sends the picture's sound through the engine, for volume leveling. False
// when the engine is not running: attaching then would freeze the film (B40).
export async function routeToOutput(media) {
  const context = getDubAudioContext();
  if (!context || !canAnalyse(media) || !(await ensureRunning(context))) return false;
  if (!mediaSources.has(media)) sourceFor(context, media).connect(soundOutput(context));
  followVolume(media);
  return true;
}

function canCapture(media) {
  return typeof media?.captureStream === "function";
}

function dropTap(tap) {
  try {
    tap.source?.disconnect();
    tap.stream?.getTracks?.().forEach((track) => track.stop());
  } catch (_) {
    // Already gone.
  }
}

function rms(analyser, buffer) {
  analyser.getFloatTimeDomainData(buffer);
  let sum = 0;
  for (let i = 0; i < buffer.length; i += 1) sum += buffer[i] * buffer[i];
  return Math.sqrt(sum / buffer.length);
}

export class DubAudioSync {
  constructor(mainVideo) {
    this.main = mainVideo;
    this.dub = null;
    this.hls = null;
    this.timer = null;
    this.sampler = null;
    this.offset = 0;
    this.ratio = 1;
    this.serverAnswered = false;
    this.userRate = 1;
    this.active = false;
    this.mainWasMuted = false;
    this.listeners = [];
    this.smoothDrift = null;
    this.settleUntil = 0;
    this.lastRateChangeAt = 0;
    this.nudging = false;
    this.rateChanges = 0;
    this.jumps = 0;
    this.internalSeekUntil = 0;
    this.internalRateUntil = 0;
    this.graph = null;
    this.mainSamples = [];
    this.dubSamples = [];
    this.lastEstimateAt = 0;
    this.autoOffset = true;
    this.autoStatus = "listening";
    this.onStatus = null;
    this.heard = false;
    this.listenedMs = 0;
    // Bumped by stop(): a start() still loading notices it was cancelled.
    this.gen = 0;
  }

  async start(
    url,
    {
      onStatus = null,
      onProgress = null,
      remembered = null,
      allowManualFallback = false,
      waitForMainPlayback = false,
      mediaElement = null,
      mainUrl = null,
      findOffset = requestDubOffset,
      // The automatic movie dub: without the server's answer it cannot be put in
      // time, so it gives way to the next source instead of playing out of sync (B282).
      requireServer = false,
      // The server already moved this dub to the movie's time (B294): its length
      // is only what is made so far, so it is not compared with the movie's.
      skipDurationCheck = false,
      alignedStart = null,
      // The aligned dub's state on the server ({made, speed, alive...}), only
      // for the log when the dub falls behind (B304).
      serverStatus = null,
      // True while the player itself holds the movie muted (opening): that
      // mute is not the person's (B211).
      systemMuted = () => false
    } = {}
  ) {
    this.stop();
    this.systemMuted = systemMuted;
    const gen = this.gen;
    const assertCurrent = () => {
      if (gen === this.gen) return;
      const error = new Error("dub cancelled");
      error.code = "cancelled";
      throw error;
    };
    this.pendingEstimate = null;
    this.autoOffset = true;
    this.heard = false;
    this.listenedMs = 0;
    this.dubBlocked = false;
    this.mainUrl = mainUrl;
    this.findOffset = findOffset;
    this.requireServer = requireServer;
    this.alignedStart = alignedStart;
    // The server's dub on the movie's time (B294): the picture is never moved to
    // it, and without the audio engine the original sound plays until it is in
    // step and whenever it falls behind (B304).
    this.aligned = Number.isFinite(alignedStart);
    this.serverStatus = serverStatus;
    this.originalHeld = false;
    this.cueAt = null;
    this.cueLead = null;
    this.playLatency = null;
    this.learnLatency = false;
    this.blockedLogged = false;
    this.behindSince = null;
    this.serverSearch = null;
    this.earlyAnswer = null;
    this.onStatus = onStatus;
    const main = this.main;
    if (!main) throw new Error("no video");
    // The voice may already be open and loaded from the movie's page (B207).
    const prepared = takePreparedDub(url);
    if (prepared) mediaElement?.remove?.();
    const dub = prepared?.element || mediaElement || document.createElement("video");
    dub.playsInline = true;
    dub.preload = "auto";
    dub.muted = true;
    // iPhone: a hidden video only loads when it is muted, inline and allowed
    // to start; hls.js there also needs remote playback off (B75).
    dub.setAttribute("muted", "");
    dub.setAttribute("playsinline", "");
    dub.setAttribute("webkit-playsinline", "");
    dub.disableRemotePlayback = true;
    dub.setAttribute("aria-hidden", "true");
    dub.style.cssText =
      "position:fixed;width:1px;height:1px;left:-10px;top:-10px;opacity:0;pointer-events:none;";
    if (!dub.isConnected) document.body.appendChild(dub);
    this.dub = dub;

    const isHlsUrl = /\.m3u8(\?|$)/i.test(url) || /\/hls\b|request_hls/i.test(url);
    const nativeHls = dub.canPlayType("application/vnd.apple.mpegurl");
    // A dubbed file from an addon (FenixFlix, FrostStream) is asked for with
    // permission to read it (B202): without it the two sounds cannot be
    // compared and the dub was always given up.
    const readable = !isHlsUrl && /^https?:\/\//i.test(url) && canUseAudioEngine();
    if (readable) dub.crossOrigin = "anonymous";
    let Hls = null;
    if (prepared) {
      this.hls = prepared.hls || null;
    } else if (isHlsUrl) {
      if (isAppleMobile() && nativeHls) {
        dub.src = url;
      } else {
        await loadStreamingLibs({ hls: true, dash: false }).catch(() => {});
        assertCurrent();
        Hls = globalThis.Hls;
        if (Hls && typeof Hls.isSupported === "function" && Hls.isSupported()) {
          this.hls = new Hls({
            maxBufferLength: 90,
            maxMaxBufferLength: 120,
            backBufferLength: 30
          });
          this.hls.loadSource(url);
          this.hls.attachMedia(dub);
        } else if (nativeHls) {
          dub.src = url;
        } else {
          throw new Error("hls unsupported");
        }
      }
    } else {
      dub.src = url;
    }
    const report = (progress) => {
      try {
        onProgress?.(progress);
      } catch (_) {
        // The panel may be gone.
      }
    };
    report({ percent: 35, etaSeconds: null });
    // Muted start so the browser really loads it; paused once it answered.
    const loaded = waitForDubMetadata(dub, this.hls, Hls, METADATA_TIMEOUT_MS);
    if (!this.hls && !prepared) dub.load?.();
    void Promise.resolve(dub.play?.()).catch(() => {});
    try {
      await loaded;
    } catch (error) {
      assertCurrent();
      if (!readable || !String(error?.message).startsWith("dub video error")) throw error;
      // This server refuses the permission: load the file the plain way.
      dub.crossOrigin = null;
      dub.removeAttribute("crossorigin");
      dub.src = url;
      const plain = waitForDubMetadata(dub, null, null, METADATA_TIMEOUT_MS);
      dub.load?.();
      void Promise.resolve(dub.play?.()).catch(() => {});
      await plain;
    }
    assertCurrent();
    dub.pause?.();
    if (!skipDurationCheck && !dubDurationMatches(main.duration, dub.duration)) {
      throw new DubDurationMismatch(main.duration, dub.duration);
    }
    this.ratio = durationRatio(main.duration, dub.duration);
    this.durationGuess = this.ratio;
    // What worked last time for this movie and dub (B62).
    if (remembered) {
      this.ratio = remembered.ratio;
      this.offset = remembered.offset;
      this.autoOffset = !remembered.manual;
    }
    this.userRate = Number(main.playbackRate || 1);
    report({ percent: 40, etaSeconds: null });
    // The server compares the two soundtracks while the dub loads here, not
    // after it (B207).
    if (!remembered && findOffset) {
      const address = typeof mainUrl === "function" ? mainUrl() : mainUrl;
      if (address)
        this.earlyAnswer = Promise.resolve(
          findOffset({
            mainUrl: address,
            dubUrl: dub.currentSrc && !dub.currentSrc.startsWith("blob:") ? dub.currentSrc : url,
            mainDuration: main.duration,
            dubDuration: dub.duration
          })
        ).catch(() => null);
    }

    // Load ~10 s of the dub for WebAudio auto-sync; in manual/iOS mode start as
    // soon as a frame/second is ready so iOS doesn't stall buffering while paused.
    const requiredBufferS =
      allowManualFallback || isAppleMobile()
        ? 0.5
        : remembered
          ? KNOWN_PRELOAD_AHEAD_S
          : waitForMainPlayback
            ? KNOWN_PRELOAD_AHEAD_S
            : PRELOAD_AHEAD_S;
    const deadline = Date.now() + PRELOAD_TIMEOUT_MS;
    dub.currentTime = Math.max(0, Number(main.currentTime || 0) * this.ratio + this.offset);
    let lastAhead = 0;
    let lastAt = Date.now();
    let speed = null;
    while (
      Date.now() < deadline &&
      bufferedAhead(dub) < requiredBufferS &&
      !((allowManualFallback || isAppleMobile()) && Number(dub.readyState) >= 3)
    ) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      assertCurrent();
      const target = Number(main.currentTime || 0) * this.ratio + this.offset;
      if (Math.abs(Number(dub.currentTime || 0) - target) > 3) {
        dub.currentTime = Math.max(0, target);
        lastAhead = 0;
      }
      const ahead = bufferedAhead(dub);
      const now = Date.now();
      const sample = Math.max(0, ahead - lastAhead) / Math.max(0.05, (now - lastAt) / 1000);
      speed = speed == null ? sample : speed * 0.7 + sample * 0.3;
      lastAhead = ahead;
      lastAt = now;
      report(preloadProgress({ ahead, speed, msLeft: deadline - now }));
    }
    // A manual switch may be turned on before Play. The donor is already
    // resolved and buffered; the picture must run before captureStream can
    // provide sound to the synchronizer.
    if (waitForMainPlayback) {
      while (main.paused || main.readyState < 3) {
        report({ percent: 95, etaSeconds: null, waitingForPlay: true });
        await new Promise((resolve) => setTimeout(resolve, 250));
        assertCurrent();
      }
    }
    report({ percent: 100, etaSeconds: 0 });

    // The startup gate and the artwork cover also mute the picture (B258).
    const controller = await import("../../../core/player/playerController.js")
      .then((module) => module.PlayerController)
      .catch(() => null);
    assertCurrent();
    const ownMute =
      mutedByDub.has(main) ||
      Boolean(
        controller?.startupAudioGateActive ||
        controller?.startupPresentationAudioMuted ||
        controller?.dubCoverMuted
      );
    mutedByDub.delete(main);
    this.mainWasMuted = main.muted && !ownMute && !this.systemMuted();
    await this.setupGraph();
    assertCurrent();
    // A browser that cannot copy the sound (Safari on a Mac) asks the server.
    if (!this.graph && !remembered?.manual && !allowManualFallback && canCapture(main)) {
      // Without listening to both sounds the dub would play out of sync (B87).
      const error = new Error("cannot sync here");
      error.code = "cannot-sync";
      throw error;
    }
    if (!this.graph) {
      this.autoOffset = false;
      muteForDub(main);
    }
    // A movie the person had muted stays muted. With the engine the dub starts
    // silent: it is heard once it is in sync.
    dub.muted = this.graph ? true : this.mainWasMuted;
    if (!this.graph && !this.mainWasMuted) {
      dub.removeAttribute("muted");
    }
    // The speed may have been changed while the dub was loading.
    this.userRate = Number(main.playbackRate || 1);
    dub.playbackRate = this.userRate * this.ratio;
    dub.volume = Math.max(0, Math.min(1, Number(main.volume ?? 1)));
    this.active = true;
    if (this.aligned && !this.graph) this.holdOriginal(true);

    const on = (eventName, handler) => {
      main.addEventListener(eventName, handler);
      this.listeners.push([eventName, handler]);
    };
    on("volumechange", () => {
      if (!this.active || !this.dub) return;
      this.dub.volume = Math.max(0, Math.min(1, Number(main.volume ?? 1)));
      if (this.systemMuted()) return;
      // One mute for both sounds: the mute button, the slider and the remote
      // control all act on the movie's element.
      if (!this.graph) {
        // While the original sound plays (B304) its mute is the person's choice.
        if (this.originalHeld) {
          this.mainWasMuted = Boolean(main.muted);
          return;
        }
        if (!main.muted) this.dub.muted = false;
        return;
      }
      const dubHeard = this.heard && !this.dubBlocked;
      if (main.muted !== Boolean(this.userMuted || dubHeard)) {
        // Muted or unmuted from outside (volume bar, remote): the person's choice.
        this.userMuted = Boolean(main.muted);
      }
      this.applyMutes();
    });
    on("seeking", () => {
      // Our own seek is told apart by where it goes, so a skip by the viewer
      // right after it still moves the dub.
      if (
        Date.now() < this.internalSeekUntil &&
        Math.abs(Number(main.currentTime || 0) - this.internalSeekTarget) < 0.5
      )
        return;
      // The viewer moved the movie: move the dub to the same moment.
      if (this.aligned && !this.graph) {
        // B305: the original sound while the dub is put at the new moment.
        this.holdOriginal(true);
        this.cueAt = null;
        return;
      }
      this.jumpDubTo(Number(main.currentTime || 0) * this.ratio + this.offset);
    });
    on("ratechange", () => {
      if (Date.now() < this.internalRateUntil) return;
      // The viewer changed the speed in the player.
      this.userRate = Number(main.playbackRate || 1);
      if (this.dub) this.dub.playbackRate = this.userRate * this.ratio;
      this.nudging = false;
    });
    on("pause", () => this.tick());
    on("play", () => this.tick());
    const onDocTap = () => {
      if (!this.active || !this.dub || !this.main || this.main.paused) return;
      if (this.aligned && !this.graph) {
        // B305: the dub starts on its own when the picture reaches it; a tap
        // only gives iPhone the permission it asked for.
        if (this.dubBlocked) this.unlockDub();
        return;
      }
      if (this.dub.paused) this.playDub();
    };
    const doc = globalThis.document;
    if (doc?.addEventListener) {
      doc.addEventListener("pointerdown", onDocTap, true);
      doc.addEventListener("touchend", onDocTap, true);
      doc.addEventListener("click", onDocTap, true);
      this.docListeners = [
        ["pointerdown", onDocTap],
        // iPhone counts the end of a touch as permission, not its start.
        ["touchend", onDocTap],
        ["click", onDocTap]
      ];
    }
    this.jumpDubTo(Number(main.currentTime || 0) * this.ratio + this.offset);
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.listeningSince = Date.now();
    this.missedChecks = 0;
    if (this.graph) this.sampler = setInterval(() => this.sample(), SAMPLE_MS);
    this.setStatus(!this.graph ? "manual-only" : this.autoOffset ? "listening" : "manual");
    if (!remembered) void this.findOffsetOnServer();
    else if (remembered.server) this.setStatus("found");
    return {
      ratio: this.ratio,
      mainDuration: main.duration,
      dubDuration: dub.duration,
      auto: Boolean(this.graph)
    };
  }

  // Both sounds are listened to through copies (captureStream), only to find
  // the delay. The <video> elements are never attached to the audio engine:
  // an element attached once stays attached, and the next movie that opens in
  // it from a direct link plays in total silence (B206). Who is heard is
  // decided with the elements' own mute. No engine or no copies: no graph.
  async setupGraph() {
    const main = this.main;
    const dub = this.dub;
    const context = getDubAudioContext();
    if (!dub) return;
    const running =
      Boolean(context) &&
      typeof context.createMediaStreamSource === "function" &&
      canCapture(main) &&
      canCapture(dub) &&
      canAnalyse(main) &&
      canAnalyse(dub) &&
      !isAppleMobile() &&
      (await ensureRunning(context));
    // Cancelled while waiting: the movie's sound is not ours to touch.
    if (this.dub !== dub || !running) return;
    try {
      const mainAnalyser = context.createAnalyser();
      const dubAnalyser = context.createAnalyser();
      mainAnalyser.fftSize = 2048;
      dubAnalyser.fftSize = 2048;
      this.userMuted = Boolean(this.mainWasMuted);
      this.graph = {
        context,
        mainAnalyser,
        dubAnalyser,
        taps: {},
        buffer: new Float32Array(mainAnalyser.fftSize)
      };
    } catch (_) {
      this.graph = null;
    }
  }

  // The copy of an element's sound, attached to its analyser. The sound track
  // only exists once the element plays, and a new file brings a new one.
  tap(kind, media) {
    const graph = this.graph;
    if (!graph.taps) return true;
    let tap = graph.taps[kind];
    const src = String(media.currentSrc || media.src || "");
    if (tap && (tap.src !== src || tap.track?.readyState === "ended")) {
      dropTap(tap);
      tap = null;
    }
    if (!tap) {
      try {
        tap = { src, stream: media.captureStream(), source: null, track: null };
      } catch (_) {
        return false;
      }
      graph.taps[kind] = tap;
    }
    if (!tap.source) {
      const track = tap.stream.getAudioTracks()[0];
      if (!track) return false;
      tap.track = track;
      tap.source = graph.context.createMediaStreamSource(tap.stream);
      tap.source.connect(kind === "main" ? graph.mainAnalyser : graph.dubAnalyser);
    }
    return true;
  }

  // One of the two is silent, never both (unless the person muted).
  applyMutes() {
    if (!this.graph || !this.main || !this.dub) return;
    const dubHeard = this.heard && !this.dubBlocked;
    const main = Boolean(this.userMuted || dubHeard);
    const dub = Boolean(this.userMuted || !dubHeard);
    if (this.main.muted !== main) {
      if (main && !this.userMuted) muteForDub(this.main);
      else this.main.muted = main;
    }
    if (this.dub.muted !== dub) this.dub.muted = dub;
  }

  // Starts the dubbed sound. iPhone can refuse it (B203): without the audio
  // engine the movie is muted for the dub, so its own sound comes back until
  // the dub really plays. Never both silent.
  playDub() {
    const dub = this.dub;
    if (!dub) return;
    void Promise.resolve(dub.play?.()).then(
      () => {
        if (this.dub !== dub || dub.paused) return;
        this.dubBlocked = false;
        if (!this.active || !this.main) return;
        if (this.graph) this.applyMutes();
        else if (!this.originalHeld) muteForDub(this.main);
      },
      (error) => {
        if (error?.name !== "NotAllowedError" || this.dub !== dub || !this.active) return;
        if (this.main) {
          this.dubBlocked = true;
          this.main.muted = this.graph ? this.userMuted : this.mainWasMuted;
        }
        if (this.aligned && !this.graph) {
          // B305: the movie's sound is what plays until a tap allows the dub.
          this.originalHeld = true;
          this.heard = false;
          this.cueAt = null;
          if (!this.blockedLogged) {
            this.blockedLogged = true;
            logProblem("Dublagem: o iPhone pediu um toque para tocar a voz");
          }
        }
        if (this.autoStatus !== "tap") {
          this.statusBeforeTap = this.autoStatus;
          this.setStatus("tap");
        }
      }
    );
  }

  // Without the audio engine the delay is asked of the server (B204). The dub
  // plays meanwhile; a tap on -0,5s / +0,5s takes over from the answer.
  async findOffsetOnServer() {
    const main = this.main;
    const dub = this.dub;
    if (!this.active || !main || !dub || this.serverSearch) return false;
    const url = typeof this.mainUrl === "function" ? this.mainUrl() : this.mainUrl;
    if (!url || !this.findOffset) return false;
    const search = {};
    this.serverSearch = search;
    if (!this.graph) this.setServerStatus("finding");
    const early = this.earlyAnswer;
    this.earlyAnswer = null;
    const ask = () =>
      this.findOffset({
        mainUrl: url,
        dubUrl: dub.currentSrc || dub.src,
        mainDuration: main.duration,
        dubDuration: dub.duration
      });
    let found = await (early || ask());
    // A sleeping server often fails once and answers the second time (B282).
    if (!found && this.requireServer && !this.graph && this.active && this.dub === dub) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      if (this.serverSearch === search && this.dub === dub && this.active) found = await ask();
    }
    if (this.serverSearch !== search || this.dub !== dub || !this.active) return false;
    this.serverSearch = null;
    if (!found && this.requireServer && !this.graph && this.autoOffset) {
      this.setHeard(false);
      this.setStatus("unsure");
      return false;
    }
    if (!found) {
      if (!this.graph) this.setServerStatus("manual-only");
      return false;
    }
    if (this.graph) {
      // The page is listening too: the answer is its first match, and it keeps
      // refining from there (B205).
      if (!this.autoOffset || this.autoStatus === "synced") return false;
      this.missedChecks = 0;
      this.realign(found.ratio, found.offset);
      return true;
    }
    this.ratio = found.ratio;
    this.offset = found.offset;
    this.serverAnswered = true;
    this.jumpDubTo(Number(main.currentTime || 0) * this.ratio + this.offset);
    this.setServerStatus("found");
    return true;
  }

  // While the phone waits for the tap (B203) the message stays; the new status
  // shows once the dub plays.
  setServerStatus(status) {
    if (this.autoStatus === "tap") this.statusBeforeTap = status;
    else this.setStatus(status);
  }

  setStatus(status) {
    // Sync lost after it worked: a whole new search before giving up.
    if (status === "listening" && this.autoStatus === "synced") this.listenedMs = 0;
    this.autoStatus = status;
    if (["manual", "manual-only", "finding", "found"].includes(status))
      this.setHeard(!this.waitingForServerDelay());
    else if (status === "listening" || status === "unsure") this.setHeard(false);
    // "synced": heard once the dub really plays at the matching moment (tick).
    try {
      this.onStatus?.(status, this.offset);
    } catch (_) {
      // The panel may be gone.
    }
  }

  // Phones that cannot listen to the sound wait for the server's measure before
  // the dub is heard: the original keeps playing, so the voice never starts
  // out of step and then jumps (B289).
  waitingForServerDelay() {
    return Boolean(
      this.requireServer &&
      !this.graph &&
      this.autoOffset &&
      !this.serverAnswered &&
      ["manual-only", "finding"].includes(this.autoStatus)
    );
  }

  // Which sound the speakers get: the dub (true) or the original (false).
  setHeard(heard) {
    this.heard = Boolean(heard);
    this.applyMutes();
  }

  sample() {
    const main = this.main;
    const dub = this.dub;
    const graph = this.graph;
    if (
      !this.active ||
      !graph ||
      !main ||
      !dub ||
      main.paused ||
      dub.paused ||
      main.seeking ||
      dub.seeking
    )
      return;
    if (dub.readyState < 3 || main.readyState < 3) return;
    const listening = [this.tap("main", main), this.tap("dub", dub)];
    if (!listening.every(Boolean)) return;
    const loudness = rms(graph.mainAnalyser, graph.buffer);
    // Silence (muted, volume 0) is not time spent searching.
    if (this.autoOffset && this.autoStatus !== "synced" && loudness > 1e-4)
      this.listenedMs += SAMPLE_MS;
    this.mainSamples.push({ t: Number(main.currentTime), v: loudness });
    this.dubSamples.push({ t: Number(dub.currentTime), v: rms(graph.dubAnalyser, graph.buffer) });
    const keepFrom = Number(main.currentTime) - ANALYSIS_WINDOW_S;
    while (this.mainSamples.length && this.mainSamples[0].t < keepFrom) this.mainSamples.shift();
    const keepDubFrom = Number(dub.currentTime) - ANALYSIS_WINDOW_S - WIDE_SEARCH_S;
    while (this.dubSamples.length && this.dubSamples[0].t < keepDubFrom) this.dubSamples.shift();
    const every = this.autoStatus === "synced" ? ESTIMATE_EVERY_MS : SEARCHING_EVERY_MS;
    if (this.autoOffset && Date.now() - this.lastEstimateAt > every) this.refineOffset();
  }

  refineOffset() {
    this.lastEstimateAt = Date.now();
    const first = this.mainSamples[0];
    const last = this.mainSamples[this.mainSamples.length - 1];
    if (!first || !last || last.t - first.t < MIN_ANALYSIS_S) return;
    const quiet = this.mainSamples.every((entry) => entry.v < 1e-4);
    if (quiet) return;
    // Once synced: narrow search around the current speed. When that stops
    // matching 3 times in a row (one version has an extra scene...), or before
    // the first match: wide search, up to 20 s and every common speed (B42).
    const synced = this.autoStatus === "synced";
    const wide = !synced || this.missedChecks >= 3;
    // Once synced, only recent audio counts, so a change in the cut shows
    // within seconds instead of being outvoted by the older, still-matching
    // part of the window.
    const recentFrom = last.t - (!synced ? ANALYSIS_WINDOW_S : wide ? 30 : MIN_ANALYSIS_S);
    const recentMain = this.mainSamples.filter((entry) => entry.t >= recentFrom);
    const result = estimateDubAlignment(recentMain, this.dubSamples, {
      maxLag: wide ? WIDE_SEARCH_S : 2,
      // Around the offset in use (the first search starts from 0).
      center: synced ? this.offset : 0,
      ratios: wide ? [this.durationGuess || 1, this.ratio, ...COMMON_SPEED_RATIOS] : [this.ratio]
    });
    if (!result.confident) {
      this.missedChecks = (this.missedChecks || 0) + 1;
      // In sync before, no match for a while now (another cut?): original
      // sound again while it searches (B87).
      if (synced && this.missedChecks >= LOST_AFTER_MISSES) {
        this.setStatus("listening");
        return;
      }
      // Long enough without any match: most likely two different versions.
      if (!synced && this.listenedMs > GIVE_UP_AFTER_MS && this.autoStatus !== "unsure") {
        this.setStatus("unsure");
      }
      return;
    }
    this.missedChecks = 0;
    // A big change waits for a second check that agrees (B62).
    const verdict = judgeDubEstimate(result, this, this.pendingEstimate);
    this.pendingEstimate = verdict.pending;
    if (!verdict.accept) return;
    if (
      Math.abs(result.ratio - this.ratio) > 0.0005 ||
      Math.abs(result.offset - this.offset) >= 0.06
    ) {
      this.realign(result.ratio, result.offset);
    }
    if (this.autoStatus !== "synced") this.setStatus("synced");
  }

  // New speed and/or offset. First match, or a small change: the picture is
  // moved to the matching moment (no audible cut). A big change in the
  // middle of the movie (one version has an extra scene) skips the dubbed
  // sound once instead, so the movie itself is never replayed or skipped (B42).
  realign(ratio, offset) {
    const wasSynced = this.autoStatus === "synced";
    this.ratio = ratio;
    this.offset = offset;
    if (this.dub) this.dub.playbackRate = this.userRate * this.ratio;
    if (this.main && this.dub) {
      const mainTime = Number(this.main.currentTime || 0);
      const pictureTime = (Number(this.dub.currentTime || 0) - offset) / ratio;
      const gap = Math.abs(pictureTime - mainTime);
      // Not heard yet: move the silent dub, so the picture never jumps (B87).
      if (!this.heard && gap >= 0.06) this.jumpDubTo(mainTime * ratio + offset);
      else if (wasSynced && gap >= 1) this.jumpDubTo(mainTime * ratio + offset);
      else if (gap >= 0.06) this.seekPicture(pictureTime);
    }
    this.setStatus(this.autoOffset ? "synced" : "manual");
  }

  // A new offset moves the picture, never the sound (no audible cut).
  applyOffset(offset) {
    const delta = offset - this.offset;
    this.offset = offset;
    if (this.main && this.dub && Math.abs(delta) >= 0.06) {
      this.seekPicture(Number(this.main.currentTime || 0) - delta / this.ratio);
    }
    this.setStatus(this.autoOffset ? "synced" : "manual");
  }

  seekPicture(time) {
    if (!this.main) return;
    // If moving the picture keeps failing (3 times in 15 s: this video cannot
    // seek), move the sound to the picture instead from then on.
    const now = Date.now();
    this.pictureSeeks = (this.pictureSeeks || []).filter((at) => now - at < 15000);
    this.pictureSeeks.push(now);
    if (this.pictureSeeks.length >= 3) this.pictureSeekBroken = true;
    if (this.pictureSeekBroken) {
      this.jumpDubTo(Number(this.main.currentTime || 0) * this.ratio + this.offset);
      return;
    }
    this.internalSeekUntil = Date.now() + 1500;
    this.internalSeekTarget = Math.max(0, time);
    this.main.currentTime = this.internalSeekTarget;
    this.smoothDrift = null;
    this.settleUntil = Date.now() + SETTLE_AFTER_JUMP_MS;
    this.jumps += 1;
  }

  jumpDubTo(target) {
    if (!this.dub) return;
    this.dub.currentTime = Math.max(0, target);
    this.dub.playbackRate = this.userRate * this.ratio;
    this.setPictureFactor(1);
    this.smoothDrift = null;
    this.settleUntil = Date.now() + SETTLE_AFTER_JUMP_MS;
    this.jumps += 1;
  }

  setPictureFactor(factor) {
    if (!this.main) return;
    const rate = this.userRate * factor;
    if (Math.abs(Number(this.main.playbackRate || 1) - rate) < 0.0001) return;
    this.internalRateUntil = Date.now() + 300;
    this.main.playbackRate = rate;
    this.pictureFactor = factor;
  }

  // A line in the problem log once a minute while the dub is heard: how far the
  // voice is from the picture, so a bad sync can be read afterwards (B286).
  logDriftSample(driftSeconds) {
    const now = Date.now();
    if (!this.heard || now - (this.lastDriftLogAt || 0) < 60000) return;
    this.lastDriftLogAt = now;
    const ms = Math.round(Number(driftSeconds || 0) * 1000);
    const timing = Number.isFinite(this.alignedStart)
      ? `início do trecho ${this.alignedStart}s · ajuste local ${(this.offset + this.alignedStart).toFixed(2)}s`
      : `atraso ${Number(this.offset).toFixed(2)}s`;
    logProblem(
      "Dublagem: amostra de sincronia",
      `deriva ${ms}ms · ${timing} · velocidade ${Number(this.ratio).toFixed(4)} · ${this.autoStatus} · filme em ${Math.round(Number(this.main?.currentTime || 0))}s`
    );
  }

  tick() {
    const main = this.main;
    const dub = this.dub;
    if (!this.active || !main || !dub) return;
    if (!this.graph && !this.dubBlocked && !this.originalHeld && !main.muted) muteForDub(main);
    if (this.graph && this.heard && !this.dubBlocked && !main.muted) muteForDub(main);
    // The dub plays but this browser decodes none of its sound (Dolby, DTS):
    // back to the original sound instead of silence (B206).
    if (this.heard && !dub.paused && dub.readyState >= 3 && hasNoSound(dub)) {
      this.silentSince ??= Date.now();
      if (Date.now() - this.silentSince > 4000) {
        this.silentSince = null;
        logProblem("A dublagem veio sem som neste navegador");
        this.setStatus("unsure");
        return;
      }
    } else {
      this.silentSince = null;
    }
    // Watchdog (B40): a suspended engine freezes the movie; try to wake it
    // (a tap always does, see installContextKeeper).
    const context = this.graph?.context;
    if (context && context.state !== "running" && context.state !== "closed") {
      void Promise.resolve(context.resume?.()).catch(() => {});
      if (this.autoStatus !== "tap") {
        this.statusBeforeTap = this.autoStatus;
        this.setStatus("tap");
      }
      return;
    }
    // The engine is running again. Without it the dub's own start clears the
    // "tap" (below): clearing it here every tick hid the tap button (B305).
    if (context && this.autoStatus === "tap") {
      this.setStatus(this.statusBeforeTap || (this.autoOffset ? "listening" : "manual"));
    }
    const target = Number(main.currentTime || 0) * this.ratio + this.offset;
    const now = Date.now();
    if (main.paused || main.seeking || main.readyState < 3 || target < 0) {
      if (!dub.paused) dub.pause();
      this.starvedSince = null;
      return;
    }
    if (this.aligned && !this.graph) {
      this.tickAligned(target, now);
      return;
    }
    // The dubbed file can be shorter than the movie. play() on an ended
    // element restarts it at 0 (and the picture would follow it there).
    const dubEnd = Number(dub.duration);
    if (dubEnd > 0 && Number.isFinite(dubEnd) && target >= dubEnd - (dub.ended ? 2 : 0.5)) {
      if (!dub.paused) dub.pause();
      this.starvedSince = null;
      if (this.heard) this.setHeard(false);
      this.setPictureFactor(1);
      return;
    }
    if (dub.ended) {
      this.jumpDubTo(target);
      return;
    }
    if (dub.paused) {
      this.playDub();
    } else if (this.autoStatus === "tap" && !this.graph) {
      this.setStatus(this.statusBeforeTap || (this.autoOffset ? "listening" : "manual-only"));
    }
    if (dub.seeking || dub.readyState < 3) this.dubStalled = true;
    if (dub.readyState < 3) {
      this.starvedSince ??= now;
      const waited = now - this.starvedSince;
      if (this.aligned && waited > ALIGNED_HOLD_AFTER_MS && !this.holdingOriginal()) {
        this.holdOriginal(true, "a voz parou de carregar");
      }
      if (waited > STARVED_QUIET_MS && this.heard) this.setHeard(false);
      if (waited > STARVED_GIVE_UP_MS && this.autoStatus !== "unsure") this.setStatus("unsure");
    } else {
      this.starvedSince = null;
      // Manual delay: heard again as soon as the dub has sound. The server's
      // dub is heard only once it is in step (below, B304).
      if (
        !this.aligned &&
        !this.heard &&
        !this.waitingForServerDelay() &&
        ["manual", "manual-only", "finding", "found"].includes(this.autoStatus)
      )
        this.setHeard(true);
    }
    const dubRate = this.userRate * this.ratio;
    if (Math.abs(Number(dub.playbackRate || 1) - dubRate) > 0.0001) dub.playbackRate = dubRate;
    // Still loading (after a jump, or TorBox converting): wait, do not chase.
    if (now < this.settleUntil || dub.seeking || dub.readyState < 3) {
      this.smoothDrift = null;
      return;
    }
    const drift = Number(dub.currentTime || 0) - target;
    this.smoothDrift =
      this.smoothDrift == null
        ? drift
        : this.smoothDrift * (1 - DRIFT_SMOOTHING) + drift * DRIFT_SMOOTHING;
    this.logDriftSample(this.smoothDrift);
    if (
      !this.heard &&
      this.autoStatus === "synced" &&
      Math.abs(this.smoothDrift) < HEAR_WHEN_DRIFT_BELOW_S
    ) {
      this.setHeard(true);
    }
    const plan = planDubCorrection({
      drift: this.smoothDrift,
      currentFactor: this.pictureFactor ?? 1,
      msSinceRateChange: now - this.lastRateChangeAt,
      nudging: this.nudging
    });
    if (plan.action === "jump" && this.aligned) {
      // The server's dub (B304): only the dub moves, and only inside what the
      // server has made; meanwhile the original sound plays.
      if (!this.holdingOriginal()) {
        this.holdOriginal(
          true,
          this.smoothDrift < 0 ? "a voz ficou para trás" : "a voz passou à frente"
        );
      }
      if (target < availableEnd(dub) - 1) {
        this.behindSince = null;
        this.jumpDubTo(target);
      } else {
        this.behindSince ??= now;
        if (now - this.behindSince > STARVED_GIVE_UP_MS && this.autoStatus !== "unsure") {
          this.reportBehind("o servidor não alcançou o filme", true);
          this.setStatus("unsure");
        }
      }
      return;
    }
    if (this.aligned) {
      this.behindSince = null;
      if (this.holdingOriginal() && Math.abs(this.smoothDrift) < HEAR_WHEN_DRIFT_BELOW_S) {
        this.holdOriginal(false);
      }
    }
    if (plan.action === "jump") {
      // Nobody hears the dub yet, or it was the one that fell behind while
      // loading (e.g. after a skip): move the dub, the picture stays put.
      if (!this.heard || (this.dubStalled && (this.dubCatchUps || 0) < MAX_DUB_CATCH_UPS)) {
        if (this.heard) this.dubCatchUps = (this.dubCatchUps || 0) + 1;
        this.jumpDubTo(target);
        return;
      }
      // The dub got behind or ahead: move the picture to the sound.
      this.seekPicture((Number(dub.currentTime || 0) - this.offset) / this.ratio);
      return;
    }
    this.dubStalled = false;
    this.dubCatchUps = 0;
    if (plan.action === "rate") {
      this.setPictureFactor(plan.factor);
      this.nudging = plan.nudging;
      this.lastRateChangeAt = now;
      this.rateChanges += 1;
    }
  }

  // With the audio engine both sounds come from here, so the movie's own mute
  // is the only one; without it the movie is kept muted and the dub carries it.
  toggleMute() {
    if (!this.dub) return false;
    if (this.graph && this.main) {
      this.userMuted = !this.userMuted;
      this.applyMutes();
      return this.userMuted;
    }
    if (this.originalHeld && this.main) {
      mutedByDub.delete(this.main);
      this.main.muted = !this.main.muted;
      this.mainWasMuted = this.main.muted;
      return this.main.muted;
    }
    this.dub.muted = !this.dub.muted;
    return this.dub.muted;
  }

  isMuted() {
    if (this.graph) return Boolean(this.userMuted);
    if (this.originalHeld) return Boolean(this.main?.muted);
    return Boolean(this.dub?.muted);
  }

  // The server's dub: on, the movie's own sound plays; off, the dub's (B304).
  // Without the audio engine (iPhone) only one element has sound, and the dub
  // is never unmuted while it plays: iPhone pauses a video unmuted without a
  // tap, which left the movie silent and then in English (B305). So the dub is
  // paused for the original sound, and only started again (tickAligned).
  holdOriginal(on, why = "") {
    if (!this.main || !this.dub || !this.aligned) return;
    const hold = Boolean(on);
    // With the engine the dub's "heard" already picks the sound.
    if (this.graph) {
      if (this.heard === hold) this.setHeard(!hold);
      if (hold && why) this.reportBehind(why);
      return;
    }
    if (!hold) {
      this.releaseOriginal(false);
      return;
    }
    if (this.originalHeld) return;
    this.originalHeld = true;
    this.heard = false;
    this.cueAt = null;
    if (this.cueTimer) clearTimeout(this.cueTimer);
    this.cueTimer = null;
    // While the dub has the sound the person's mute is the dub's own.
    this.mainWasMuted = Boolean(this.dub.muted);
    if (!this.dub.paused) this.dub.pause();
    if (!this.systemMuted()) {
      mutedByDub.delete(this.main);
      this.main.muted = this.mainWasMuted;
    }
    if (why) this.reportBehind(why);
  }

  // The dub takes the sound back: its mute is set while it is paused (that is
  // allowed), then it plays, and the movie goes quiet once it really does.
  releaseOriginal(learn) {
    if (!this.dub || !this.originalHeld || this.dubBlocked) return;
    this.originalHeld = false;
    this.heard = true;
    this.cueAt = null;
    const personMuted = Boolean(this.mainWasMuted);
    if (this.dub.muted !== personMuted) this.dub.muted = personMuted;
    if (!personMuted) this.dub.removeAttribute?.("muted");
    this.learnLatency = Boolean(learn);
    this.smoothDrift = null;
    this.settleUntil = Date.now() + ALIGNED_SETTLE_MS;
    this.playDub();
  }

  // B305, server's dub without the engine: one step of following the picture.
  tickAligned(target, now) {
    const dub = this.dub;
    const dubRate = this.userRate * this.ratio;
    if (Math.abs(Number(dub.playbackRate || 1) - dubRate) > 0.0001) dub.playbackRate = dubRate;
    if (this.originalHeld) {
      this.heard = false;
      this.cueDub(target, now);
      return;
    }
    if (dub.paused || dub.ended) {
      // Paused with the picture: on again where it stands, when that is still
      // the right place. Otherwise the original sound, and the dub is placed again.
      const off = Number(dub.currentTime || 0) - target;
      if (!dub.ended && !dub.seeking && dub.readyState >= 3 && Math.abs(off) < 0.3) {
        this.smoothDrift = null;
        this.settleUntil = now + ALIGNED_SETTLE_MS;
        this.playDub();
        return;
      }
      this.holdOriginal(true, dub.ended ? "a voz chegou ao fim do que o servidor fez" : "");
      return;
    }
    if (dub.seeking || dub.readyState < 3) {
      this.starvedSince ??= now;
      if (now - this.starvedSince > ALIGNED_HOLD_AFTER_MS) {
        this.holdOriginal(true, "a voz parou de carregar");
      }
      return;
    }
    this.starvedSince = null;
    if (now < this.settleUntil) {
      this.smoothDrift = null;
      return;
    }
    const drift = Number(dub.currentTime || 0) - target;
    if (this.learnLatency) {
      // First look after a start from the waiting point: how late the phone
      // really started the dub. The next start is that much earlier.
      this.learnLatency = false;
      if (Math.abs(drift) < 0.5) {
        this.playLatency = Math.max(0, Math.min(0.8, (this.playLatency ?? 0) - 0.8 * drift));
      }
    }
    this.smoothDrift =
      this.smoothDrift == null
        ? drift
        : this.smoothDrift * (1 - DRIFT_SMOOTHING) + drift * DRIFT_SMOOTHING;
    this.logDriftSample(this.smoothDrift);
    const plan = planDubCorrection({
      drift: this.smoothDrift,
      currentFactor: this.pictureFactor ?? 1,
      msSinceRateChange: now - this.lastRateChangeAt,
      nudging: this.nudging
    });
    if (plan.action === "jump") {
      // Never the picture (B304): the original sound while the dub is placed again.
      this.setPictureFactor(1);
      this.holdOriginal(
        true,
        this.smoothDrift < 0 ? "a voz ficou para trás" : "a voz passou à frente"
      );
      return;
    }
    if (plan.action === "rate") {
      this.setPictureFactor(plan.factor);
      this.nudging = plan.nudging;
      this.lastRateChangeAt = now;
      this.rateChanges += 1;
    }
  }

  // While the original sound plays: the dub waits, paused and loaded, a little
  // ahead of the picture, and starts the moment the picture gets there.
  cueDub(target, now) {
    const dub = this.dub;
    if (this.dubBlocked || this.cueTimer) return;
    if (!dub.paused) dub.pause();
    this.cueLead ??= ALIGNED_FIRST_LEAD_S;
    this.playLatency ??= ALIGNED_FIRST_LATENCY_S;
    let missed = false;
    if (this.cueAt != null) {
      const lead = this.cueAt - target;
      const ready =
        !dub.seeking &&
        dub.readyState >= 3 &&
        Math.abs(Number(dub.currentTime || 0) - this.cueAt) < 0.3;
      if (ready && lead >= -0.1 && lead <= this.playLatency + TICK_MS / 1000) {
        this.startFromCue(lead);
        return;
      }
      if (lead > this.playLatency && lead <= ALIGNED_MAX_LEAD_S + 1) return; // loading, or waiting
      // The picture got there before the dub was loaded: further ahead this time.
      missed = lead < this.playLatency;
    }
    if (missed) this.cueLead = Math.min(ALIGNED_MAX_LEAD_S, this.cueLead * 1.5 + 0.5);
    const at = target + this.cueLead;
    if (at > availableEnd(dub) - 1) {
      // The server has not made that far yet: wait for it.
      this.cueAt = null;
      this.behindSince ??= now;
      if (now - this.behindSince > STARVED_GIVE_UP_MS && this.autoStatus !== "unsure") {
        this.reportBehind("o servidor não alcançou o filme", true);
        this.setStatus("unsure");
      }
      return;
    }
    this.behindSince = null;
    this.cueAt = at;
    dub.currentTime = at;
  }

  startFromCue(lead) {
    const speed = Math.max(0.1, Number(this.main?.playbackRate || 1) * this.ratio);
    const wait = Math.max(0, (lead - (this.playLatency ?? 0)) / speed) * 1000;
    this.cueTimer = setTimeout(() => {
      this.cueTimer = null;
      if (!this.active || !this.originalHeld || !this.main || this.main.paused) return;
      this.releaseOriginal(true);
    }, wait);
  }

  // iPhone asked for a tap (B203): a muted start inside the tap is the
  // permission; the dub goes back to waiting for the picture right after.
  unlockDub() {
    const dub = this.dub;
    if (!dub || this.unlocking) return;
    this.unlocking = true;
    const personMuted = Boolean(this.mainWasMuted);
    dub.muted = true;
    void Promise.resolve(dub.play?.())
      .then(
        () => {
          if (this.dub !== dub) return;
          this.dubBlocked = false;
          if (this.originalHeld) dub.pause();
          if (this.autoStatus === "tap") this.setStatus(this.statusBeforeTap || "found");
        },
        () => {}
      )
      .finally(() => {
        this.unlocking = false;
        if (this.dub === dub && dub.paused) dub.muted = personMuted;
      });
  }

  holdingOriginal() {
    return this.graph ? !this.heard : Boolean(this.originalHeld);
  }

  // One line in the log (at most every 30 s) when the server's dub falls
  // behind: where the dub is, and how much and how fast the server made it.
  reportBehind(why, force = false) {
    const now = Date.now();
    if (!force && now - (this.lastBehindLogAt || 0) < 30000) return;
    this.lastBehindLogAt = now;
    const movie = Math.round(Number(this.main?.currentTime || 0));
    const local = Number(this.dub?.currentTime || 0);
    const end = availableEnd(this.dub);
    const base = `${why} · filme em ${movie}s · voz em ${local.toFixed(1)}s de ${Number.isFinite(end) ? end.toFixed(1) : "?"}s`;
    void Promise.resolve(typeof this.serverStatus === "function" ? this.serverStatus() : null)
      .catch(() => null)
      .then((state) => {
        const server = state
          ? ` · servidor fez ${state.made}s em ${state.elapsed}s (${state.speed}×)${state.alive === false ? ` · parou${state.problem ? `: ${state.problem}` : ""}` : ""}`
          : "";
        logProblem("Dublagem: voz atrasada, som original de volta", `${base}${server}`);
      });
  }

  // The -0.5 s / +0.5 s buttons: manual fine-tuning from here on.
  nudgeOffset(seconds) {
    this.autoOffset = false;
    this.serverSearch = null;
    const next = Math.round((this.offset + Number(seconds || 0)) * 10) / 10;
    this.applyOffset(next);
    this.setStatus("manual");
    return this.offset;
  }

  enableAutoOffset() {
    this.autoOffset = true;
    this.lastEstimateAt = 0;
    this.listenedMs = 0;
    this.setStatus(this.graph ? "listening" : "manual-only");
    if (!this.graph) void this.findOffsetOnServer();
  }

  stop() {
    this.gen += 1;
    // The mute the person leaves the dub with stays on the movie, but only if
    // the dub actually became active; cancelling or failing mid-load must
    // restore mainWasMuted instead of inheriting dub's initial muted=true.
    const muted =
      !this.active || this.dubBlocked
        ? this.mainWasMuted
        : this.graph
          ? Boolean(this.userMuted)
          : this.dub && !this.originalHeld
            ? Boolean(this.dub.muted)
            : this.mainWasMuted;
    this.starvedSince = null;
    this.originalHeld = false;
    this.behindSince = null;
    if (this.cueTimer) clearTimeout(this.cueTimer);
    this.cueTimer = null;
    this.cueAt = null;
    this.dubStalled = false;
    this.dubCatchUps = 0;
    if (this.timer) clearInterval(this.timer);
    if (this.sampler) clearInterval(this.sampler);
    this.timer = null;
    this.sampler = null;
    this.listeners.forEach(([eventName, handler]) =>
      this.main?.removeEventListener(eventName, handler)
    );
    this.listeners = [];
    const doc = globalThis.document;
    (this.docListeners || []).forEach(([eventName, handler]) =>
      doc?.removeEventListener?.(eventName, handler, true)
    );
    this.docListeners = [];
    if (this.graph) {
      Object.values(this.graph.taps || {}).forEach(dropTap);
    }
    this.graph = null;
    try {
      this.hls?.stopLoad?.();
      this.hls?.detachMedia?.();
      this.hls?.destroy?.();
    } catch (_) {
      // Already torn down.
    }
    this.hls = null;
    if (this.dub) {
      try {
        this.dub.pause();
        this.dub.removeAttribute("src");
        this.dub.load();
      } catch (_) {
        // Ignore teardown errors.
      }
      this.dub.remove();
    }
    this.dub = null;
    if (this.active && this.main) {
      mutedByDub.delete(this.main);
      this.main.muted = muted;
      this.internalRateUntil = Date.now() + 300;
      this.main.playbackRate = this.userRate;
    }
    this.active = false;
    this.dubBlocked = false;
    this.serverSearch = null;
    this.serverAnswered = false;
    this.offset = 0;
    this.ratio = 1;
    this.mainSamples = [];
    this.dubSamples = [];
    this.pictureFactor = 1;
    this.heard = false;
    this.listenedMs = 0;
  }
}
