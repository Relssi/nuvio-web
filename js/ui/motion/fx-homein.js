// Home entrance (reference: Netflix iPad, 8.3-9.0 s, after the profile is picked).
// Measured from the 30 fps recording: there is NO travel and no scale. Everything
// is a plain opacity fade, staged in three beats over about 600 ms:
//   1. 8.35-8.55 s  shell: top bar, chips, hero text and buttons, row titles and
//                   the floating bottom bar fade in together (~220 ms).
//   2. 8.45-8.75 s  pictures: the hero backdrop (~300 ms, starts ~90 ms late)
//                   and, a hair later, the posters of every row (~300 ms). Until
//                   then the posters are dark placeholders with the play badge.
//   3. 8.8-9.0 s    the small profile picture inside the bottom bar fades last.
// The posters of one row arrive together (no visible stagger).
// Pure timing lives in the helpers below so it can be tested without a DOM.

import { motionAllowed } from "./webMotion.js";

export const HOMEIN_SPEC = Object.freeze({
  shellMs: 220,
  shellDelayMs: 0,
  heroMediaMs: 300,
  heroMediaDelayMs: 90,
  postersMs: 300,
  postersDelayMs: 130,
  avatarMs: 260,
  avatarDelayMs: 420,
  // How long the helper class stays on #home. Posters of rows drawn later fade
  // in with the same animation while it is there.
  windowMs: 1700,
  // A Home drawn this long after the picker was left (or the app started) is
  // not "the entrance" any more.
  armMs: 15000
});

export function totalDurationMs(spec = HOMEIN_SPEC) {
  return Math.max(
    spec.shellDelayMs + spec.shellMs,
    spec.heroMediaDelayMs + spec.heroMediaMs,
    spec.postersDelayMs + spec.postersMs,
    spec.avatarDelayMs + spec.avatarMs
  );
}

// Whether a freshly drawn Home should play the entrance.
export function shouldPlay({ armedAt, now, hostVisible = true, spec = HOMEIN_SPEC } = {}) {
  if (!hostVisible) return false;
  if (!Number.isFinite(armedAt) || !Number.isFinite(now)) return false;
  const age = now - armedAt;
  return age >= 0 && age <= spec.armMs;
}

// Custom properties the stylesheet reads (its fallbacks are the same numbers).
export function cssVars(spec = HOMEIN_SPEC) {
  return {
    "--hin-shell-ms": `${spec.shellMs}ms`,
    "--hin-shell-delay": `${spec.shellDelayMs}ms`,
    "--hin-hero-ms": `${spec.heroMediaMs}ms`,
    "--hin-hero-delay": `${spec.heroMediaDelayMs}ms`,
    "--hin-posters-ms": `${spec.postersMs}ms`,
    "--hin-posters-delay": `${spec.postersDelayMs}ms`,
    "--hin-avatar-ms": `${spec.avatarMs}ms`,
    "--hin-avatar-delay": `${spec.avatarDelayMs}ms`
  };
}

export function installHomeIn(doc = globalThis.document) {
  const root = doc?.documentElement;
  if (!root || root.__nvHomeIn) return () => {};
  if (!motionAllowed(root)) return () => {};
  const home = doc.getElementById("home");
  if (!home) return () => {};
  root.__nvHomeIn = true;

  const picker = doc.getElementById("profileSelection");
  // Armed at start (the app opening straight on Home plays it) and again every
  // time the profile picker is left.
  let armedAt = Date.now();
  let pickerShown = Boolean(picker && picker.style.display !== "none" && picker.firstElementChild);
  let timer = 0;

  const play = () => {
    for (const [name, value] of Object.entries(cssVars())) home.style.setProperty(name, value);
    home.classList.remove("hin-first");
    void home.offsetWidth;
    home.classList.add("hin-first");
    clearTimeout(timer);
    timer = setTimeout(() => home.classList.remove("hin-first"), HOMEIN_SPEC.windowMs);
  };

  const homeObserver = new MutationObserver((records) => {
    let drew = false;
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === 1 && node.classList?.contains("home-shell")) drew = true;
      }
    }
    if (!drew || armedAt === 0) return;
    if (root.classList.contains("performance-constrained") || !motionAllowed(root)) return;
    const visible = home.style.display !== "none";
    if (!shouldPlay({ armedAt, now: Date.now(), hostVisible: visible })) return;
    armedAt = 0;
    play();
  });
  // Only the container's own children: never the subtree.
  homeObserver.observe(home, { childList: true });

  let pickerObserver = null;
  if (picker) {
    pickerObserver = new MutationObserver(() => {
      const shown = picker.style.display !== "none" && Boolean(picker.firstElementChild);
      if (shown) {
        pickerShown = true;
      } else if (pickerShown) {
        pickerShown = false;
        armedAt = Date.now();
      }
    });
    pickerObserver.observe(picker, {
      childList: true,
      attributes: true,
      attributeFilter: ["style"]
    });
  }

  // Home may already be drawn when this runs (it is the first thing on screen).
  if (home.querySelector(":scope > .home-shell")) {
    const visible = home.style.display !== "none";
    if (visible && !pickerShown && !root.classList.contains("performance-constrained")) {
      armedAt = 0;
      play();
    }
  }

  return () => {
    homeObserver.disconnect();
    pickerObserver?.disconnect();
    clearTimeout(timer);
    home.classList.remove("hin-first");
    root.__nvHomeIn = false;
  };
}
