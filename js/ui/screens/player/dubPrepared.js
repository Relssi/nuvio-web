// The dubbed sound loaded before Play is pressed (B207): a hidden, silent
// <video> holds the voice already open and buffered, and the player takes it
// instead of loading the file again.
import { isLiteMode, isTvBrowser } from "../../../core/diagnostics/liteMode.js";
import { loadStreamingLibs } from "../../../runtime/loadStreamingLibs.js";

const READY_AHEAD_S = 3;
// A voice that takes longer than this is dead: the next one is tried.
const TIMEOUT_MS = 28000;
const POLL_MS = 300;

let held = null;

// B391: a TV has one video decoder. A second <video> for the voice stops it, or
// the movie; an <audio> element only takes the sound.
export function dubElementTag(win = globalThis) {
  return isTvBrowser(win) ? "audio" : "video";
}

function discard(entry) {
  if (!entry) return;
  try {
    entry.hls?.stopLoad?.();
    entry.hls?.detachMedia?.();
    entry.hls?.destroy?.();
    entry.element.pause();
    entry.element.removeAttribute("src");
    entry.element.load();
    entry.element.remove();
  } catch (_) {
    // Already gone.
  }
}

export function dropPreparedDub() {
  discard(held);
  held = null;
}

export function hasPreparedDub() {
  return Boolean(held);
}

export function isDubPrepared(url) {
  return Boolean(url && held?.url === url && held.ready);
}

// The element (and its hls.js) for this link, now owned by the caller.
export function takePreparedDub(url) {
  if (!held || !url || held.url !== url || !held.ready) return null;
  const { element, hls } = held;
  held = null;
  return { element, hls };
}

function ahead(media) {
  const now = Number(media.currentTime || 0);
  const ranges = media.buffered;
  for (let i = 0; i < (ranges?.length || 0); i += 1) {
    if (ranges.start(i) <= now + 0.25 && ranges.end(i) >= now) return ranges.end(i) - now;
  }
  return 0;
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// How long the loaded voice is, in seconds; 0 when not known.
export function heldDubDuration(url) {
  const seconds = held?.url === url ? Number(held.element.duration) : 0;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

// A voice much shorter or longer than the film is another film or half of it (B212).
export function fitsRuntime(seconds, runtimeS) {
  if (!(seconds > 0) || !(runtimeS > 0)) return true;
  return Math.abs(seconds - runtimeS) <= runtimeS * 0.2;
}

function isApple() {
  return /iPhone|iPad|iPod/i.test(String(globalThis.navigator?.userAgent || ""));
}

// Waits for a few seconds of sound at startAt. Safari reports little of what it
// buffered, so there "can play on" is enough.
async function loadAt(entry, startAt, deadline, failed) {
  const element = entry.element;
  let placed = false;
  while (Date.now() < deadline && !failed()) {
    await wait(POLL_MS);
    if (held !== entry) return false;
    if (element.readyState < 1) continue;
    if (!placed) {
      placed = true;
      if (Math.abs(Number(element.currentTime || 0) - startAt) > 1) {
        element.currentTime = Math.max(0, startAt);
        void Promise.resolve(element.play?.()).catch(() => {});
      }
      continue;
    }
    if (element.seeking) continue;
    if (ahead(element) >= READY_AHEAD_S || (isApple() && element.readyState >= 3)) {
      element.pause();
      entry.ready = true;
      return true;
    }
  }
  return false;
}

// True once the voice is open with a few seconds loaded at startAt. The same
// link asked for again is only moved there (B212).
export async function holdDub(url, startAt = 0, doc = globalThis.document) {
  if (!url || !doc?.createElement) return false;
  if (held?.url === url && held.ready) {
    const entry = held;
    if (Math.abs(Number(entry.element.currentTime || 0) - startAt) <= 1) return true;
    entry.ready = false;
    void Promise.resolve(entry.element.play?.()).catch(() => {});
    if (await loadAt(entry, startAt, Date.now() + TIMEOUT_MS, () => false)) return true;
    if (held === entry) dropPreparedDub();
    return false;
  }
  dropPreparedDub();
  const element = doc.createElement(dubElementTag());
  const entry = { url, element, hls: null, ready: false };
  held = entry;
  element.playsInline = true;
  element.preload = "auto";
  element.muted = true;
  element.disableRemotePlayback = true;
  element.setAttribute("muted", "");
  element.setAttribute("playsinline", "");
  element.setAttribute("webkit-playsinline", "");
  element.setAttribute("aria-hidden", "true");
  element.style.cssText =
    "position:fixed;width:1px;height:1px;left:-10px;top:-10px;opacity:0;pointer-events:none;";
  doc.body.appendChild(element);
  let failed = false;
  const isHls = /\.m3u8(\?|$)/i.test(url) || /\/hls\b|request_hls/i.test(url);
  const nativeHls = isApple() && element.canPlayType?.("application/vnd.apple.mpegurl");
  if (isHls && !nativeHls) {
    await loadStreamingLibs({ hls: true, dash: false }).catch(() => {});
    const Hls = globalThis.Hls;
    if (held !== entry) return false;
    if (Hls?.isSupported?.()) {
      entry.hls = new Hls({
        maxBufferLength: isLiteMode() ? 30 : 90,
        maxMaxBufferLength: isLiteMode() ? 45 : 120,
        backBufferLength: isLiteMode() ? 5 : 30
      });
      entry.hls.on?.(Hls.Events?.ERROR, (_, data) => {
        if (data?.fatal) failed = true;
      });
      entry.hls.loadSource(url);
      entry.hls.attachMedia(element);
    } else {
      element.src = url;
    }
  } else {
    // Asked for with permission to read it, like the player does (B202).
    if (!isHls && !isApple()) element.crossOrigin = "anonymous";
    element.src = url;
  }
  let plain = isHls || isApple();
  element.addEventListener("error", () => {
    if (held !== entry) return;
    if (!plain) {
      plain = true;
      element.crossOrigin = null;
      element.removeAttribute("crossorigin");
      element.src = url;
      void Promise.resolve(element.play?.()).catch(() => {});
    } else {
      failed = true;
    }
  });
  void Promise.resolve(element.play?.()).catch(() => {});
  if (await loadAt(entry, startAt, Date.now() + TIMEOUT_MS, () => failed)) return true;
  if (held === entry) dropPreparedDub();
  return false;
}
