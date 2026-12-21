// Discover "Serviço" filter (B331): what is on Netflix, Prime Video, Disney+…
// in Brazil, most popular first, from TMDB (the same data the collections use).
// Each title gets its IMDb id, so it opens, plays and shows its scores like any
// catalog title.

export const SERVICE_REGION = "BR";

export const STREAMING_SERVICES = Object.freeze([
  { value: "", label: "Todos" },
  { value: "netflix", label: "Netflix", ids: "8|1796" },
  { value: "prime", label: "Prime Video", ids: "119|2100" },
  { value: "disney", label: "Disney+", ids: "337" },
  { value: "max", label: "HBO Max", ids: "1899|1825" },
  { value: "apple", label: "Apple TV+", ids: "350" },
  { value: "globoplay", label: "Globoplay", ids: "307" },
  { value: "paramount", label: "Paramount+", ids: "531|2303|582" },
  { value: "crunchyroll", label: "Crunchyroll", ids: "283" },
  { value: "mubi", label: "MUBI", ids: "11" },
  { value: "claro", label: "Claro video", ids: "167" }
]);

export const serviceFor = (value) =>
  STREAMING_SERVICES.find((entry) => entry.value === value && entry.ids) || null;

export const serviceLabel = (value) => serviceFor(value)?.label || "Todos";

const fold = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();

// Catalog genre names (Cinemeta's English ones, or Portuguese) to TMDB ids.
const MOVIE_GENRES = {
  action: 28,
  acao: 28,
  adventure: 12,
  aventura: 12,
  animation: 16,
  animacao: 16,
  comedy: 35,
  comedia: 35,
  crime: 80,
  documentary: 99,
  documentario: 99,
  drama: 18,
  family: 10751,
  familia: 10751,
  fantasy: 14,
  fantasia: 14,
  history: 36,
  historia: 36,
  horror: 27,
  terror: 27,
  music: 10402,
  musica: 10402,
  mystery: 9648,
  misterio: 9648,
  romance: 10749,
  "science fiction": 878,
  "sci fi": 878,
  "ficcao cientifica": 878,
  thriller: 53,
  suspense: 53,
  war: 10752,
  guerra: 10752,
  western: 37,
  faroeste: 37
};

const TV_GENRES = {
  action: 10759,
  acao: 10759,
  adventure: 10759,
  aventura: 10759,
  "action adventure": 10759,
  animation: 16,
  animacao: 16,
  comedy: 35,
  comedia: 35,
  crime: 80,
  documentary: 99,
  documentario: 99,
  drama: 18,
  family: 10751,
  familia: 10751,
  kids: 10762,
  infantil: 10762,
  mystery: 9648,
  misterio: 9648,
  "science fiction": 10765,
  "sci fi": 10765,
  "ficcao cientifica": 10765,
  fantasy: 10765,
  fantasia: 10765,
  "sci fi fantasy": 10765,
  reality: 10764,
  "reality tv": 10764,
  war: 10768,
  guerra: 10768,
  western: 37,
  faroeste: 37
};

export function tmdbGenreId(name, type = "movie") {
  const key = fold(name);
  if (!key || key === "default") return null;
  return (type === "series" ? TV_GENRES : MOVIE_GENRES)[key] ?? null;
}

// The Ano filter ("2010" = 2010 and later, "older" = before 1970).
export function decadeRange(decade) {
  if (!decade) return {};
  if (decade === "older") return { lte: "1969-12-31" };
  const year = Number(decade);
  return Number.isFinite(year) ? { gte: `${year}-01-01` } : {};
}

export function buildServiceDiscoverUrl({
  service,
  type = "movie",
  genre = "",
  decade = "",
  page = 1,
  language = "pt-BR",
  apiKey = ""
}) {
  const entry = serviceFor(service);
  if (!entry || !apiKey) return "";
  const media = type === "series" ? "tv" : "movie";
  const params = new URLSearchParams({
    api_key: apiKey,
    language,
    page: String(Math.max(1, Math.trunc(Number(page) || 1))),
    sort_by: "popularity.desc",
    watch_region: SERVICE_REGION,
    with_watch_providers: entry.ids,
    with_watch_monetization_types: "flatrate|free|ads",
    include_adult: "false"
  });
  const genreId = tmdbGenreId(genre, type);
  if (genreId) params.set("with_genres", String(genreId));
  const range = decadeRange(decade);
  const dateKey = media === "tv" ? "first_air_date" : "primary_release_date";
  if (range.gte) params.set(`${dateKey}.gte`, range.gte);
  if (range.lte) params.set(`${dateKey}.lte`, range.lte);
  return `https://api.themoviedb.org/3/discover/${media}?${params}`;
}

const IMAGE = "https://image.tmdb.org/t/p/";
const imdbCache = new Map();

async function imdbIdFor(tmdbId, media, { apiKey, fetchImpl, signal }) {
  const key = `${media}:${tmdbId}`;
  if (imdbCache.has(key)) return imdbCache.get(key);
  let id = "";
  try {
    const response = await fetchImpl(
      `https://api.themoviedb.org/3/${media}/${tmdbId}/external_ids?api_key=${apiKey}`,
      {
        signal
      }
    );
    const payload = response.ok ? await response.json() : null;
    id = /^tt\d+$/.test(String(payload?.imdb_id || "")) ? payload.imdb_id : "";
  } catch (_) {
    if (signal?.aborted) throw _;
  }
  imdbCache.set(key, id);
  return id;
}

async function eachLimited(list, limit, run) {
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const index = next;
      next += 1;
      await run(list[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
}

export function mapServiceItem(raw = {}, type = "movie") {
  const name = String(
    raw.title || raw.name || raw.original_title || raw.original_name || ""
  ).trim();
  if (!raw.id || !name) return null;
  const date = String(raw.release_date || raw.first_air_date || "");
  return {
    id: `tmdb:${raw.id}`,
    tmdbId: raw.id,
    type,
    name,
    poster: raw.poster_path ? `${IMAGE}w342${raw.poster_path}` : "",
    background: raw.backdrop_path ? `${IMAGE}w1280${raw.backdrop_path}` : "",
    landscapePoster: raw.backdrop_path ? `${IMAGE}w780${raw.backdrop_path}` : "",
    description: raw.overview || "",
    releaseInfo: date.slice(0, 4),
    released: date,
    popularity: raw.popularity ?? null
  };
}

export async function fetchServicePage({
  service,
  type = "movie",
  genre = "",
  decade = "",
  page = 1,
  language = "pt-BR",
  apiKey = "",
  fetchImpl = globalThis.fetch,
  signal = null
} = {}) {
  const url = buildServiceDiscoverUrl({ service, type, genre, decade, page, language, apiKey });
  if (!url) return { status: "error", message: apiKey ? "unknown_service" : "no_tmdb" };
  const response = await fetchImpl(url, { signal });
  if (!response.ok) return { status: "error", message: `http_${response.status}` };
  const payload = await response.json();
  const media = type === "series" ? "tv" : "movie";
  const items = (payload?.results || []).map((raw) => mapServiceItem(raw, type)).filter(Boolean);
  await eachLimited(items, 6, async (item) => {
    const imdb = await imdbIdFor(item.tmdbId, media, { apiKey, fetchImpl, signal });
    if (imdb) {
      item.id = imdb;
      item.imdb_id = imdb;
    }
  });
  const current = Number(payload?.page || page);
  const total = Number(payload?.total_pages || 0);
  return { status: "success", items, page: current, hasMore: current < Math.min(total, 500) };
}
