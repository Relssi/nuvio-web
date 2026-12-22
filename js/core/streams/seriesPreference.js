// What the person chose while watching a series, repeated on the next episodes
// (B91): the quality, the kind of sound ("pt", "original" or "borrowed") and
// the add-on. Kept on this device, per title.
import { dubRank, preservesAddonOrder } from "./streamOrdering.js";
import { resolutionId } from "./playerQualityMenu.js";
import { orderStreamsForAutoPlay } from "./streamCategories.js";
import { ProfileManager } from "../profile/profileManager.js";

const KEY = "nuvioSeriesChoices";
const MAX_TITLES = 100;

// Each profile has its own choices. The first one keeps the key used before.
function storageKey() {
  let id = "1";
  try {
    id = String(ProfileManager.getActiveProfileId() || "1");
  } catch (_) {
    // No profile yet: the first one.
  }
  return id === "1" ? KEY : `${KEY}:${id}`;
}

function readAll() {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(storageKey()) || "{}") || {};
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
    globalThis.localStorage?.setItem(storageKey(), JSON.stringify(Object.fromEntries(newest)));
  } catch (_) {
    // Storage full: the choice lasts only for this episode.
  }
}

// The automatic order (dubbed first), then what matches the choice on top:
// the same add-on first, then sound, then quality (B105).
export function orderForSeries(streams = [], choice = null) {
  const ordered = orderStreamsForAutoPlay(streams);
  if (!choice || preservesAddonOrder()) return ordered;
  const score = (stream) => {
    const dubbed = dubRank(stream) <= 2;
    // With no sound chosen yet, dubbed still beats the remembered add-on.
    const sound = ((choice.audio || "pt") === "pt") === dubbed ? 4 : 0;
    const addon = choice.addon && stream.addonName === choice.addon ? 8 : 0;
    const quality = choice.resolution && resolutionId(stream) === choice.resolution ? 1 : 0;
    return addon + sound + quality;
  };
  return ordered
    .map((stream, index) => ({ stream, index, score: score(stream) }))
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map((entry) => entry.stream);
}

// B316: the add-on the series was being watched on has not answered yet (it is
// slower than the others): the automatic choice waits for it a little, so a
// faster add-on (an English source, a short advert) does not take its place.
export function rememberedAddonMissing(choice, ready = [], installedNames = new Set()) {
  const addon = String(choice?.addon || "").trim();
  if (!addon || !installedNames.has(addon)) return "";
  return ready.some((stream) => String(stream?.addonName || "").trim() === addon) ? "" : addon;
}
