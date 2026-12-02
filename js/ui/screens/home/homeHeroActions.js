// Desktop Home, Netflix-style (B55): a big highlight at the top of the page with
// Play and "Mais informações" buttons.
//
// - The highlight follows the title under the mouse after a short pause, with a
//   soft cross-fade (the same machinery the TV Home already uses).
// - It is part of the page, so scrolling down makes it disappear to give the
//   rows the whole screen.
// - Clicking a poster while the highlight is not on screen (or shows another
//   title) brings it back, smoothly, for that title: there is a Play button
//   right there, instead of a second screen where Play must be pressed again.
//   Clicking a poster whose highlight is already showing opens its page.
// - Play starts the title (the details page opens and starts it by itself,
//   `playOnLoad`); "Mais informações" opens the details page.

import { Router } from "../../navigation/routerState.js";

export const HERO_DWELL_MS = 450;

function isDesktopWebModern(screen) {
  const html = globalThis.document?.documentElement;
  const phone = html?.getAttribute("data-layout") === "mobile";
  return (
    !phone && Boolean(html?.classList?.contains("desktop-web")) && screen?.layoutMode === "modern"
  );
}

// Pure rule, unit tested: does a click on this poster open its page, or does
// it first bring the highlight (with Play) for it?
export function clickShouldShowHero({ isPoster, sameTitle, heroVisibleRatio }) {
  if (!isPoster) return false;
  if (sameTitle && heroVisibleRatio >= 0.6) return false;
  return true;
}

function heroVisibleRatio(container) {
  const hero = container?.querySelector?.(".home-hero-modern");
  if (!hero) return 0;
  const rect = hero.getBoundingClientRect();
  if (!(rect.height > 0)) return 0;
  const visible = Math.min(rect.bottom, globalThis.innerHeight || 0) - Math.max(rect.top, 0);
  return Math.max(0, visible) / rect.height;
}

export function shouldShowHeroFirst(screen, node) {
  if (!isDesktopWebModern(screen) || !node) return false;
  return clickShouldShowHero({
    isPoster: node.classList?.contains("home-poster-card") && node.dataset?.action === "openDetail",
    sameTitle: String(screen.heroItem?.id || "") === String(node.dataset?.itemId || ""),
    heroVisibleRatio: heroVisibleRatio(screen.container)
  });
}

export function showHeroForNode(screen, node) {
  screen.markUserInteractionSinceHomePaint?.();
  screen.setFocusedNode?.(node, { suppressDelegatedFocus: true });
  screen.lastMainFocus = node;
  screen.syncFocusedCollectionCardState?.();
  screen.scheduleModernHeroUpdate?.(node, { immediate: true });
  // The page itself scrolls on the desktop Home: slide back up to the highlight.
  const main = screen.container?.querySelector?.(".home-main");
  if (main && Number(main.scrollTop || 0) > 0) {
    if (typeof main.scrollTo === "function") main.scrollTo({ top: 0, behavior: "smooth" });
    else main.scrollTop = 0;
  }
}

// The poster the highlight is showing (the focused one, or the one with the
// same title).
function heroNode(screen) {
  const hero = screen.heroItem;
  const id = String(hero?.id || "");
  const focused = screen.getCurrentFocusedNode?.();
  if (
    focused &&
    String(focused.dataset?.itemId || "") === id &&
    screen.container?.contains(focused)
  ) {
    return focused;
  }
  if (!id) return null;
  const cards = Array.from(
    screen.container?.querySelectorAll?.(".home-main .home-content-card[data-item-id]") || []
  );
  return cards.find((card) => String(card.dataset.itemId || "") === id) || null;
}

function open(screen, { play }) {
  const hero = screen.heroItem;
  if (!hero?.id) return;
  const node = heroNode(screen);
  if (node?.dataset?.action === "resumeProgress") {
    screen.openContinueWatchingFromNode?.(node);
    return;
  }
  if (node && node.dataset?.action === "openDetail") {
    screen.openDetailFromNode(node, play ? { playOnLoad: true } : {});
    return;
  }
  // A highlight that is not one of the posters on screen.
  Router.navigate("detail", {
    itemId: hero.id,
    itemType: hero.type || "movie",
    fallbackTitle: hero.name || "Untitled",
    fallbackPoster: hero.poster || "",
    fallbackBackground: hero.background || hero.backdrop || "",
    ...(play ? { playOnLoad: true } : {})
  });
}

export function installHomeHeroActions(screen) {
  const container = screen?.container;
  if (!container || container.__homeHeroActions) return () => {};
  container.__homeHeroActions = true;
  const onClick = (event) => {
    const button = event.target?.closest?.("[data-hero-action]");
    if (!button || !container.contains(button)) return;
    event.preventDefault();
    event.stopPropagation();
    screen.markUserInteractionSinceHomePaint?.();
    open(screen, { play: button.dataset.heroAction === "play" });
  };
  container.addEventListener("click", onClick, true);
  return () => {
    container.removeEventListener("click", onClick, true);
    container.__homeHeroActions = false;
  };
}
