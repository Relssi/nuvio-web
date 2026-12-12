import { isAnimeContext } from "./audioDefault.js";
// The source screen is organised by what the person wants to watch (4K,
// 1080p, dubbed or not) instead of by add-on (B61).
import { dubRank, streamResolutionScore } from "./streamOrdering.js";

// In the order they are shown.
const CATEGORIES = [
  { id: "__cat_4k_dub", label: "4K Dublado" },
  { id: "__cat_1080_dub", label: "1080p Dublado" },
  { id: "__cat_4k", label: "4K" },
  { id: "__cat_1080", label: "1080p" },
  { id: "__cat_other_dub", label: "Outras dubladas" },
  { id: "__cat_other", label: "Outras" }
];

export function streamCategoryId(stream = {}) {
  const resolution = streamResolutionScore(stream);
  // 0-2: TorBox confirmed Portuguese, or the name says PT-BR / dubbed / Dual.
  const dubbed = dubRank(stream) <= 2;
  const size = resolution >= 2160 ? "4k" : resolution === 1080 ? "1080" : "other";
  return `__cat_${size}${dubbed ? "_dub" : ""}`;
}

export function streamCategoryLabel(id) {
  return CATEGORIES.find((category) => category.id === id)?.label || "";
}

// Stable: inside a category the previous order is kept.
export function sortStreamsByCategory(streams = []) {
  const position = (stream) =>
    CATEGORIES.findIndex((category) => category.id === streamCategoryId(stream));
  return [...streams].sort((left, right) => position(left) - position(right));
}

// Only the categories that have at least one source, in display order.
export function presentStreamCategories(streams = []) {
  const present = new Set(streams.map(streamCategoryId));
  return CATEGORIES.filter((category) => present.has(category.id)).map((category) => category.id);
}

// Title above a card: only where a new category starts.
export function streamCategoryHeader(stream, previous = null) {
  const id = streamCategoryId(stream);
  return previous && streamCategoryId(previous) === id ? "" : streamCategoryLabel(id);
}

// Which source plays by itself (B65): dubbed 1080p first, the best balance of
// picture and smooth playback; then dubbed 4K, then without dubbing.
const AUTO_PLAY_ORDER = [
  "__cat_1080_dub",
  "__cat_4k_dub",
  "__cat_other_dub",
  "__cat_1080",
  "__cat_4k",
  "__cat_other"
];

const FOREIGN =
  /🇯🇵|🇰🇷|🇨🇳|🇷🇺|🇮🇳|🇮🇹|🇫🇷|🇩🇪|🇪🇸|🇲🇽|\b(jpn|japanese|korean|chinese|rus|russian|hindi|tamil|telugu|italian|ita|french|truefrench|vostfr|german|latino|castellano)\b/i;
const HOME_LANGUAGES = /🇧🇷|🇵🇹|🇺🇸|🇬🇧|\b(pt[\s._-]?br|dublado|dual|multi|eng|english)\b/i;

// The name announces a foreign language and neither English nor Portuguese.
export function isForeignOnly(stream = {}) {
  const text = [stream.name, stream.title, stream.description, stream.behaviorHints?.filename]
    .map((value) => String(value || ""))
    .join(" ");
  return FOREIGN.test(text) && !HOME_LANGUAGES.test(text);
}

export function orderStreamsForAutoPlay(streams = []) {
  // Anime: the versions without dubbing first (B83).
  const order = isAnimeContext()
    ? [...AUTO_PLAY_ORDER].sort((a, b) => Number(a.endsWith("_dub")) - Number(b.endsWith("_dub")))
    : AUTO_PLAY_ORDER;
  // A file that surely has Portuguese comes before any that only says "Dual"
  // (B89), whatever its size.
  const onlyDual = (stream) =>
    !isAnimeContext() && dubRank(stream) === 2 ? AUTO_PLAY_ORDER.length / 2 : 0;
  const position = (stream) =>
    order.indexOf(streamCategoryId(stream)) +
    onlyDual(stream) +
    (isForeignOnly(stream) ? AUTO_PLAY_ORDER.length : 0);
  return [...streams].sort((left, right) => position(left) - position(right));
}
