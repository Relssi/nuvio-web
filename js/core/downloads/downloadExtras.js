// What goes with a download (B329): its Portuguese subtitle, whether it was
// already watched (so it can be deleted), and how a whole season is planned.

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

// The player in the app reads WebVTT; the file saved on the phone stays SRT,
// which VLC and Infuse open next to the video.
export function srtToVtt(text) {
  const body = String(text || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n");
  if (/^WEBVTT/.test(body)) return body;
  return `WEBVTT\n\n${body.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{1,3})/g, "$1.$2")}`;
}

// The subtitle's name: the video's name with .srt, so players find it alone.
export function subtitleNameFor(videoName = "") {
  const base = String(videoName || "video").replace(/\.[a-z0-9]{2,4}$/i, "");
  return `${base}.pt-BR.srt`;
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
    .filter((entry) => entry?.id && Number(entry.season) === Number(season))
    .filter((entry) => !(entry.released && Date.parse(entry.released) > now))
    .sort((a, b) => Number(a.episode) - Number(b.episode));
}

// For an episode of a season download: the lightest version that matches what
// was asked for (PT-BR, a quality), or the lightest one if none matches.
export function pickPlannedOption(options = [], preference = {}) {
  let pool = Array.isArray(options) ? options.filter((option) => option?.url) : [];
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

// The name the saved file gets (B329): "Filme (2002)" or
// "Série - S01E02 - Episódio", the way VLC, Infuse and Plex read it, instead
// of the release name ("Spiderman.2002.720p.BluRay.x265-GalaxyRG").
const cleanPart = (value) =>
  Array.from(String(value || ""))
    .map((char) => (char.charCodeAt(0) < 32 ? " " : char))
    .join("")
    .replace(/\s*:\s*/g, " - ")
    .replace(/[\\/*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "")
    .slice(0, 120);

const pad = (value) => String(Number(value)).padStart(2, "0");

export function friendlyName(item = {}) {
  const media = item.media || {};
  const title = cleanPart(media.title || item.title);
  if (!title || title === "Download") return "";
  const where = item.context || {};
  if (where.season != null && where.episode != null) {
    const code = `S${pad(where.season)}E${pad(where.episode)}`;
    const episode = cleanPart(media.episodeTitle);
    return [title, code, episode].filter(Boolean).join(" - ");
  }
  const year = String(media.year || "").match(/\d{4}/)?.[0];
  return year ? `${title} (${year})` : title;
}
