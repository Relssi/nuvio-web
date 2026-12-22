import { handleCastDetailClick } from "../../components/castOverlay.js";
// Title page on phones and tablets: trailer picture on top, name and facts,
// "Baixar", progress, credits and "Compartilhar". Drawn always, shown only by
// css/phone-detail.css, so the computer and TV page stays as it was.

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const icon = (paths) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const isSeries = (meta) => /series|tv/i.test(String(meta?.type || ""));
export const downloadGlyph = () => icon('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>');

export function phoneHeadMarkup(
  meta = {},
  { backdrop = "", hasTrailer = false, seasons = 0 } = {}
) {
  const year = String(meta.releaseInfo || meta.year || "").match(/\d{4}/)?.[0] || "";
  const rating = meta.imdbRating ? `IMDb ${meta.imdbRating}` : "";
  const length = isSeries(meta)
    ? seasons > 0
      ? `${seasons} ${seasons === 1 ? "temporada" : "temporadas"}`
      : ""
    : String(meta.runtime || "");
  const facts = [year, length, rating, meta.ageRating || ""]
    .filter(Boolean)
    .map((fact) => `<span>${escape(fact)}</span>`)
    .join("");
  return `
    <div class="detail-phone-media">
      ${backdrop ? `<img src="${escape(backdrop)}" alt="" />` : ""}
      ${hasTrailer ? `<button type="button" class="detail-phone-trailer" data-native-click data-phone-action="trailer">${icon('<path d="M8 5.500v13l10.500-6.500z" fill="currentColor"/>')}<span>Trailer</span></button>` : ""}
    </div>
    <div class="detail-phone-head">
      <div class="detail-phone-kicker">${isSeries(meta) ? "SÉRIE" : "FILME"}</div>
      <h1 class="detail-phone-title" dir="auto">${escape(meta.name || "")}</h1>
      <div class="detail-phone-facts">${facts}</div>
    </div>`;
}

export function phoneButtonsMarkup() {
  return `
    <button type="button" class="detail-phone-download" data-native-click data-phone-action="download">
      ${downloadGlyph()}<span>Baixar</span>
    </button>
    <button type="button" class="detail-phone-share" data-native-click data-phone-action="share">
      ${icon('<path d="M22 3 2 10.5l8 3 3 8zM10 13.500 22 3"/>')}<span>Compartilhar</span>
    </button>`;
}

export function phoneProgressMarkup({ title = "", percent = 0, remaining = "" } = {}) {
  return `
    <div class="detail-phone-progress">
      ${title ? `<strong dir="auto">${escape(title)}</strong>` : ""}
      <div><i><b style="width:${Number(percent) || 0}%"></b></i><small>${escape(remaining)}</small></div>
    </div>`;
}

export function phoneCreditsMarkup(meta = {}, creditLine = "", creditPrefix = "") {
  const cast = (Array.isArray(meta.cast) ? meta.cast : [])
    .map((person) => (typeof person === "string" ? person : person?.name))
    .filter(Boolean)
    .slice(0, 4)
    .join(", ");
  return `
    <div class="detail-phone-credits">
      ${cast ? `<p>Elenco: ${escape(cast)}</p>` : ""}
      ${creditLine ? `<p>${escape(creditPrefix)}: ${escape(creditLine)}</p>` : ""}
    </div>`;
}

async function share(screen, button) {
  const id = String(screen.meta?.imdbId || screen.meta?.id || screen.params?.itemId || "");
  const url = /^tt\d+/.test(id)
    ? `https://www.imdb.com/title/${id.match(/^tt\d+/)[0]}/`
    : globalThis.location?.href;
  const title = screen.meta?.name || "";
  try {
    if (globalThis.navigator?.share) {
      await globalThis.navigator.share({ title, url });
      return;
    }
    await globalThis.navigator.clipboard.writeText(url);
    const label = button.querySelector("span");
    if (label) label.textContent = "Link copiado";
  } catch (_) {
    // The person closed the share sheet.
  }
}

export function installDetailPhone(screen) {
  const container = screen?.container;
  if (!container?.addEventListener || container.__detailPhone) return;
  container.__detailPhone = true;
  container.addEventListener("click", (event) => {
    const button = event.target?.closest?.("[data-phone-action]");
    if (!button) return;
    event.stopPropagation();
    if (button.dataset.phoneAction === "share") {
      void share(screen, button);
      return;
    }
    if (button.dataset.phoneAction === "cast") {
      void handleCastDetailClick();
      return;
    }
    if (button.dataset.phoneAction === "trailer") {
      screen.playTrailer({ muted: false, restart: true, initiatedByUser: true });
      return;
    }
    if (button.dataset.phoneAction === "download") {
      // The sheet finds the sources itself; the player is not opened (B327).
      void screen.startDownloadChooser();
      return;
    }
    if (button.dataset.phoneAction === "downloadEpisode") {
      void screen.startDownloadChooser({ videoId: button.dataset.videoId });
      return;
    }
    if (button.dataset.phoneAction === "downloadSeason") {
      void screen.startDownloadChooser({ seasonOnly: true });
      return;
    }
    void screen.playDefaultFromHero();
  });
}
