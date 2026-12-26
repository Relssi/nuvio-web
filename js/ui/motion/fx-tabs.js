// Tab switching like the Netflix iPad app (reference 28.5-34 s): tapping a bottom
// tab dims the page under a dark skeleton (hero block, title bar, row of cards),
// the new page crossfades in with a small sideways slide towards the tab's side,
// and the Search page shows its header, chips and list together, with the
// thumbnails fading in a moment later. Measured: skeleton in 110 ms, page in
// 150 ms (ease-out), posters 240-260 ms, no stagger worth the name.
import { motionAllowed } from "./webMotion.js";

export const TAB_TIMING = {
  skeletonInMs: 110,
  skeletonOutMs: 170,
  skeletonMinMs: 240,
  skeletonMaxMs: 2200,
  enterWindowMs: 900,
  dirWindowMs: 900
};

// "fwd" when the target tab sits to the right of the current one, "back" when
// it sits to the left, "none" when it is the same tab or unknown.
export function tabDirection(fromIndex, toIndex) {
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex)) return "none";
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return "none";
  return toIndex > fromIndex ? "fwd" : "back";
}

// How much longer the skeleton must stay so it is never a flash.
export function skeletonRemainingMs(now, shownAt, minMs = TAB_TIMING.skeletonMinMs) {
  if (!Number.isFinite(now) || !Number.isFinite(shownAt)) return 0;
  return Math.max(0, minMs - (now - shownAt));
}

// Cards of a row appear almost together: the old 55 ms step is cut to a quarter.
export function tabStaggerMs(index, stepMs = 14, maxMs = 120) {
  if (!Number.isFinite(index) || index <= 0) return 0;
  return Math.min(Math.round(index * stepMs), maxMs);
}

export function isTabLayout(root) {
  const layout = root?.getAttribute?.("data-layout");
  return layout === "mobile" || layout === "tablet";
}

function buildSkeleton(doc) {
  const el = doc.createElement("div");
  el.id = "nvTabSkel";
  el.setAttribute("aria-hidden", "true");
  const cards = Array.from({ length: 7 }, () => '<i class="nv-skel-card"></i>').join("");
  el.innerHTML = `<div class="nv-skel-hero"></div><div class="nv-skel-title"></div><div class="nv-skel-row">${cards}</div>`;
  return el;
}

export function installTabs(doc = globalThis.document) {
  const root = doc?.documentElement;
  if (!root || root.__nvTabs || !motionAllowed(root)) return () => {};
  if (root.classList.contains("performance-constrained")) return () => {};
  root.__nvTabs = true;
  root.classList.add("nv-tabs");

  const skel = buildSkeleton(doc);
  doc.body.appendChild(skel);
  let shownAt = 0;
  let waiting = false;
  let hideTimer = 0;
  let failTimer = 0;
  let dirTimer = 0;
  let enterTimer = 0;

  const hideSkeleton = () => {
    waiting = false;
    clearTimeout(hideTimer);
    clearTimeout(failTimer);
    skel.classList.remove("on");
  };

  const showSkeleton = () => {
    shownAt = Date.now();
    waiting = true;
    skel.classList.add("on");
    clearTimeout(failTimer);
    failTimer = setTimeout(hideSkeleton, TAB_TIMING.skeletonMaxMs);
  };

  const onClick = (event) => {
    if (!isTabLayout(root)) return;
    const item = event.target?.closest?.(".home-sidebar .home-nav-item");
    if (!item || item.classList.contains("nv-nav-cast") || item.classList.contains("nv-nav-dl"))
      return;
    const items = Array.from(
      item
        .closest(".home-sidebar")
        .querySelectorAll(".home-nav-item:not(.nv-nav-cast):not(.nv-nav-dl)")
    );
    const from = items.findIndex((node) => node.classList.contains("selected"));
    const dir = tabDirection(from, items.indexOf(item));
    if (dir === "none") return;
    root.setAttribute("data-nv-tabdir", dir);
    clearTimeout(dirTimer);
    dirTimer = setTimeout(() => root.removeAttribute("data-nv-tabdir"), TAB_TIMING.dirWindowMs);
    showSkeleton();
  };
  doc.addEventListener("click", onClick, true);

  // Narrow: only the screens' own inline display changes, like webMotion does.
  const onScreenShown = () => {
    root.classList.add("nv-tabs-enter");
    clearTimeout(enterTimer);
    enterTimer = setTimeout(() => root.classList.remove("nv-tabs-enter"), TAB_TIMING.enterWindowMs);
    if (!waiting) return;
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideSkeleton, skeletonRemainingMs(Date.now(), shownAt));
  };
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      const el = record.target;
      if (!el.classList?.contains("screen")) continue;
      const shown = el.style.display === "block";
      if (shown && !el.__nvTabShown) onScreenShown();
      el.__nvTabShown = shown;
    }
  });
  observer.observe(doc.getElementById("app") || doc.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ["style"]
  });

  return () => {
    observer.disconnect();
    doc.removeEventListener("click", onClick, true);
    clearTimeout(hideTimer);
    clearTimeout(failTimer);
    clearTimeout(dirTimer);
    clearTimeout(enterTimer);
    skel.remove();
    root.removeAttribute("data-nv-tabdir");
    root.classList.remove("nv-tabs", "nv-tabs-enter");
    root.__nvTabs = false;
  };
}
