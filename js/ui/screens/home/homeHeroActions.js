// Desktop Home, Netflix-style (B55, B56): Play and "Mais informações" on the
// highlight at the top of the page.
//
// - Play starts the title (the details page opens and starts it by itself,
//   `playOnLoad`); "Mais informações" opens the details page.
// - The highlight stays as it is while the mouse moves over the posters: the
//   title under the mouse is shown by the preview card (homeHoverCard.js), so
//   nobody has to scroll back up to read a synopsis.

import { Router } from "../../navigation/routerState.js";
import { openProfileMenu } from "../../components/profileMenu.js";
import { isPhoneHome, syncPhoneHero, toggleHeroSaved } from "./homePhone.js";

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
  if (play && node?.dataset?.action === "resumeProgress") {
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
  if (container) syncPhoneHero(screen);
  if (!container || container.__homeHeroActions) return () => {};
  container.__homeHeroActions = true;
  const onClick = (event) => {
    const button = event.target?.closest?.("[data-hero-action]");
    if (!button || !container.contains(button)) return;
    event.preventDefault();
    event.stopPropagation();
    screen.markUserInteractionSinceHomePaint?.();
    const action = button.dataset.heroAction;
    if (action === "list") void toggleHeroSaved(screen);
    else if (action === "library") Router.navigate("library");
    else if (action === "profile") {
      if (isPhoneHome()) openProfileMenu(button.dataset.profileName || "");
      else Router.navigate("profileSelection");
    } else if (action === "series" || action === "movies") {
      Router.navigate("discover", { type: action === "series" ? "series" : "movie" });
    } else if (action === "categories") Router.navigate("discover");
    else open(screen, { play: action === "play" });
  };
  container.addEventListener("click", onClick, true);
  return () => {
    container.removeEventListener("click", onClick, true);
    container.__homeHeroActions = false;
  };
}
