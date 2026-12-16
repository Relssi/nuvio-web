// Netflix-style preview card on the desktop Home (B56).
//
// Pointing at a poster and pausing opens a card right where the poster is: a
// wide picture with the logo, the score / year / length, the synopsis and the
// buttons "Play" and "Mais informações". Nothing moves and the page does not
// scroll: it floats above the rows, goes away when the mouse leaves, and a
// click on the picture or the text opens the title's page.
//
// Only for a mouse on the desktop layout: phones (touch) and TVs (remote)
// keep their own behavior, and the keyboard keeps the usual focus ring.

import { buildModernHeroPresentation } from "./homeScreenHelpers-11-build-hero-display-model.js";
import { localizedGenreLabel } from "../../../i18n/genreLabels.js";
import { isSavedForHero, toggleSavedForHero } from "./homePhone.js";
import { fetchModernHeroTmdbEnrichment } from "./homeScreenHelpers-06-resolve-trailer-source.js";

// Parado em cima do poster por 1 s abre o cartao; ao sair, encolhe na hora (B166).
const SHOW_DELAY_MS = 1000;
const HIDE_DELAY_MS = 30;
const SHRINK_MS = 230;
// Posters only: Continue Watching cards are already wide pictures with the title.
const CARD_SELECTOR =
  ".home-main .home-poster-card.focusable:not(.home-collection-card), .home-main .home-continue-card.focusable:not(.home-continue-card-loading)";

// Where the card goes, relative to its container, all in layout pixels. Pure,
// unit tested: centered on the poster, never wider than the room there is and
// never out of the visible area (left/right of the container, top/bottom of the
// window).
export function placeHoverCard({ card, bounds, view, width, height }) {
  const cx = card.left + card.width / 2;
  const cy = card.top + card.height / 2;
  let left = cx - width / 2;
  let top = cy - height / 2;
  left = Math.min(
    Math.max(left, bounds.left + 8),
    Math.max(bounds.left + 8, bounds.right - width - 8)
  );
  const minTop = Math.max(bounds.top + 4, view.top + 8);
  const maxTop = Math.max(minTop, Math.min(bounds.bottom, view.bottom) - height - 8);
  top = Math.min(Math.max(top, minTop), maxTop);
  return { left, top };
}

// O que a biblioteca precisa saber do titulo.
function libraryHero(hero) {
  return {
    id: hero.id,
    type: hero.type || "movie",
    name: hero.name || hero.id,
    poster: hero.poster || null,
    background: hero.background || hero.backdrop || null
  };
}

function textOf(node) {
  return String(node?.textContent || "")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// Navegador com mouse (qualquer tamanho de janela). Antes so valia no layout
// de PC: com a janela estreita o site usa o layout de celular e o cartao nunca
// abria (B170). Celular/tablet de toque e TV continuam sem ele.
function isDesktopWeb() {
  const root = globalThis.document?.documentElement;
  if (!root || root.getAttribute("data-desktop-web") !== "1") return false;
  const cl = root.classList;
  if (cl.contains("tizen-tv") || cl.contains("webos-tv")) return false;
  return Boolean(globalThis.matchMedia?.("(hover: hover) and (pointer: fine)")?.matches);
}

// The line under the picture: type, genre, length, year, IMDb. Pure, unit tested.
export function buildHoverCardMeta({ leadingMeta = [], trailingMeta = [], imdbText = "" } = {}) {
  return [...leadingMeta, ...trailingMeta, imdbText ? `IMDb ${imdbText}` : ""]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join(" • ");
}

// What the card shows. It uses what the Home already knows about the title
// (the same data as the highlight at the top), so no extra network calls.
export function readHoverCardData(cardNode, screen = null) {
  const ds = cardNode?.dataset || {};
  const hero = screen?.getNodeHeroSource?.(cardNode) || null;
  let display = null;
  try {
    display = hero ? buildModernHeroPresentation(hero) : null;
  } catch (_) {
    display = null;
  }
  const img = cardNode?.querySelector?.("img.content-poster");
  const badge = cardNode?.querySelector?.(".rt-poster-badge");
  const subtitle = textOf(cardNode?.querySelector?.(".home-poster-subtitle"));
  return {
    title:
      display?.title ||
      ds.itemTitle ||
      textOf(cardNode?.querySelector?.(".home-poster-title")) ||
      "",
    picture:
      ds.backdropSrc ||
      display?.backdrop ||
      ds.posterSrc ||
      img?.currentSrc ||
      img?.getAttribute?.("src") ||
      "",
    logo: display?.logo || ds.logoSrc || "",
    meta: display ? buildHoverCardMeta(display) : subtitle,
    genres: Array.isArray(hero?.genres)
      ? hero.genres.filter(Boolean).slice(0, 3).map(localizedGenreLabel)
      : [],
    hero,
    description: String(display?.description || "").trim(),
    badgeHtml: badge ? badge.outerHTML : ""
  };
}

// Portuguese synopsis and logo from TMDB (when it is on), loaded after the card
// opens so the card never waits for the network. Cached per title.
const translationCache = new Map();

async function translateOf(node) {
  const id = String(node?.dataset?.itemId || "");
  if (!id) return null;
  if (!translationCache.has(id)) {
    const type = node.dataset.itemType || node.dataset.catalogType || "movie";
    translationCache.set(
      id,
      fetchModernHeroTmdbEnrichment({ id }, type).catch(() => null)
    );
  }
  return translationCache.get(id);
}

async function translateCard(el, node) {
  const info = await translateOf(node);
  if (!info || !el.isConnected) return;
  const genres = (Array.isArray(info.genres) ? info.genres : []).filter(Boolean).slice(0, 3);
  const genreSlot = el.querySelector(".hhc-genres");
  if (genres.length && genreSlot) {
    genreSlot.innerHTML = genres.map((g) => `<span>${escapeHtml(g)}</span>`).join("");
  }
  const desc = String(info.description || "").trim();
  const slot = el.querySelector(".hhc-desc");
  if (desc && slot) {
    slot.textContent = desc;
  } else if (desc) {
    const p = document.createElement("p");
    p.className = "hhc-desc";
    p.textContent = desc;
    el.querySelector(".hhc-actions")?.before(p);
  }
}

export function installHomeHoverCard(screen) {
  const container = screen?.container;
  if (!container || container.__homeHoverCardInstalled) return () => {};
  container.__homeHoverCardInstalled = true;

  let showTimer = null;
  let hideTimer = null;
  let cardEl = null;
  let activeNode = null;
  let lastMoveAt = 0;

  const clearTimers = () => {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    showTimer = null;
    hideTimer = null;
  };

  const hide = ({ immediate = false } = {}) => {
    clearTimers();
    activeNode = null;
    if (!cardEl) return;
    const el = cardEl;
    cardEl = null;
    el.classList.remove("is-in");
    if (immediate) el.remove();
    else setTimeout(() => el.remove(), SHRINK_MS + 20);
  };

  const scheduleHide = () => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => hide(), HIDE_DELAY_MS);
  };

  const show = (node) => {
    if (!node?.isConnected || !isDesktopWeb()) return;
    const host =
      container.querySelector(".home-route-content") || container.querySelector(".home-main");
    if (!host) return;
    const data = readHoverCardData(node, screen);
    if (!data.title) return;
    hide({ immediate: true });
    activeNode = node;

    const el = document.createElement("div");
    el.className = "home-hover-card";
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", data.title);
    el.innerHTML = `
      <div class="hhc-pic">
        ${data.picture ? `<img src="${escapeHtml(data.picture)}" alt="" decoding="async" />` : ""}
        <div class="hhc-shade"></div>
        <div class="hhc-name">
          ${data.logo ? `<img class="hhc-logo" src="${escapeHtml(data.logo)}" alt="${escapeHtml(data.title)}" />` : `<span class="hhc-title">${escapeHtml(data.title)}</span>`}
        </div>
      </div>
      <div class="hhc-info">
        <div class="hhc-meta">
          ${data.badgeHtml}
          ${data.meta ? `<span class="hhc-sub">${escapeHtml(data.meta)}</span>` : ""}
        </div>
        ${data.description ? `<p class="hhc-desc">${escapeHtml(data.description)}</p>` : ""}
        ${data.genres.length ? `<div class="hhc-genres">${data.genres.map((g) => `<span>${escapeHtml(g)}</span>`).join("")}</div>` : ""}
        <div class="hhc-actions">
          <button type="button" class="hhc-btn hhc-btn-play" data-hhc="play"><span class="hhc-play" aria-hidden="true"></span>Assistir</button>
          <button type="button" class="hhc-btn hhc-btn-list" data-hhc="list" aria-pressed="false"><span class="hhc-plus" aria-hidden="true">+</span><span class="hhc-list-text">Minha lista</span></button>
          <button type="button" class="hhc-btn hhc-btn-info" data-hhc="info">Mais informações</button>
        </div>
      </div>`;
    host.appendChild(el);

    // Layout pixels: the whole page may be zoomed to fit the window, so the
    // scale between screen pixels and layout pixels comes from the host itself.
    const hostRect = host.getBoundingClientRect();
    const scale =
      host.offsetWidth > 0 && hostRect.width > 0 ? hostRect.width / host.offsetWidth : 1;
    const cardRect = node.getBoundingClientRect();
    const frameRect = (node.querySelector(".home-poster-frame") || node).getBoundingClientRect();
    const rel = (rect) => ({
      left: (rect.left - hostRect.left) / scale,
      top: (rect.top - hostRect.top) / scale,
      width: rect.width / scale,
      height: rect.height / scale
    });
    const target = rel(frameRect.width > 0 ? frameRect : cardRect);
    const mainEl = container.querySelector(".home-main") || host;
    const mainRect = rel(mainEl.getBoundingClientRect());
    const sidebarEl = container.querySelector(".modern-sidebar-shell, .home-sidebar");
    const sidebarBox = sidebarEl ? rel(sidebarEl.getBoundingClientRect()) : null;
    const sidebarRight =
      sidebarBox && sidebarBox.width > 0 && sidebarBox.left < mainRect.left + 200
        ? sidebarBox.left + sidebarBox.width
        : 0;
    const row = rel((node.closest(".home-track") || host).getBoundingClientRect());
    const minLeft = Math.max(row.left, mainRect.left, sidebarRight);
    const maxRight = Math.min(row.left + row.width, mainRect.left + mainRect.width);
    const roomW = Math.max(240, Math.floor(maxRight - minLeft - 16));
    const width = Math.min(roomW, Math.max(420, Math.round(target.width * 2.6)));
    // The real height, measured with the final width (the card is still hidden).
    el.style.width = `${width}px`;
    const height = el.offsetHeight || Math.round((width * 9) / 16 + 108);
    const viewTop = (0 - hostRect.top) / scale;
    const viewBottom = (window.innerHeight - hostRect.top) / scale;
    // Sideways, stay inside the visible row (never under the sidebar or clipped at left).
    const pos = placeHoverCard({
      card: target,
      bounds: { left: minLeft, right: maxRight, top: -1e6, bottom: 1e6 },
      view: { top: viewTop, bottom: viewBottom },
      width,
      height
    });
    el.style.width = `${width}px`;
    el.style.left = `${pos.left}px`;
    el.style.top = `${pos.top}px`;
    // Grow out of the poster: start at its size, end at the full card.
    el.style.setProperty("--hhc-from", String(Math.min(1, target.width / width)));
    cardEl = el;
    void translateCard(el, node);
    requestAnimationFrame(() => el.classList.add("is-in"));

    el.addEventListener("mouseenter", () => clearTimeout(hideTimer));
    el.addEventListener("mouseleave", scheduleHide);
    const saved = (on) => {
      const b = el.querySelector('[data-hhc="list"]');
      if (!b) return;
      b.classList.toggle("is-saved", on);
      b.setAttribute("aria-pressed", String(on));
      const plus = b.querySelector(".hhc-plus");
      if (plus) plus.textContent = on ? "✓" : "+";
    };
    if (data.hero)
      void isSavedForHero(libraryHero(data.hero)).then((on) => el.isConnected && saved(on));
    el.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.target?.closest?.('[data-hhc="list"]')) {
        if (data.hero) void toggleSavedForHero(libraryHero(data.hero)).then((on) => saved(on));
        return;
      }
      const node2 = activeNode;
      const play = Boolean(event.target?.closest?.('[data-hhc="play"]'));
      hide({ immediate: true });
      if (!node2?.isConnected) return;
      screen.markUserInteractionSinceHomePaint?.();
      if (play && node2.dataset?.action === "openDetail") {
        // The details page opens and starts the title by itself.
        screen.openDetailFromNode?.(node2, { playOnLoad: true });
      } else if (node2.dataset?.action === "openDetail") {
        screen.openDetailFromNode?.(node2);
      } else {
        node2.click?.();
      }
    });
  };

  const onMove = () => {
    lastMoveAt = Date.now();
  };

  const onOver = (event) => {
    if (!isDesktopWeb()) return;
    const node = event.target?.closest?.(CARD_SELECTOR);
    if (!node || !container.contains(node)) return;
    if (node === activeNode && cardEl) {
      clearTimeout(hideTimer);
      return;
    }
    // Content that slides under a resting pointer fires mouseover too: only a
    // pointer that really moved opens a card. The browser sends the mousemove
    // right after the mouseover, so the move is checked when the timer ends.
    const overAt = Date.now();
    clearTimeout(hideTimer);
    clearTimeout(showTimer);
    if (cardEl) hide({ immediate: true });
    showTimer = setTimeout(() => {
      showTimer = null;
      if (lastMoveAt < overAt - 30) return;
      if (node.matches?.(":hover")) show(node);
    }, SHOW_DELAY_MS);
  };

  const onOut = (event) => {
    const from = event.target?.closest?.(CARD_SELECTOR);
    if (!from) return;
    const to = event.relatedTarget;
    if (to && (from.contains(to) || cardEl?.contains?.(to))) return;
    clearTimeout(showTimer);
    showTimer = null;
    scheduleHide();
  };

  const onScroll = () => hide({ immediate: true });

  const isArrowKey = (key) =>
    key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown";

  const onKeyDown = (event) => {
    if (cardEl) hide({ immediate: true });
    else {
      clearTimeout(showTimer);
      showTimer = null;
    }
    if (!isDesktopWeb() || !isArrowKey(event?.key)) return;
    clearTimeout(showTimer);
    showTimer = setTimeout(() => {
      showTimer = null;
      const focused = container.querySelector(
        ".home-main .home-poster-card.focusable.focused:not(.home-collection-card), .home-main .home-continue-card.focusable.focused:not(.home-continue-card-loading)"
      );
      if (focused && focused.isConnected) show(focused);
    }, SHOW_DELAY_MS);
  };

  container.addEventListener("mouseover", onOver);
  container.addEventListener("mouseout", onOut);
  container.addEventListener("mousemove", onMove, { passive: true });
  container.addEventListener("wheel", onScroll, { passive: true });
  globalThis.addEventListener?.("keydown", onKeyDown, true);
  globalThis.addEventListener?.("blur", onScroll);

  return () => {
    hide({ immediate: true });
    container.removeEventListener("mouseover", onOver);
    container.removeEventListener("mouseout", onOut);
    container.removeEventListener("mousemove", onMove);
    container.removeEventListener("wheel", onScroll);
    globalThis.removeEventListener?.("keydown", onKeyDown, true);
    globalThis.removeEventListener?.("blur", onScroll);
    container.__homeHoverCardInstalled = false;
  };
}
