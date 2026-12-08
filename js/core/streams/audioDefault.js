// Which sound a title starts with on the website (B83): Portuguese dubbing for
// everything, except anime, which starts in Japanese. It does not depend on the
// account's synced setting. TVs keep their own setting.
let anime = false;

export function setAnimeContext(value) {
  anime = Boolean(value);
}

export function isAnimeContext() {
  return anime;
}

const asText = (value) =>
  (Array.isArray(value) ? value : [value])
    .map((entry) => String(entry?.name || entry || ""))
    .join(" ")
    .toLowerCase();

export function isAnimeTitle(meta = {}, params = {}) {
  const id = String(params?.itemId || meta?.id || "").toLowerCase();
  if (/^(kitsu|mal|anilist|anidb):/.test(id)) return true;
  const type = String(meta?.type || params?.itemType || "").toLowerCase();
  if (type === "anime") return true;
  const genres = asText([meta?.genres, meta?.genre, params?.genres].flat());
  if (/\banime\b/.test(genres)) return true;
  if (!/animation|animação/.test(genres)) return false;
  const language = asText([meta?.originalLanguage, meta?.language, params?.contentLanguage].flat());
  const country = asText([meta?.country, meta?.originCountry].flat());
  return /\b(ja|jpn|japanese)\b/.test(language) || /japan|japão|\bjp\b/.test(country);
}

export function audioSettings(settings = {}, isBrowser = false) {
  if (!isBrowser) return settings;
  return { ...settings, preferredAudioLanguage: anime ? "original" : "pt-br" };
}
