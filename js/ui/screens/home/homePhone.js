// Phone and tablet Home: top bar over the highlight, genres with dots and
// "Minha lista / Assistir / Informações". Drawn always, shown only by
// css/mobile.css, so turning the device does not need a new render.
import { renderNewsBell } from "../../components/whatsNewBell.js";
import { Router } from "../../navigation/routerState.js";
import { libraryRepository } from "../../../data/repository/libraryRepository.js";
import { localizedGenreLabel } from "../../../i18n/genreLabels.js";

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const isPhoneHome = () =>
  globalThis.document?.documentElement?.getAttribute?.("data-layout") === "mobile";

const icon = (paths) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export function phoneGenresMarkup(hero = {}) {
  return (Array.isArray(hero?.genres) ? hero.genres : [])
    .filter(Boolean)
    .slice(0, 3)
    .map((genre) => `<span>${escape(localizedGenreLabel(genre))}</span>`)
    .join('<i aria-hidden="true">•</i>');
}

export function phoneTopMarkup(profile = {}) {
  const avatar = profile?.activeProfileAvatarUrl
    ? `<img src="${escape(profile.activeProfileAvatarUrl)}" alt="" />`
    : `<span>${escape(profile?.activeProfileInitial || "P")}</span>`;
  const tab = (action, label) =>
    `<button type="button" data-hero-action="${action}">${label}</button>`;
  return `
    <header class="home-phone-top" data-native-click>
      <div class="home-phone-bar">
        <img class="home-phone-logo" src="assets/brand/vips-club-logo.svg" alt="Vip's Club" />
        <span class="home-phone-right">${renderNewsBell("nv-bell-phone")}<button type="button" class="home-phone-avatar" data-hero-action="profile" aria-label="Menu do perfil" data-profile-name="${escape(profile?.activeProfileName || "")}">${avatar}</button></span>
      </div>
      <nav class="home-phone-tabs">
        ${tab("series", "Séries")}${tab("movies", "Filmes")}${tab("categories", "Categorias ▾")}
      </nav>
    </header>`;
}

export function phoneActionsMarkup(hero = {}) {
  return `
    <div class="home-phone-genres">${phoneGenresMarkup(hero)}</div>
    <div class="home-phone-actions" data-native-click>
      <button type="button" class="home-phone-side" data-hero-action="list" aria-pressed="false">
        <span class="home-phone-add">${icon('<path d="M12 5v14M5 12h14"/>')}</span>
        <span class="home-phone-saved">${icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>')}</span>
        Minha lista
      </button>
      <button type="button" class="home-phone-play" data-hero-action="play">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4v16l14-8z"/></svg>Assistir
      </button>
      <button type="button" class="home-phone-side" data-hero-action="info">
        ${icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>')}
        Informações
      </button>
    </div>`;
}

const libraryItem = (hero) => ({
  itemId: hero.id,
  itemType: hero.type || "movie",
  title: hero.name || hero.id,
  poster: hero.poster || null,
  background: hero.background || hero.backdrop || null,
  description: hero.description || "",
  releaseInfo: hero.releaseInfo || "",
  genres: Array.isArray(hero.genres) ? hero.genres : []
});

function markSaved(screen, hero, saved) {
  // The highlight may have changed while the library answered.
  if (String(screen.heroItem?.id || "") !== String(hero.id)) return;
  const button = screen.container?.querySelector?.('[data-hero-action="list"]');
  button?.classList.toggle("is-saved", saved);
  button?.setAttribute("aria-pressed", String(saved));
}

async function refreshSaved(screen, hero) {
  const snapshot = await libraryRepository
    .getMembershipSnapshot(libraryItem(hero))
    .catch(() => null);
  markSaved(screen, hero, Object.values(snapshot?.listMembership || {}).some(Boolean));
}

// "Minha lista" as a row of the phone Home (B354). The last answer is kept, so a
// new render draws the row at once.
let listItems = [];

export function phoneLibraryRowMarkup(items = []) {
  if (!items.length) return "";
  const cards = items
    .slice(0, 30)
    .map(
      (item) =>
        `<button type="button" data-library-id="${escape(item.id || item.itemId)}" aria-label="${escape(item.name || item.title || "")}">${
          item.poster
            ? `<img src="${escape(item.poster)}" alt="" loading="lazy" />`
            : `<span>${escape(item.name || item.title || "")}</span>`
        }</button>`
    )
    .join("");
  return `<div class="home-phone-library-head"><h2>Minha lista</h2><button type="button" data-hero-action="library">Ver tudo</button></div><div class="home-phone-library-track">${cards}</div>`;
}

function drawLibraryRow(screen) {
  const hero = screen?.container?.querySelector?.(".home-hero-modern");
  if (!hero) return;
  let row = hero.parentElement.querySelector(":scope > .home-phone-library");
  if (!listItems.length) {
    row?.remove();
    return;
  }
  if (!row) {
    row = document.createElement("section");
    row.className = "home-phone-library";
    row.setAttribute("data-native-click", "");
    row.addEventListener("click", (event) => {
      const id = event.target.closest?.("[data-library-id]")?.dataset.libraryId;
      const item = id && listItems.find((entry) => String(entry.id || entry.itemId) === id);
      if (!item) return;
      Router.navigate("detail", {
        itemId: id,
        itemType: item.type || item.itemType || "movie",
        fallbackTitle: item.name || item.title || "",
        fallbackPoster: item.poster || "",
        fallbackBackground: item.background || ""
      });
    });
    hero.after(row);
  }
  const markup = phoneLibraryRowMarkup(listItems);
  if (row.__markup !== markup) {
    row.__markup = markup;
    row.innerHTML = markup;
  }
}

async function refreshLibraryRow(screen) {
  drawLibraryRow(screen);
  const items = await libraryRepository.getItems().catch(() => null);
  if (!items) return;
  listItems = items;
  drawLibraryRow(screen);
}

export function syncPhoneHero(screen) {
  if (!isPhoneHome()) return;
  // Only a Home with the avatar may take buttons off the bar: the menu is there.
  if (screen?.container?.querySelector?.(".home-phone-avatar"))
    document.documentElement.dataset.nvProfileMenu = "1";
  void refreshLibraryRow(screen);
  const hero = screen?.heroItem;
  const genres = screen?.container?.querySelector?.(".home-phone-genres");
  if (!hero?.id || !genres) return;
  genres.innerHTML = phoneGenresMarkup(hero);
  markSaved(screen, hero, false);
  void refreshSaved(screen, hero);
}

// Minha lista para qualquer titulo (cartao de hover do PC). Devolve se ficou salvo.
export async function toggleSavedForHero(hero) {
  if (!hero?.id) return false;
  await libraryRepository
    .toggleDefault(libraryItem(hero))
    .catch((error) => console.warn("Minha lista failed", error));
  const snapshot = await libraryRepository
    .getMembershipSnapshot(libraryItem(hero))
    .catch(() => null);
  return Object.values(snapshot?.listMembership || {}).some(Boolean);
}

export async function isSavedForHero(hero) {
  if (!hero?.id) return false;
  const snapshot = await libraryRepository
    .getMembershipSnapshot(libraryItem(hero))
    .catch(() => null);
  return Object.values(snapshot?.listMembership || {}).some(Boolean);
}

export async function toggleHeroSaved(screen) {
  const hero = screen.heroItem;
  if (!hero?.id) return;
  await libraryRepository
    .toggleDefault(libraryItem(hero))
    .catch((error) => console.warn("Minha lista failed", error));
  await refreshSaved(screen, hero);
}
