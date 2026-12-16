// Play launch (reference: Netflix iPad, 13.3-16.8 s open, 18.3-19.3 s close).
// Tapping play cuts straight to black with a small X (top-left) and a thin
// grey 8-spoke spinner in the centre; when the film is ready the controls
// appear almost at once (under 100 ms). Closing fades the player out in
// about 230 ms and the previous screen returns.
import { motionAllowed } from "./webMotion.js";

export const SPINNER_SPOKES = 8;
export const SPINNER_PERIOD_MS = 800; // one turn, stepped like iOS
export const OPEN_CUT_MS = 0; // black appears on the very first frame
export const READY_FADE_MS = 90; // overlay lifts, controls pop in
export const CLOSE_FADE_MS = 230;
export const CLOSE_SCALE = 0.97;

// Opacity of each spoke: the head is 1 and the tail fades to a floor.
export function spokeOpacities(count = SPINNER_SPOKES, floor = 0.16) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push(Number((1 - (i / (count - 1)) * (1 - floor)).toFixed(3)));
  }
  return out;
}

export function spokeAngles(count = SPINNER_SPOKES) {
  return Array.from({ length: count }, (_, i) => (360 / count) * i);
}

// Progress (0..1) of the close fade at a given time, linear ease-out.
export function closeProgress(elapsedMs, durationMs = CLOSE_FADE_MS) {
  if (!(durationMs > 0)) return 1;
  const t = Math.min(1, Math.max(0, elapsedMs / durationMs));
  return 1 - (1 - t) * (1 - t);
}

export function spinnerMarkup() {
  const opacities = spokeOpacities();
  const angles = spokeAngles();
  // The head runs against the turn so that the tail trails behind it.
  const spokes = angles
    .map((angle, i) => `<i style="--a:${-angle}deg;--o:${opacities[i]}"></i>`)
    .join("");
  return `<div class="nv-po-spinner" aria-hidden="true"><div class="nv-po-spin">${spokes}</div></div>`;
}

export function closeButtonMarkup() {
  return (
    '<button type="button" class="nv-po-x" aria-label="Fechar">' +
    '<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">' +
    '<path d="M5 5L19 19M19 5L5 19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
    "</svg></button>"
  );
}

function dressOverlay(overlay) {
  if (!overlay || overlay.__nvPo) return;
  overlay.__nvPo = true;
  overlay.insertAdjacentHTML("beforeend", spinnerMarkup() + closeButtonMarkup());
  // O X usa o mesmo caminho do botao Voltar do player (data-player-pointer-action):
  // o clique chega em onPointerActivate e sai do filme como sempre.
  const x = overlay.querySelector(".nv-po-x");
  x?.setAttribute("data-player-pointer-action", "back");
  x?.addEventListener("click", () => {
    overlay.closest("#playerUiRoot")?.classList.add("nv-po-closing");
  });
}

function dressRoot(root) {
  if (!root || root.nodeType !== 1) return;
  dressOverlay(root.querySelector("#playerLoadingOverlay"));
}

export function installPlayopen(doc = globalThis.document) {
  const root = doc?.documentElement;
  if (!root || root.__nvPlayopen) return () => {};
  if (!motionAllowed(root)) return () => {};
  root.__nvPlayopen = true;
  root.classList.add("nv-po");

  let observer = null;
  const attach = () => {
    const host = doc.getElementById("player");
    if (!host) return false;
    dressRoot(host.querySelector("#playerUiRoot"));
    observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1 && node.id === "playerUiRoot") dressRoot(node);
        }
      }
    });
    observer.observe(host, { childList: true });
    return true;
  };
  if (!attach()) {
    doc.addEventListener("DOMContentLoaded", attach, { once: true });
  }
  return () => {
    observer?.disconnect();
    root.classList.remove("nv-po");
    root.__nvPlayopen = false;
  };
}
