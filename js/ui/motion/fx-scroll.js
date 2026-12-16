// Scroll-linked Home behaviour. Measured on the reference (Netflix iPad Home
// scroll, 10.7-15.0 s): the title bar turns into a blurred dark bar within the
// first ~80 px, the chips row slides away while scrolling down and comes back
// at the first upward move, the highlight fades while it leaves the screen.
import { motionAllowed } from "./webMotion.js";

export const SCROLL_CLASS = "nv-fx-scroll";
export const SCROLLING_CLASS = "nv-is-scrolling";

export const TUNING = Object.freeze({
  barRamp: 60, // px of scroll until the bar background is fully opaque
  blurLead: 30, // px before the rows touch the header where the blur starts
  chipsHideAfter: 60, // never hide the chips above this scroll position
  hideDelta: 14, // px scrolled down in one go that hides the chips
  showDelta: 8, // px scrolled up in one go that brings them back
  topSnap: 10, // at or above this the chips are always visible
  scrolledAfter: 8,
  idleMs: 160,
  maxTop: 4000
});

const clamp01 = (n) => (n < 0 ? 0 : n > 1 ? 1 : n);

export function barProgress(top, ramp = TUNING.barRamp) {
  const t = Number(top);
  if (!Number.isFinite(t) || ramp <= 0) return 0;
  return Math.round(clamp01(t / ramp) * 100) / 100;
}

export function heroProgress(top, heroHeight) {
  const t = Number(top);
  const h = Number(heroHeight);
  if (!Number.isFinite(t) || !Number.isFinite(h) || h <= 0) return 0;
  return Math.round(clamp01(t / h) * 100) / 100;
}

// Pure state machine. `anchor` is the scroll position where the current
// direction started, so small jitters do not flip the chips.
export function nextScrollState(prev, top, tuning = TUNING) {
  const state = prev || { anchor: 0, last: 0, dir: 0, hideChips: false };
  const y = Math.max(0, Math.min(Number(top) || 0, tuning.maxTop));
  const moved = y === state.last ? 0 : y > state.last ? 1 : -1;
  let { anchor, dir, hideChips } = state;
  if (moved !== 0 && moved !== dir) {
    dir = moved;
    anchor = state.last;
  }
  if (y <= tuning.topSnap) {
    hideChips = false;
    anchor = y;
  } else if (dir === 1 && y > tuning.chipsHideAfter && y - anchor >= tuning.hideDelta) {
    hideChips = true;
  } else if (dir === -1 && anchor - y >= tuning.showDelta) {
    hideChips = false;
  }
  return {
    anchor,
    last: y,
    dir,
    hideChips,
    scrolled: y > tuning.scrolledAfter,
    bar: barProgress(y, tuning.barRamp)
  };
}

const isScroller = (node) =>
  node?.nodeType === 1 &&
  (node.classList.contains("home-main") || node.classList.contains("home-modern-rows-viewport"));

export function installScroll() {
  const doc = globalThis.document;
  const root = doc?.documentElement;
  if (!root || !motionAllowed(root)) return () => {};
  if (root.classList.contains(SCROLL_CLASS)) return () => {};
  root.classList.add(SCROLL_CLASS);

  let frame = 0;
  let pending = null;
  let idleTimer = 0;
  let shell = null;
  let heroH = 0;
  let headerH = 100;
  let varsHost = null;
  let state = null;
  let written = { scroll: -1, bar: -1, hero: -1 };
  let remeasure = true;

  const resetShell = () => {
    if (shell?.isConnected) {
      shell.classList.remove("nv-chips-hidden", "nv-scrolled");
      for (const node of [shell, varsHost]) {
        node?.style?.removeProperty("--nv-scroll");
        node?.style?.removeProperty("--nv-bar");
        node?.style?.removeProperty("--nv-hero");
      }
    }
    varsHost = null;
    state = null;
    written = { scroll: -1, bar: -1, hero: -1 };
  };

  const tick = () => {
    frame = 0;
    const target = pending;
    pending = null;
    if (!target?.isConnected) return;
    const nextShell = target.closest(".home-screen-shell");
    if (!nextShell) return;
    if (nextShell !== shell) {
      resetShell();
      shell = nextShell;
      remeasure = true;
    }
    if (remeasure || !heroH || !varsHost?.isConnected) {
      // As variaveis ficam so no destaque (quem as usa mora dentro dele): escrever
      // no shell inteiro reestilizava as ~2700 capas a cada quadro de rolagem (B167).
      varsHost = shell.querySelector(".home-hero-modern") || shell;
      heroH = varsHost.offsetHeight || 0;
      headerH = shell.querySelector(".home-phone-top")?.offsetHeight || 100;
      remeasure = false;
    }
    const top = Math.max(0, Math.round(target.scrollTop));
    state = nextScrollState(state, top);
    // O fundo desfocado so aparece quando as fileiras de filmes chegam na altura
    // do cabecalho; sobre o destaque o cabecalho fica limpo (B158).
    const blurStart = heroH > 0 ? Math.max(0, heroH - headerH - TUNING.blurLead) : 0;
    state = { ...state, bar: barProgress(top - blurStart, TUNING.barRamp) };
    const hero = heroProgress(top, heroH);
    if (written.scroll !== top) {
      varsHost.style.setProperty("--nv-scroll", String(Math.min(top, TUNING.maxTop)));
      written.scroll = top;
    }
    if (written.bar !== state.bar) {
      varsHost.style.setProperty("--nv-bar", String(state.bar));
      written.bar = state.bar;
    }
    if (written.hero !== hero) {
      varsHost.style.setProperty("--nv-hero", String(hero));
      written.hero = hero;
    }
    shell.classList.toggle("nv-chips-hidden", state.hideChips);
    shell.classList.toggle("nv-scrolled", state.scrolled);
  };

  const onScroll = (event) => {
    const target = event.target;
    if (!isScroller(target)) return;
    pending = target;
    if (!frame) frame = requestAnimationFrame(tick);
    if (!root.classList.contains(SCROLLING_CLASS)) root.classList.add(SCROLLING_CLASS);
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => root.classList.remove(SCROLLING_CLASS), TUNING.idleMs);
  };
  const onResize = () => {
    remeasure = true;
  };

  doc.addEventListener("scroll", onScroll, { capture: true, passive: true });
  globalThis.addEventListener?.("resize", onResize, { passive: true });

  return () => {
    doc.removeEventListener("scroll", onScroll, { capture: true });
    globalThis.removeEventListener?.("resize", onResize);
    if (frame) cancelAnimationFrame(frame);
    clearTimeout(idleTimer);
    resetShell();
    root.classList.remove(SCROLL_CLASS, SCROLLING_CLASS);
  };
}
