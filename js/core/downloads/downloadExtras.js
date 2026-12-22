// What goes with a download (B329): its Portuguese subtitle, whether it was
// already watched (so it can be deleted), and how a whole season is planned.
import { streamResolutionScore } from "../streams/streamOrdering.js";
export { friendlyName, srtToVtt, subtitleNameFor } from "./downloadFile.js";

export const DOWNLOAD_QUALITIES = ["4K", "1440p", "1080p", "720p", "576p", "480p"];

export function downloadQuality(source) {
  const resolution = streamResolutionScore(source);
  return resolution === 2160 ? "4K" : resolution > 0 ? `${resolution}p` : "";
}

export function matchesSeasonDownload(item, videoId, plan) {
  if (item.media?.videoId !== videoId) return false;
  if (!plan?.strictQuality || !plan.quality) return true;
  const quality = item.source
    ? downloadQuality(item.source)
    : item.plan?.strictQuality
      ? item.plan.quality
      : "";
  return quality === plan.quality;
}

const PT_BR_CODES = new Set(["pob", "pb", "pt-br", "ptbr", "pt_br", "por-br", "brazilian"]);
const PT_CODES = new Set(["por", "pt", "pt-pt", "portuguese"]);

// 0 = Brazilian Portuguese, 1 = other Portuguese, -1 = another language.
export function subtitleLanguageRank(entry = {}) {
  const lang = String(entry.lang || entry.language || entry.languageCode || "")
    .trim()
    .toLowerCase();
  const label = String(entry.label || entry.name || entry.title || "").toLowerCase();
  if (PT_BR_CODES.has(lang) || /brazil|brasil|pt-?br/.test(label)) return 0;
  if (PT_CODES.has(lang) || /portugu/.test(label)) return 1;
  return -1;
}

export function pickPtBrSubtitle(list = []) {
  let best = null;
  let bestRank = Infinity;
  for (const entry of Array.isArray(list) ? list : []) {
    if (!entry?.url) continue;
    const rank = subtitleLanguageRank(entry);
    if (rank < 0 || rank >= bestRank) continue;
    best = entry;
    bestRank = rank;
  }
  return best;
}

export function looksLikeSubtitle(text) {
  const head = String(text || "").slice(0, 4000);
  return /^\uFEFF?WEBVTT/.test(head) || /\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/.test(head);
}

// The season and episode come from the download itself (its context).
const sameTitle = (itemId, where, entry) => {
  if (String(entry?.contentId || "") !== String(itemId)) return false;
  if (where.season == null) return entry.season == null;
  return (
    Number(entry.season) === Number(where.season) && Number(entry.episode) === Number(where.episode)
  );
};

// Watched: marked as watched in the app, played to 90% in the app, or played
// to 90% in the downloads player.
export function isWatched(item, { progress = [], watched = [] } = {}) {
  if (item?.watchedAt) return true;
  const media = item?.media;
  if (!media?.itemId) return false;
  const where = {
    season: item.context?.season ?? media.season ?? null,
    episode: item.context?.episode ?? media.episode ?? null
  };
  if ((watched || []).some((entry) => sameTitle(media.itemId, where, entry))) return true;
  return (progress || []).some(
    (entry) =>
      sameTitle(media.itemId, where, entry) &&
      Number(entry.durationMs) > 0 &&
      Number(entry.positionMs) / Number(entry.durationMs) >= 0.9
  );
}

// The episodes of one season that are already out, in order.
export function seasonEpisodes(episodes = [], season, now = Date.now()) {
  return (Array.isArray(episodes) ? episodes : [])
    .filter(
      (entry) => entry?.id && entry.available !== false && Number(entry.season) === Number(season)
    )
    .filter((entry) => !(entry.released && Date.parse(entry.released) > now))
    .sort((a, b) => Number(a.episode) - Number(b.episode));
}

// For an episode of a season download: the lightest version that matches what
// was asked for (PT-BR, a quality), or the lightest one if none matches.
export function pickPlannedOption(options = [], preference = {}) {
  let pool = Array.isArray(options) ? options.filter((option) => option?.url) : [];
  if (preference.strictQuality && preference.quality) {
    pool = pool.filter((option) => option.quality === preference.quality);
  }
  if (!pool.length) return null;
  if (preference.ptBr) {
    const dubbed = pool.filter((option) => option.isPtBr);
    if (dubbed.length) pool = dubbed;
  }
  if (preference.quality) {
    const same = pool.filter((option) => option.quality === preference.quality);
    if (same.length) pool = same;
  }
  return pool[0];
}
