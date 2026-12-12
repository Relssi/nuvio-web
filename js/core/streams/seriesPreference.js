// What the person chose while watching a series, repeated on the next episodes
// (B91): the quality, the kind of sound ("pt", "original" or "borrowed") and
// the add-on. Kept on this device, per title.
import { dubRank } from "./streamOrdering.js";
import { resolutionId } from "./playerQualityMenu.js";
import { orderStreamsForAutoPlay } from "./streamCategories.js";

const KEY = "nuvioSeriesChoices";
const MAX_TITLES = 100;

function readAll() {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) || "{}") || {};
  } catch (_) {
    return {};
  }
}

export function loadSeriesChoice(itemId) {
  return (itemId && readAll()[itemId]) || null;
}

export function saveSeriesChoice(itemId, patch = {}) {
  if (!itemId) return;
  const all = readAll();
  all[itemId] = { ...all[itemId], ...patch, at: Date.now() };
  const newest = Object.entries(all)
    .sort((left, right) => right[1].at - left[1].at)
    .slice(0, MAX_TITLES);
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(Object.fromEntries(newest)));
  } catch (_) {
    // Storage full: the choice lasts only for this episode.
  }
}

// The automatic order (dubbed first), then what matches the choice on top:
// sound first, then quality, then the same add-on.
export function orderForSeries(streams = [], choice = null) {
  const ordered = orderStreamsForAutoPlay(streams);
  if (!choice) return ordered;
  const score = (stream) => {
    const dubbed = dubRank(stream) <= 2;
    const sound = !choice.audio ? 0 : (choice.audio === "pt") === dubbed ? 4 : 0;
    const quality = choice.resolution && resolutionId(stream) === choice.resolution ? 2 : 0;
    const addon = choice.addon && stream.addonName === choice.addon ? 1 : 0;
    return sound + quality + addon;
  };
  return ordered
    .map((stream, index) => ({ stream, index, score: score(stream) }))
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map((entry) => entry.stream);
}
