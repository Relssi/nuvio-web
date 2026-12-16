// Inside the title sheet (reference: Netflix iPad, 21.5-25 s). The text block is
// already there when the sheet has finished opening, so it only gets a very
// short rise. The similar-titles grid shows dark tiles first; the posters then
// fade in one column after another (about 110 ms apart, 60 ms per row).
import { motionAllowed } from "./webMotion.js";

export const SHEETBODY = Object.freeze({
  colStaggerMs: 110,
  rowStaggerMs: 60,
  maxStaggerMs: 900,
  minSkeletonMs: 280,
  fadeMs: 220,
  safetyMs: 4500,
  rowTolerancePx: 4,
  maxCards: 40,
  heroRevealMs: 900,
  heroWindowMs: 4000
});

const MOUNT_IDS = new Set([
  "detailHeroSection",
  "detailInsightSectionMount",
  "detailCommentsSectionMount",
  "detailCompanySectionsMount",
  "detailEpisodeTrackMount"
]);
const TRACK_SELECTOR =
  ".detail-morelike-track, .movie-cast-track, .series-cast-track, .series-episode-track, .detail-company-track";
const CARD_SELECTOR = ".detail-morelike-card, .movie-cast-card, .series-episode-card";

// Pure helpers ---------------------------------------------------------------

// Rows and columns from the top/left of each card (cards in a horizontal rail
// all share one row; a wrapped grid has several).
export function gridPositions(boxes, tolerance = SHEETBODY.rowTolerancePx) {
  const rowTops = [];
  const cols = [];
  return boxes.map((box) => {
    let row = rowTops.findIndex((top) => Math.abs(top - box.top) <= tolerance);
    if (row < 0) {
      rowTops.push(box.top);
      row = rowTops.length - 1;
    }
    cols[row] = (cols[row] ?? -1) + 1;
    return { row, col: cols[row] };
  });
}

export function staggerDelay(row, col, cfg = SHEETBODY) {
  const value = Math.max(0, row) * cfg.rowStaggerMs + Math.max(0, col) * cfg.colStaggerMs;
  return Math.min(cfg.maxStaggerMs, Math.round(value));
}

// How long to wait before a poster that finished loading starts to fade: the
// dark tile must have been seen for minSkeletonMs, then the column stagger.
export function revealDelay({ row, col, batchAgeMs, cfg = SHEETBODY }) {
  const wait = Math.max(0, cfg.minSkeletonMs - Math.max(0, batchAgeMs));
  // Posters that arrive late (slow network) do not wait for their turn again.
  const stagger =
    batchAgeMs > cfg.minSkeletonMs + cfg.maxStaggerMs ? 0 : staggerDelay(row, col, cfg);
  return wait + stagger;
}

// DOM ---------------------------------------------------------------------------

function cardsIn(node) {
  if (node.nodeType !== 1) return [];
  if (node.matches(CARD_SELECTOR)) return [node];
  return Array.from(node.querySelectorAll(CARD_SELECTOR));
}

function prepareBatch(cards) {
  const list = cards.filter((card) => !card.__nvSb).slice(0, SHEETBODY.maxCards);
  if (!list.length) return;
  const startedAt = Date.now();
  const imgs = list.map((card) => card.querySelector("img"));
  list.forEach((card, index) => {
    card.__nvSb = true;
    const img = imgs[index];
    if (!img || (img.complete && img.naturalWidth > 0)) return;
    img.parentElement?.classList.add("nv-sb-skel");
    img.classList.add("nv-sb-img");
  });
  // One layout read for the whole batch.
  requestAnimationFrame(() => {
    const boxes = list.map((card) => ({ top: card.offsetTop }));
    const positions = gridPositions(boxes);
    list.forEach((card, index) => {
      const img = imgs[index];
      if (!img || !img.classList.contains("nv-sb-img")) return;
      const { row, col } = positions[index];
      const done = (ok) => {
        img.removeEventListener("load", onLoad);
        img.removeEventListener("error", onError);
        clearTimeout(timer);
        const wrap = img.parentElement;
        if (!ok) {
          img.classList.remove("nv-sb-img");
          wrap?.classList.remove("nv-sb-skel");
          return;
        }
        const delay = revealDelay({ row, col, batchAgeMs: Date.now() - startedAt });
        img.style.animationDelay = `${delay}ms`;
        img.classList.add("nv-sb-pop");
        setTimeout(
          () => {
            img.classList.remove("nv-sb-img", "nv-sb-pop");
            img.style.animationDelay = "";
            wrap?.classList.remove("nv-sb-skel");
          },
          delay + SHEETBODY.fadeMs + 60
        );
      };
      const onLoad = () => done(true);
      const onError = () => done(false);
      const timer = setTimeout(() => done(img.naturalWidth > 0), SHEETBODY.safetyMs);
      img.addEventListener("load", onLoad);
      img.addEventListener("error", onError);
      if (img.complete && img.naturalWidth > 0) done(true);
    });
  });
}

function revealHero(shell) {
  if (!shell || shell.__nvSbHero >= 2) return;
  shell.__nvSbHero = (shell.__nvSbHero || 0) + 1;
  if (!shell.__nvSbBorn) shell.__nvSbBorn = Date.now();
  if (Date.now() - shell.__nvSbBorn > SHEETBODY.heroWindowMs) return;
  shell.classList.remove("nv-sb-hero");
  void shell.offsetWidth;
  shell.classList.add("nv-sb-hero");
  clearTimeout(shell.__nvSbTimer);
  shell.__nvSbTimer = setTimeout(
    () => shell.classList.remove("nv-sb-hero"),
    SHEETBODY.heroRevealMs
  );
}

export function installSheetbody(doc = globalThis.document) {
  const root = doc?.documentElement;
  if (!root || !motionAllowed(root) || root.__nvSheetbody) return () => {};
  root.__nvSheetbody = true;

  const handle = (record) => {
    const target = record.target;
    if (target.nodeType !== 1) return;
    const isMount = target.id && MOUNT_IDS.has(target.id);
    const isTrack = !isMount && target.matches?.(TRACK_SELECTOR);
    const nested =
      !isMount && !isTrack && target.parentElement?.id && MOUNT_IDS.has(target.parentElement.id);
    record.addedNodes.forEach((node) => {
      if (node.nodeType !== 1) return;
      if (node.classList.contains("series-detail-shell")) {
        revealHero(node);
        return;
      }
      if (!isMount && !isTrack && !nested) return;
      if (target.id === "detailHeroSection") revealHero(target.closest(".series-detail-shell"));
      prepareBatch(cardsIn(node));
    });
  };

  const observer = new MutationObserver((records) => records.forEach(handle));
  observer.observe(doc.getElementById("app") || doc.body, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
    root.__nvSheetbody = false;
  };
}
