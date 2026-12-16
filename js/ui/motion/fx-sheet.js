// Card -> detail sheet transition (shared element), measured on the reference:
// a blurred copy of the poster grows from the tapped card to the full sheet
// while the Home dims and blurs behind; closing shrinks it back into the card.
// Narrow observation: one click listener (capture) and a style observer on
// #detail only. No layout reads in loops.

import { motionAllowed } from "./webMotion.js";

export const SHEET_TIMING = Object.freeze({
  openMs: 420,
  closeMs: 300,
  detailDelayMs: 110,
  detailFadeMs: 300,
  ghostFadeMs: 180,
  scrimBlurPx: 6,
  scrimDim: 0.55,
  armTimeoutMs: 1600,
  openEase: "cubic-bezier(0.16, 1, 0.3, 1)",
  closeEase: "cubic-bezier(0.3, 0, 0.2, 1)"
});

export const SHEET_CARD_SELECTOR =
  ".home-content-card:not(.home-continue-card):not(.home-seeall-card), .library-grid-card, .discover-card, .search-result-card";
const IGNORE_INSIDE = "button, [data-action='removeContinueWatching'], a[href]";

// Transform that takes a box of the card's size at the card's position to cover
// the viewport (uniform scale, so the poster never stretches).
export function computeSheetTransform(card, viewport) {
  const w = Math.max(1, Number(card?.width) || 1);
  const h = Math.max(1, Number(card?.height) || 1);
  const vw = Math.max(1, Number(viewport?.width) || 1);
  const vh = Math.max(1, Number(viewport?.height) || 1);
  const scale = Math.max(vw / w, vh / h);
  const x = (Number(viewport.left) || 0) + (vw - w * scale) / 2 - (Number(card.left) || 0);
  const y = (Number(viewport.top) || 0) + (vh - h * scale) / 2 - (Number(card.top) || 0);
  return { x, y, scale };
}

export function buildOpenKeyframes(card, viewport) {
  const { x, y, scale } = computeSheetTransform(card, viewport);
  return [
    { transform: "translate3d(0,0,0) scale(1)", borderRadius: "12px", opacity: 1, offset: 0 },
    {
      transform: `translate3d(${x}px,${y}px,0) scale(${scale})`,
      borderRadius: `${(0 / scale).toFixed(2)}px`,
      opacity: 1,
      offset: 1
    }
  ];
}

export function buildCloseKeyframes(card, viewport) {
  const [from, to] = buildOpenKeyframes(card, viewport);
  return [
    { ...to, borderRadius: "0px", offset: 0 },
    { ...from, offset: 1 }
  ];
}

export function isUsableRect(rect) {
  return Boolean(rect) && rect.width >= 24 && rect.height >= 24 && Number.isFinite(rect.left);
}

export function shouldOpenFromClick(target, closestFn = (el, sel) => el?.closest?.(sel)) {
  if (!target) return false;
  if (closestFn(target, IGNORE_INSIDE)) return false;
  return Boolean(closestFn(target, SHEET_CARD_SELECTOR));
}

export function shouldCloseToCard(navDir, origin, now, openedAt) {
  return navDir === "back" && Boolean(origin) && now - openedAt > 250;
}

export function installSheet(doc = globalThis.document) {
  const root = doc?.documentElement;
  if (!root || root.__nvFxSheet || !motionAllowed(root)) return () => {};
  if (root.classList.contains("performance-constrained")) return () => {};
  const detail = doc.getElementById("detail");
  if (!detail || typeof detail.animate !== "function") return () => {};
  root.__nvFxSheet = true;

  const scrim = doc.createElement("div");
  scrim.id = "nvSheetScrim";
  scrim.setAttribute("aria-hidden", "true");
  const ghost = doc.createElement("div");
  ghost.id = "nvSheetGhost";
  ghost.setAttribute("aria-hidden", "true");
  ghost.hidden = true;
  doc.body.append(scrim, ghost);

  let origin = null; // { rect, src }
  let armedAt = 0;
  let openedAt = 0;
  let armTimer = 0;
  let anim = null;
  let detailShown = detail.style.display === "block";

  const viewport = () => ({
    left: 0,
    top: 0,
    width: globalThis.innerWidth || root.clientWidth,
    height: globalThis.innerHeight || root.clientHeight
  });

  const clearAnim = () => {
    try {
      anim?.cancel();
    } catch (_) {}
    anim = null;
  };

  const paintGhost = (rect, src) => {
    clearAnim();
    ghost.replaceChildren();
    if (src) {
      const img = doc.createElement("img");
      img.alt = "";
      img.decoding = "async";
      img.src = src;
      ghost.appendChild(img);
    }
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.style.left = `${rect.left}px`;
    ghost.style.top = `${rect.top}px`;
    ghost.style.transform = "";
    ghost.style.opacity = "1";
    ghost.hidden = false;
  };

  const hideAll = () => {
    clearTimeout(armTimer);
    clearAnim();
    ghost.hidden = true;
    ghost.replaceChildren();
    scrim.classList.remove("on");
  };

  const disarm = () => {
    if (detailShown) return;
    origin = null;
    hideAll();
  };

  const onClick = (event) => {
    const target = event.target;
    if (!shouldOpenFromClick(target)) return;
    const card = target.closest(SHEET_CARD_SELECTOR);
    const rect = card?.getBoundingClientRect?.();
    if (!isUsableRect(rect)) return;
    const img = card.querySelector("img");
    const src = img?.currentSrc || img?.src || "";
    origin = {
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      src
    };
    armedAt = Date.now();
    paintGhost(origin.rect, src);
    scrim.classList.add("on");
    clearTimeout(armTimer);
    armTimer = setTimeout(disarm, SHEET_TIMING.armTimeoutMs);
  };
  doc.addEventListener("click", onClick, true);

  const playOpen = () => {
    clearTimeout(armTimer);
    openedAt = Date.now();
    if (ghost.hidden) paintGhost(origin.rect, origin.src);
    scrim.classList.add("on");
    detail.classList.add("nv-sheet-open");
    setTimeout(
      () => detail.classList.remove("nv-sheet-open"),
      SHEET_TIMING.detailDelayMs + SHEET_TIMING.detailFadeMs + 80
    );
    detail.animate(
      [
        { opacity: 0, transform: "scale(0.94)" },
        { opacity: 1, transform: "none" }
      ],
      {
        duration: SHEET_TIMING.detailFadeMs,
        delay: SHEET_TIMING.detailDelayMs,
        easing: SHEET_TIMING.openEase,
        fill: "backwards"
      }
    );
    clearAnim();
    anim = ghost.animate(buildOpenKeyframes(origin.rect, viewport()), {
      duration: SHEET_TIMING.openMs,
      easing: SHEET_TIMING.openEase,
      fill: "forwards"
    });
    const fade = () => {
      if (!anim) return;
      const fadeAnim = ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: SHEET_TIMING.ghostFadeMs,
        fill: "forwards"
      });
      fadeAnim.onfinish = () => {
        ghost.hidden = true;
        ghost.replaceChildren();
        clearAnim();
        scrim.classList.remove("on");
      };
    };
    setTimeout(
      fade,
      SHEET_TIMING.detailDelayMs + SHEET_TIMING.detailFadeMs - SHEET_TIMING.ghostFadeMs + 60
    );
  };

  const playClose = () => {
    const rect = origin.rect;
    const src = origin.src;
    origin = null;
    // Start fully open, then shrink into the card.
    paintGhost(rect, src);
    scrim.classList.add("on");
    const frames = buildCloseKeyframes(rect, viewport());
    anim = ghost.animate(frames, {
      duration: SHEET_TIMING.closeMs,
      easing: SHEET_TIMING.closeEase,
      fill: "both"
    });
    scrim.classList.remove("on");
    const done = () => {
      ghost.hidden = true;
      ghost.replaceChildren();
      clearAnim();
    };
    anim.onfinish = () => {
      const fade = ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 120,
        fill: "forwards"
      });
      fade.onfinish = done;
    };
  };

  const observer = new MutationObserver(() => {
    const shown = detail.style.display === "block";
    if (shown === detailShown) return;
    detailShown = shown;
    if (shown) {
      if (origin && Date.now() - armedAt < SHEET_TIMING.armTimeoutMs) playOpen();
      else origin = null;
    } else if (
      origin &&
      shouldCloseToCard(globalThis.__nuvioNavDir, origin, Date.now(), openedAt)
    ) {
      playClose();
    } else {
      origin = null;
      hideAll();
    }
  });
  observer.observe(detail, { attributes: true, attributeFilter: ["style"] });

  return () => {
    observer.disconnect();
    doc.removeEventListener("click", onClick, true);
    hideAll();
    scrim.remove();
    ghost.remove();
    detail.classList.remove("nv-sheet-open");
    root.__nvFxSheet = false;
  };
}
