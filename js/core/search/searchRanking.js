// Search results order (B331). Addons return names that look like the query
// but belong to unrelated films ("duna" → "A House of Dynamite"), and leave
// well-known titles after obscure ones. Each row is ordered by:
//   1. plausible matches first: TMDB found it for the same search, the title
//      matches the query well, or the addon put it among its first three (a translated name such as "O Rei Leão" for
//      "The Lion King" only matches inside the addon);
//   2. then a score: popularity on TMDB (for the same search), known title
//      (in the Rotten Tomatoes table), how well the title matches, and the
//      addon's own position.

const STOP_WORDS = new Set([
  "a",
  "o",
  "as",
  "os",
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "the",
  "of",
  "and",
  "an",
  "el",
  "la",
  "le",
  "um",
  "uma"
]);

export function foldTitle(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const wordsOf = (text) => text.split(" ").filter(Boolean);
const significant = (words) =>
  words.filter((word) => !STOP_WORDS.has(word) && (word.length >= 3 || /\d/.test(word)));

// One letter added, missing or changed ("duna" ~ "dune").
function nearWord(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else {
      i += 1;
      j += 1;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

// 4 exact, 3 starts with the query, 2.5 every word, 1.5 a word or a near word, 0 none.
export function titleMatch(title, query) {
  const t = foldTitle(title);
  const q = foldTitle(query);
  if (!t || !q) return 0;
  if (t === q) return 4;
  const tWords = wordsOf(t);
  const qWords = significant(wordsOf(q));
  if (t.startsWith(`${q} `) || t.startsWith(q)) return 3;
  if (
    qWords.length &&
    qWords.every((word) => tWords.some((part) => part === word || part.startsWith(word)))
  )
    return 2.5;
  if (
    qWords.some((word) =>
      tWords.some((part) => part === word || part.startsWith(word) || nearWord(part, word))
    )
  )
    return 1.5;
  return 0;
}

function bestMatch(item, query) {
  const names = [
    item?.name,
    item?.title,
    item?.originalName,
    item?.original_title,
    ...(Array.isArray(item?.aliases) ? item.aliases : [])
  ];
  return names.reduce((best, name) => Math.max(best, titleMatch(name, query)), 0);
}

function knownScore(score) {
  return score ? 2 : 0;
}

// popularity: what TMDB returned for the same search ({ popularity, votes }), or null.
function popularScore(hit) {
  if (!hit) return 0;
  // Popularity must outweigh an exact name: "Duna" (2021, nobody saw it) is not "Dune".
  return (
    6 +
    Math.min(6, Math.log10(1 + hit.popularity) * 2.5) +
    Math.min(3, Math.log10(1 + hit.votes) * 0.75)
  );
}

export function rankSearchResults(
  items = [],
  query = "",
  { getScore = () => null, getPopularity = () => null } = {}
) {
  const list = Array.isArray(items) ? items : [];
  if (list.length < 2 || !foldTitle(query)) return list;
  const scored = list.map((item, index) => {
    const match = bestMatch(item, query);
    const popular = getPopularity(item);
    const plausible = Boolean(popular) || match >= 2.5 || index < 3;
    const position = 4 * (1 - index / list.length);
    const score = popularScore(popular) + knownScore(getScore(item)) + match * 0.75 + position;
    return { item, index, plausible, score };
  });
  scored.sort(
    (a, b) => Number(b.plausible) - Number(a.plausible) || b.score - a.score || a.index - b.index
  );
  return scored.map((entry) => entry.item);
}
