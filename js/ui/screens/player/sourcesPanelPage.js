// Which sources the quality window shows (B330). The add-on in use is the page
// it opens on, and the source playing (or being switched to) is always on it,
// so it can be seen highlighted, even when it is not among the first four.

export const addonKey = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();

export const sameAddon = (stream, addon) => addonKey(stream?.addonName) === addonKey(addon);

const isOneOf = (stream, keep) =>
  keep.some((item) => item && (item === stream || (item.url && item.url === stream?.url)));

export function visibleSources(ranked = [], { addon = "", keep = [], limit = 4 } = {}) {
  const wanted = keep.filter(Boolean);
  if (addonKey(addon)) {
    const page = ranked.filter((stream) => sameAddon(stream, addon));
    const last = page.reduce((end, stream, index) => (isOneOf(stream, wanted) ? index : end), -1);
    return page.slice(0, Math.max(limit, last + 1));
  }
  // "Todos": one card per add-on; for the add-on in use, the source in use.
  const firstOf = new Map();
  ranked.forEach((stream) => {
    const key = addonKey(stream.addonName);
    if (!firstOf.has(key)) firstOf.set(key, stream);
  });
  wanted.forEach((stream) => {
    const key = addonKey(stream.addonName);
    const match = ranked.find((item) => isOneOf(item, [stream]));
    if (match && firstOf.has(key)) firstOf.set(key, match);
  });
  return [...firstOf.values()];
}

// The add-on name as the chips write it, or "" when nothing is playing.
export function playingAddon(stream, fallback = "") {
  return String(stream?.addonName || fallback || "").trim();
}
