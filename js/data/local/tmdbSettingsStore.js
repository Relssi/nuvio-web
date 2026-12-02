import { createProfileScopedStore } from "./profileScopedStore.js";
import { LocalStore } from "../../core/storage/localStore.js";
import { TMDB_API_KEY } from "../../config.js";

const KEY = "tmdbSettings";

const DEFAULTS = {
  // With a TMDB key on the server, titles come in Brazilian Portuguese by default (B58).
  enabled: Boolean(TMDB_API_KEY),
  modernHomeEnabled: Boolean(TMDB_API_KEY),
  enrichContinueWatching: true,
  language: "pt-BR",
  useArtwork: true,
  useBasicInfo: true,
  useDetails: true,
  useCredits: true,
  useProductions: true,
  useNetworks: true,
  useEpisodes: true,
  useSeasonPosters: false,
  useTrailers: true,
  useMoreLikeThis: true,
  useCollections: true
};

const PT_BR_APPLIED_KEY = "tmdbPtBrDefaultApplied";

export function normalizeTmdbLanguageCode(value = DEFAULTS.language) {
  const normalized = String(value || DEFAULTS.language)
    .trim()
    .replace(/_/g, "-");
  if (!normalized) {
    return DEFAULTS.language;
  }

  const [rawLanguage = DEFAULTS.language, rawRegion = ""] = normalized.split("-", 2);
  const language = rawLanguage.toLowerCase() || DEFAULTS.language;
  const region = /^[a-z]{2}$/i.test(rawRegion) ? rawRegion.toUpperCase() : rawRegion;
  return region ? `${language}-${region}` : language;
}

function normalizeTmdbSettings(value = {}) {
  const source = value && typeof value === "object" ? value : {};
  return {
    enabled: Boolean(source.enabled),
    modernHomeEnabled: Boolean(source.modernHomeEnabled),
    enrichContinueWatching: source.enrichContinueWatching !== false,
    language: normalizeTmdbLanguageCode(source.language),
    useArtwork: source.useArtwork !== false,
    useBasicInfo: source.useBasicInfo !== false,
    useDetails: source.useDetails !== false,
    useCredits: source.useCredits !== false,
    useProductions: source.useProductions !== false,
    useNetworks: source.useNetworks !== false,
    useEpisodes: source.useEpisodes !== false,
    useSeasonPosters: source.useSeasonPosters === true,
    useTrailers: source.useTrailers !== false,
    useMoreLikeThis: source.useMoreLikeThis !== false,
    useCollections: source.useCollections !== false
  };
}

const store = createProfileScopedStore({
  key: KEY,
  normalize: normalizeTmdbSettings
});

export const TmdbSettingsStore = {
  getForProfile(profileId) {
    return store.getForProfile(profileId);
  },

  get() {
    return store.get();
  },

  replaceForProfile(profileId, nextValue, options = {}) {
    return store.replaceForProfile(profileId, nextValue, options);
  },

  setForProfile(profileId, partial, options = {}) {
    return store.setForProfile(profileId, partial, options);
  },

  set(partial, options = {}) {
    return store.set(partial, options);
  }
};

// One time per browser: profiles that saved the old English / disabled default
// get Brazilian Portuguese too, so synopses, titles and logos are translated.
// Only when the server has a TMDB key; later changes in Settings are kept.
export function applyPortugueseTmdbDefaultOnce() {
  if (!TMDB_API_KEY || LocalStore.get(PT_BR_APPLIED_KEY, false)) {
    return false;
  }
  const saved = LocalStore.get(KEY, null);
  const ids = new Set(["1", ...Object.keys(saved?.profiles || {})]);
  ids.forEach((profileId) => {
    TmdbSettingsStore.setForProfile(profileId, {
      enabled: true,
      modernHomeEnabled: true,
      language: "pt-BR"
    });
  });
  LocalStore.set(PT_BR_APPLIED_KEY, true);
  return true;
}
