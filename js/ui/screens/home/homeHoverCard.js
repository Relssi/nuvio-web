// Netflix-style hover card on the desktop Home (B54).
//
// Before, pointing at a poster after a short pause brought up a big "hero"
// (backdrop, logo, description) fixed over the top half of the page. It sat on
// top of the row titles and of the rows above, so the page looked broken.
// Now the poster under the mouse grows into a small card right where it is: a
// wide picture with the logo or title, and a strip with the score, the year and
// a "Ver detalhes" button. It floats above the rows without moving anything,
// goes away when the mouse leaves, and clicking it does what clicking the
// poster does.
//
// Only for a mouse on the desktop layout: phones (touch) and TVs (remote)
// keep their own behavior, and the keyboard keeps the usual focus ring.

const SHOW_DELAY_MS = 380;
const HIDE_DELAY_MS = 140;
// Posters only: Continue Watching cards are already wide pictures with the title.
const CARD_SELECTOR = ".home-main .home-poster-card.focusable:not(.home-collection-card)";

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

function textOf(node) {
  return String(node?.textContent || "")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function isDesktopWeb() {
  const cl = globalThis.document?.documentElement?.classList;
  const phone = globalThis.document?.documentElement?.getAttribute("data-layout") === "mobile";
  return !phone && Boolean(cl?.contains("desktop-web"));
}

// What the card shows, read from the poster itself (no extra network calls).
export function readHoverCardData(cardNode) {
  const ds = cardNode?.dataset || {};
  const img = cardNode?.querySelector?.("img.content-poster");
  const title = ds.itemTitle || textOf(cardNode?.querySelector?.(".home-poster-title")) || "";
  const picture =
    ds.backdropSrc || ds.posterSrc || img?.currentSrc || img?.getAttribute?.("src") || "";
  const subtitle = textOf(cardNode?.querySelector?.(".home-poster-subtitle"));
  const badge = cardNode?.querySelector?.(".rt-poster-badge");
  return {
    title,
    picture,
    logo: ds.logoSrc || "",
    subtitle,
    badgeHtml: badge ? badge.outerHTML : ""
  };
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
    else setTimeout(() => el.remove(), 160);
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
    const data = readHoverCardData(node);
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
          ${data.subtitle ? `<span class="hhc-sub">${escapeHtml(data.subtitle)}</span>` : ""}
        </div>
        <div class="hhc-cta"><span class="hhc-play" aria-hidden="true"></span>Ver detalhes</div>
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
    const width = Math.max(300, Math.round(target.width * 1.75));
    // The real height, measured with the final width (the card is still hidden).
    el.style.width = `${width}px`;
    const height = el.offsetHeight || Math.round((width * 9) / 16 + 108);
    const viewTop = (0 - hostRect.top) / scale;
    const viewBottom = (window.innerHeight - hostRect.top) / scale;
    // Sideways, stay inside the row (not over the side menu or off the page).
    const row = rel((node.closest(".home-track") || host).getBoundingClientRect());
    const pos = placeHoverCard({
      card: target,
      bounds: { left: row.left, right: row.left + row.width, top: -1e6, bottom: 1e6 },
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
    requestAnimationFrame(() => el.classList.add("is-in"));

    el.addEventListener("mouseenter", () => clearTimeout(hideTimer));
    el.addEventListener("mouseleave", scheduleHide);
    el.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const node2 = activeNode;
      hide({ immediate: true });
      node2?.click?.();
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

  const onScrollOrKey = () => hide({ immediate: true });

  container.addEventListener("mouseover", onOver);
  container.addEventListener("mouseout", onOut);
  container.addEventListener("mousemove", onMove, { passive: true });
  container.addEventListener("wheel", onScrollOrKey, { passive: true });
  globalThis.addEventListener?.("keydown", onScrollOrKey, true);
  globalThis.addEventListener?.("blur", onScrollOrKey);

  return () => {
    hide({ immediate: true });
    container.removeEventListener("mouseover", onOver);
    container.removeEventListener("mouseout", onOut);
    container.removeEventListener("mousemove", onMove);
    container.removeEventListener("wheel", onScrollOrKey);
    globalThis.removeEventListener?.("keydown", onScrollOrKey, true);
    globalThis.removeEventListener?.("blur", onScrollOrKey);
    container.__homeHoverCardInstalled = false;
  };
}
