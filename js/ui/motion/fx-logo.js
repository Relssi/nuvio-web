// Logo intro splash. Measured on the reference (Netflix iPad launch, 1.7-4.5 s):
// mark pops in (~0.35 s), holds, wordmark sweeps left to right (~1.1 s), holds,
// then dims while a spinner fades in and the screen hands off (~0.5 s).
import { motionAllowed } from "./webMotion.js";

export const LOGO_SESSION_KEY = "nvLogoIntroDone";
export const OVERLAY_ID = "nvLogoIntro";
const MARK_SRC = "assets/brand/vips-club-icon.svg";
const WORD_SRC = "assets/brand/vips-club-logo.svg";

export const TIMING = Object.freeze({
  markIn: 380,
  markHold: 420,
  sweep: 1100,
  defaultHold: 500,
  fade: 500,
  out: 400,
  skipOut: 180
});

function clampHold(holdMs) {
  const n = Number(holdMs);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 4000) : TIMING.defaultHold;
}

// Pure: every moment of the intro in ms from its start.
export function buildTimeline(holdMs = TIMING.defaultHold) {
  const hold = clampHold(holdMs);
  const sweepStart = TIMING.markIn + TIMING.markHold;
  const sweepEnd = sweepStart + TIMING.sweep;
  const fadeStart = sweepEnd + hold;
  const fadeEnd = fadeStart + TIMING.fade;
  return {
    markIn: TIMING.markIn,
    markOut: TIMING.markHold,
    sweepStart,
    sweepEnd,
    fadeStart,
    fadeEnd,
    total: fadeEnd + TIMING.out
  };
}

// Pure: should the intro run at boot?
export function shouldPlayIntro({ done = false, motion = true, tv = false, hasDom = true } = {}) {
  return Boolean(hasDom && motion && !tv && !done);
}

// Pure: left-to-right reveal fraction (0..1) at time t, same easing as the CSS sweep.
export function sweepProgress(t, holdMs = TIMING.defaultHold) {
  const { sweepStart, sweepEnd } = buildTimeline(holdMs);
  const x = Math.min(Math.max((t - sweepStart) / (sweepEnd - sweepStart), 0), 1);
  return cubicBezier(0.45, 0.05, 0.35, 1, x);
}

export function cubicBezier(x1, y1, x2, y2, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  let t = x;
  for (let i = 0; i < 8; i += 1) {
    const dx = ((ax * t + bx) * t + cx) * t - x;
    const d = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(dx) < 1e-5 || !d) break;
    t -= dx / d;
  }
  return ((ay * t + by) * t + cy) * t;
}

function isTv(root) {
  return (
    root.classList.contains("tizen-tv") ||
    root.classList.contains("webos-tv") ||
    root.classList.contains("legacy-tizen")
  );
}

function readDone() {
  try {
    return globalThis.sessionStorage?.getItem(LOGO_SESSION_KEY) === "1";
  } catch (_) {
    return false;
  }
}

function writeDone() {
  try {
    globalThis.sessionStorage?.setItem(LOGO_SESSION_KEY, "1");
  } catch (_) {}
}

let active = null;

export function playLogoIntro({ onDone, holdMs = TIMING.defaultHold } = {}) {
  if (active) return active.promise;
  const doc = globalThis.document;
  if (!doc?.body) {
    onDone?.();
    return Promise.resolve();
  }
  const tl = buildTimeline(holdMs);
  const el = doc.createElement("div");
  el.id = OVERLAY_ID;
  el.setAttribute("role", "presentation");
  el.setAttribute("aria-hidden", "true");
  const s = el.style;
  s.setProperty("--nv-li-mark-in", `${tl.markIn}ms`);
  s.setProperty("--nv-li-mark-out", `${tl.markOut}ms`);
  s.setProperty("--nv-li-sweep-start", `${tl.sweepStart}ms`);
  s.setProperty("--nv-li-sweep", `${tl.sweepEnd - tl.sweepStart}ms`);
  s.setProperty("--nv-li-fade-start", `${tl.fadeStart}ms`);
  s.setProperty("--nv-li-fade", `${TIMING.fade}ms`);
  s.setProperty("--nv-li-out", `${TIMING.out}ms`);
  el.innerHTML =
    `<div class="nv-li-stage">` +
    `<img class="nv-li-mark" src="${MARK_SRC}" alt="" draggable="false">` +
    `<img class="nv-li-word" src="${WORD_SRC}" alt="" draggable="false">` +
    `<span class="nv-li-spin"></span></div>`;
  writeDone();
  doc.body.appendChild(el);

  let finished = false;
  let timers = [];
  let resolveFn;
  const promise = new Promise((r) => {
    resolveFn = r;
  });

  const finish = () => {
    if (finished) return;
    finished = true;
    timers.forEach(clearTimeout);
    doc.removeEventListener("keydown", onKey, true);
    el.remove();
    active = null;
    try {
      onDone?.();
    } catch (_) {}
    resolveFn();
  };
  const leave = (ms) => {
    if (finished || el.classList.contains("nv-li-out")) return;
    timers.forEach(clearTimeout);
    el.style.setProperty("--nv-li-out", `${ms}ms`);
    el.classList.add("nv-li-out");
    timers = [setTimeout(finish, ms + 30)];
  };
  const skip = (event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    leave(TIMING.skipOut);
  };
  function onKey(event) {
    if (event.key === "Escape" || event.key === "Esc") skip(event);
  }
  el.addEventListener("click", skip);
  el.addEventListener("touchstart", skip, { passive: false });
  doc.addEventListener("keydown", onKey, true);
  // Overlay fades out at the end of the dim; the loader beneath is already mounted.
  timers.push(setTimeout(() => leave(TIMING.out), tl.fadeEnd));
  active = { promise };
  return promise;
}

let installed = false;

export function installLogo() {
  if (installed) return;
  const doc = globalThis.document;
  if (!doc?.documentElement) return;
  installed = true;
  const root = doc.documentElement;
  if (
    !shouldPlayIntro({
      done: readDone(),
      motion: motionAllowed(root),
      tv: isTv(root),
      hasDom: Boolean(doc.body)
    })
  ) {
    return;
  }
  playLogoIntro();
}
