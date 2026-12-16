// Profile picker entrance (reference: Netflix iPad, 4.8-5.5 s).
// Measured from the recording: the whole screen grows from 0.88 to 1 and fades
// in over about 450 ms with a soft ease-out; the tiles rise 8 px and fade in
// one after another from the RIGHT to the LEFT (about 50 ms apart); the title
// arrives just before them and the small buttons last.
// Pure timing lives in the helpers below so it can be tested without a DOM.

import { motionAllowed } from "./webMotion.js";

export const PROFILEIN_SPEC = Object.freeze({
  screenMs: 450,
  screenDelayMs: 40,
  titleMs: 320,
  titleDelayMs: 110,
  tileMs: 340,
  tileBaseDelayMs: 90,
  tileStaggerMs: 50,
  maxStaggered: 8,
  footerMs: 300,
  footerExtraMs: 80
});

// Delay of one tile. Index 0 is the first tile on the left; the LAST tile
// starts first, like the reference (Editar first, Debora last).
export function tileDelayMs(index, count, spec = PROFILEIN_SPEC) {
  const total = Math.max(0, Math.floor(Number(count) || 0));
  const i = Math.max(0, Math.min(total - 1, Math.floor(Number(index) || 0)));
  if (!total) return spec.tileBaseDelayMs;
  const fromRight = Math.min(total - 1 - i, spec.maxStaggered);
  return spec.tileBaseDelayMs + fromRight * spec.tileStaggerMs;
}

export function footerDelayMs(count, spec = PROFILEIN_SPEC) {
  const n = Math.max(0, Math.min(Math.floor(Number(count) || 0) - 1, spec.maxStaggered));
  return spec.tileBaseDelayMs + n * spec.tileStaggerMs + spec.footerExtraMs;
}

// When everything has settled, so the helper class can be removed.
export function totalDurationMs(count, spec = PROFILEIN_SPEC) {
  const last = Math.max(
    spec.screenDelayMs + spec.screenMs,
    spec.titleDelayMs + spec.titleMs,
    footerDelayMs(count, spec) + spec.footerMs,
    spec.tileBaseDelayMs +
      Math.min(Math.max(count - 1, 0), spec.maxStaggered) * spec.tileStaggerMs +
      spec.tileMs
  );
  return last + 80;
}

export function installProfileIn(doc = globalThis.document) {
  const root = doc?.documentElement;
  if (!root || root.__nvProfileIn) return () => {};
  if (!motionAllowed(root)) return () => {};
  const host = doc.getElementById("profileSelection");
  if (!host) return () => {};
  root.__nvProfileIn = true;

  let armed = true; // the next picker drawn after it was hidden plays the entrance
  let timer = 0;

  const play = () => {
    const screen = host.querySelector(":scope > .profile-screen");
    if (!screen) return;
    const cards = host.querySelectorAll(
      ".profile-grid .profile-card, .profile-grid-compact .profile-card"
    );
    const count = cards.length;
    cards.forEach((card, i) => card.style.setProperty("--pfx-delay", `${tileDelayMs(i, count)}ms`));
    host.style.setProperty("--pfx-footer-delay", `${footerDelayMs(count)}ms`);
    host.classList.remove("pfx-in");
    void host.offsetWidth;
    host.classList.add("pfx-in");
    clearTimeout(timer);
    timer = setTimeout(() => host.classList.remove("pfx-in"), totalDurationMs(count));
  };

  const observer = new MutationObserver((records) => {
    let drew = false;
    for (const record of records) {
      if (record.type === "attributes") {
        if (host.style.display === "none") armed = true;
      } else if (record.addedNodes.length) {
        drew = true;
      }
    }
    if (!drew || !armed) return;
    if (root.classList.contains("performance-constrained") || !motionAllowed(root)) return;
    if (host.style.display === "none") return;
    armed = false;
    play();
  });
  // Only the container itself: never the subtree.
  observer.observe(host, { childList: true, attributes: true, attributeFilter: ["style"] });
  // The picker may already be on screen when this runs.
  if (host.querySelector(":scope > .profile-screen") && host.style.display !== "none") {
    armed = false;
    play();
  }

  return () => {
    observer.disconnect();
    clearTimeout(timer);
    host.classList.remove("pfx-in");
    root.__nvProfileIn = false;
  };
}
