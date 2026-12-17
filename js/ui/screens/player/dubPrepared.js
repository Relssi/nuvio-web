// The dubbed sound loaded before Play is pressed (B207): a hidden, silent
// <video> holds the voice already open and buffered, and the player takes it
// instead of loading the file again.
import { loadStreamingLibs } from "../../../runtime/loadStreamingLibs.js";

const READY_AHEAD_S = 3;
const TIMEOUT_MS = 55000;
const POLL_MS = 300;

let held = null;

function discard(entry) {
  if (!entry) return;
  try {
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

// True once the voice is open with a few seconds loaded at startAt.
export async function holdDub(url, startAt = 0, doc = globalThis.document) {
  if (!url || !doc?.createElement) return false;
  // iPhone only plays the element touched by the tap: nothing to load ahead.
  if (/iPhone|iPad|iPod/i.test(String(globalThis.navigator?.userAgent || ""))) return true;
  if (held?.url === url && held.ready) return true;
  dropPreparedDub();
  const element = doc.createElement("video");
  const entry = { url, element, hls: null, ready: false };
  held = entry;
  element.playsInline = true;
  element.preload = "auto";
  element.muted = true;
  element.setAttribute("muted", "");
  element.setAttribute("playsinline", "");
  element.setAttribute("aria-hidden", "true");
  element.style.cssText =
    "position:fixed;width:1px;height:1px;left:-10px;top:-10px;opacity:0;pointer-events:none;";
  doc.body.appendChild(element);
  let failed = false;
  const isHls = /\.m3u8(\?|$)/i.test(url) || /\/hls\b|request_hls/i.test(url);
  if (isHls) {
    await loadStreamingLibs({ hls: true, dash: false }).catch(() => {});
    const Hls = globalThis.Hls;
    if (held !== entry) return false;
    if (Hls?.isSupported?.()) {
      entry.hls = new Hls({ maxBufferLength: 90, maxMaxBufferLength: 120, backBufferLength: 30 });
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
    element.crossOrigin = "anonymous";
    element.src = url;
  }
  let plain = isHls;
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
  const deadline = Date.now() + TIMEOUT_MS;
  let placed = false;
  while (Date.now() < deadline && !failed) {
    await wait(POLL_MS);
    if (held !== entry) return false;
    if (element.readyState < 1) continue;
    if (!placed) {
      placed = true;
      if (startAt > 1) element.currentTime = startAt;
      continue;
    }
    if (ahead(element) >= READY_AHEAD_S) {
      element.pause();
      entry.ready = true;
      return true;
    }
  }
  if (held === entry) dropPreparedDub();
  return false;
}
