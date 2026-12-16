// Profile chosen -> Home handoff (reference: Netflix iPad, 7.77-8.6 s, 30 fps).
// The tapped avatar is copied onto a fixed stage above the app, the picker goes
// black, the copy flies to the top-centre and grows, a thin red ring turns under
// it while the real navigation runs, then the copy shrinks away and the black
// veil lifts onto Home. The keyframes live in css/motion-fx-profileout.css.
// Pure timing and geometry live in the helpers below so they can be tested
// without a DOM. Nothing here delays the real navigation: the stage only waits
// for the route to change, and gives up by itself after a few seconds.

import { motionAllowed } from "./webMotion.js";

export const PROFILEOUT_SPEC = Object.freeze({
  flightMs: 300,
  shadeInMs: 130,
  ringDelayMs: 267,
  ringInMs: 100,
  // Time the avatar stays before it may start leaving (frame 38 of the clip).
  minHoldMs: 467,
  exitMs: 240,
  ringOutDelayMs: 33,
  ringOutMs: 100,
  revealDelayMs: 170,
  revealMs: 200,
  abortMs: 160,
  // Safety net: if the route never changes, take the stage away.
  maxWaitMs: 9000,
  // Rest spot of the avatar: centre, 31 % down; ring 68 % down.
  restYFraction: 0.3125,
  ringYFraction: 0.683,
  restScale: 1.72,
  minRestPx: 96,
  maxRestPx: 168,
  ringRatio: 0.52,
  minRingPx: 36,
  maxRingPx: 72,
  strokeRatio: 0.055
});

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

// Where the avatar ends up and how big, from the viewport and the tapped
// avatar's rectangle ({ left, top, width, height }).
export function restGeometry(viewW, viewH, rect, spec = PROFILEOUT_SPEC) {
  const w = Math.max(1, num(viewW, 1));
  const h = Math.max(1, num(viewH, 1));
  const width = Math.max(1, num(rect?.width, 1));
  const height = Math.max(1, num(rect?.height, width));
  const srcX = num(rect?.left) + width / 2;
  const srcY = num(rect?.top) + height / 2;
  const restSize = clamp(width * spec.restScale, spec.minRestPx, spec.maxRestPx);
  const restScale = restSize / width;
  const restX = w / 2;
  const restY = h * spec.restYFraction;
  const ringSize = Math.round(clamp(restSize * spec.ringRatio, spec.minRingPx, spec.maxRingPx));
  // On a short window keep the ring clear of the avatar.
  const ringY = Math.max(h * spec.ringYFraction, restY + restSize / 2 + ringSize / 2 + 24);
  return {
    dx: restX - srcX,
    dy: restY - srcY,
    restSize,
    restScale,
    restX,
    restY,
    ringSize,
    ringX: restX,
    ringY,
    stroke: Math.max(2, Math.round(ringSize * spec.strokeRatio * 2) / 2)
  };
}

// How long the avatar must still wait before it may leave.
export function exitDelayMs(elapsedMs, spec = PROFILEOUT_SPEC) {
  return Math.max(0, spec.minHoldMs - Math.max(0, num(elapsedMs)));
}

// From the moment the exit starts until the stage can be removed.
export function exitTotalMs(spec = PROFILEOUT_SPEC) {
  return (
    Math.max(
      spec.exitMs,
      spec.revealDelayMs + spec.revealMs,
      spec.ringOutDelayMs + spec.ringOutMs
    ) + 60
  );
}

export function shouldGiveUp(elapsedMs, spec = PROFILEOUT_SPEC) {
  return num(elapsedMs) >= spec.maxWaitMs;
}

// ---------------------------------------------------------------- DOM part

function constrained(root) {
  return root.classList.contains("performance-constrained");
}

function buildStage(doc, card, geo, rect, view) {
  const stage = doc.createElement("div");
  stage.className = "nv-fx-po-stage";
  stage.setAttribute("aria-hidden", "true");
  stage.style.setProperty("--po-dx", `${geo.dx.toFixed(1)}px`);
  stage.style.setProperty("--po-dy", `${geo.dy.toFixed(1)}px`);
  stage.style.setProperty("--po-rs", geo.restScale.toFixed(4));
  stage.style.setProperty("--po-w", `${view.w}px`);
  stage.style.setProperty("--po-h", `${view.h}px`);

  const shade = doc.createElement("div");
  shade.className = "nv-fx-po-shade";

  const avatar = doc.createElement("div");
  avatar.className = "nv-fx-po-avatar";
  avatar.style.left = `${rect.left}px`;
  avatar.style.top = `${rect.top}px`;
  avatar.style.width = `${rect.width}px`;
  avatar.style.height = `${rect.height}px`;
  const ring = card.querySelector(".profile-avatar-ring");
  const face = card.querySelector(".profile-avatar");
  try {
    avatar.style.borderRadius = globalThis.getComputedStyle(ring).borderTopLeftRadius || "";
  } catch (_) {}
  if (face?.style?.background) avatar.style.background = face.style.background;
  const img = card.querySelector(".profile-avatar-image");
  if (img) {
    const copy = doc.createElement("img");
    copy.alt = "";
    copy.decoding = "sync";
    copy.src = img.currentSrc || img.src;
    avatar.appendChild(copy);
  } else {
    avatar.textContent = String(face?.textContent || "").trim();
    avatar.style.fontSize = `${Math.round(rect.width * 0.42)}px`;
  }

  const spinner = doc.createElement("div");
  spinner.className = "nv-fx-po-ring";
  spinner.style.width = `${geo.ringSize}px`;
  spinner.style.height = `${geo.ringSize}px`;
  spinner.style.left = `${(geo.ringX - geo.ringSize / 2).toFixed(1)}px`;
  spinner.style.top = `${(geo.ringY - geo.ringSize / 2).toFixed(1)}px`;
  spinner.style.setProperty("--po-stroke", `${geo.stroke}px`);

  stage.append(shade, avatar, spinner);
  return stage;
}

export function installProfileOut(doc = globalThis.document) {
  const root = doc?.documentElement;
  if (!root || root.__nvFxProfileOut || !motionAllowed(root)) return () => {};
  root.__nvFxProfileOut = true;

  let cardObserver = null;
  let observedHost = null;
  let run = null;

  const detachCards = () => {
    cardObserver?.disconnect();
    cardObserver = null;
    observedHost = null;
  };

  const finish = () => {
    if (!run) return;
    const current = run;
    run = null;
    clearTimeout(current.giveUpTimer);
    clearTimeout(current.exitTimer);
    clearTimeout(current.endTimer);
    current.cardWatch?.disconnect();
    current.stage.remove();
    root.classList.remove("nv-fx-po-on");
  };

  const leave = () => {
    if (!run || run.leaving) return;
    run.leaving = true;
    run.stage.classList.add("is-exit");
    run.endTimer = setTimeout(finish, exitTotalMs());
  };

  const abort = () => {
    if (!run || run.leaving) return;
    run.leaving = true;
    root.classList.remove("nv-fx-po-on");
    run.stage.classList.add("is-abort");
    run.endTimer = setTimeout(finish, PROFILEOUT_SPEC.abortMs + 60);
  };

  // The route changed (profile screen is gone): leave when the hold is over.
  const routeReady = () => {
    if (!run || run.leaving || run.ready) return;
    run.ready = true;
    // Two frames so Home has painted its first layout under the veil.
    globalThis.requestAnimationFrame?.(() =>
      globalThis.requestAnimationFrame?.(() => {
        if (!run) return;
        const wait = exitDelayMs(performance.now() - run.startedAt);
        run.exitTimer = setTimeout(leave, wait);
      })
    );
    if (!globalThis.requestAnimationFrame) {
      run.exitTimer = setTimeout(leave, exitDelayMs(Date.now() - run.startedAt));
    }
  };

  const begin = (card) => {
    if (run || !motionAllowed(root) || constrained(root)) return;
    const ringEl = card.querySelector(".profile-avatar-ring");
    const rect = ringEl?.getBoundingClientRect?.();
    if (!rect || rect.width < 8 || rect.height < 8) return;
    const view = {
      w: globalThis.innerWidth || root.clientWidth,
      h: globalThis.innerHeight || root.clientHeight
    };
    const geo = restGeometry(view.w, view.h, rect);
    const stage = buildStage(doc, card, geo, rect, view);
    root.classList.add("nv-fx-po-on");
    doc.body.appendChild(stage);
    run = { stage, startedAt: performance.now(), leaving: false, ready: false };
    run.giveUpTimer = setTimeout(leave, PROFILEOUT_SPEC.maxWaitMs);
    // A failed activation removes the class again while still on the picker.
    run.cardWatch = new MutationObserver(() => {
      if (!card.classList.contains("is-activating") && root.classList.contains("nv-on-profiles"))
        abort();
    });
    run.cardWatch.observe(card, { attributes: true, attributeFilter: ["class"] });
  };

  const onCardClass = (records) => {
    for (const record of records) {
      const node = record.target;
      if (node?.classList?.contains("is-activating") && node.classList.contains("profile-card")) {
        begin(node);
        return;
      }
    }
  };

  const syncRoute = () => {
    const onProfiles = root.classList.contains("nv-on-profiles");
    if (onProfiles) {
      const host = doc.getElementById("profileSelection");
      if (host && host !== observedHost) {
        detachCards();
        observedHost = host;
        cardObserver = new MutationObserver(onCardClass);
        cardObserver.observe(host, { attributes: true, subtree: true, attributeFilter: ["class"] });
      }
    } else {
      detachCards();
      if (run) routeReady();
    }
  };

  const rootObserver = new MutationObserver(syncRoute);
  rootObserver.observe(root, { attributes: true, attributeFilter: ["class"] });
  syncRoute();

  return () => {
    rootObserver.disconnect();
    detachCards();
    finish();
    root.__nvFxProfileOut = false;
  };
}
