// How popular each search result is, from TMDB's own search (B331). TMDB
// knows Portuguese titles ("O Rei Leão" is "The Lion King") and ranks by
// popularity, so a title it returns for the query is a real match, and its
// popularity says which comes first.
import { foldTitle } from "./searchRanking.js";

const yearOf = (value) => String(value || "").match(/\b(18|19|20)\d{2}\b/)?.[0] || "";

export function popularityKeys(item = {}) {
  const year = yearOf(item.releaseInfo || item.year || item.released || item.releaseDate);
  const names = [item.name, item.title, item.originalName, item.original_title]
    .map(foldTitle)
    .filter(Boolean);
  const keys = [];
  const tmdb = String(item.id || "").match(/^tmdb:(\d+)/)?.[1] || item.tmdbId;
  if (tmdb) keys.push(`tmdb:${tmdb}`);
  // The original title first: a catalog name is usually the original one, and
  // an obscure "Duna" (2021) must not take the place of "Dune" (2021).
  for (const kind of ["o", "l"])
    names.forEach((name) => year && keys.push(`${kind}:${name}|${year}`));
  for (const kind of ["o", "l"]) names.forEach((name) => keys.push(`${kind}:${name}`));
  return keys;
}

export function buildPopularityMap(results = []) {
  const map = new Map();
  const put = (key, entry) => {
    if (!key) return;
    const existing = map.get(key);
    if (!existing || existing.popularity < entry.popularity) map.set(key, entry);
  };
  results.forEach((raw, rank) => {
    const entry = {
      popularity: Number(raw.popularity || 0),
      votes: Number(raw.vote_count || 0),
      rank
    };
    const year = yearOf(raw.release_date || raw.first_air_date);
    put(`tmdb:${raw.id}`, entry);
    const add = (kind, names) =>
      names
        .map(foldTitle)
        .filter(Boolean)
        .forEach((name) => {
          if (year) put(`${kind}:${name}|${year}`, entry);
          put(`${kind}:${name}`, entry);
        });
    add("o", [raw.original_title, raw.original_name]);
    add("l", [raw.title, raw.name]);
  });
  return map;
}

export function lookupPopularity(map, item) {
  if (!map?.size) return null;
  for (const key of popularityKeys(item)) {
    const hit = map.get(key);
    if (hit) return hit;
  }
  return null;
}

export async function fetchTmdbPopularity(
  query,
  { apiKey = "", language = "pt-BR", fetchImpl = globalThis.fetch, signal = null } = {}
) {
  const text = String(query || "").trim();
  if (!apiKey || text.length < 2) return new Map();
  const ask = async (media) => {
    const params = new URLSearchParams({
      api_key: apiKey,
      query: text,
      language,
      include_adult: "false",
      page: "1"
    });
    try {
      const response = await fetchImpl(`https://api.themoviedb.org/3/search/${media}?${params}`, {
        signal
      });
      const payload = response.ok ? await response.json() : null;
      return Array.isArray(payload?.results) ? payload.results : [];
    } catch (_) {
      return [];
    }
  };
  const [movies, shows] = await Promise.all([ask("movie"), ask("tv")]);
  return buildPopularityMap([...movies, ...shows]);
}
