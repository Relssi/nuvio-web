// What makes the automatic dub sync steadier (B62):
// - the delay that worked for a movie + dubbed source is remembered in this
//   browser, so the next time it starts there instead of searching from zero;
// - a big change of delay is only accepted when two checks in a row agree,
//   so one wrong guess does not undo a good sync.
import { brokenStreamKey } from "../../../core/streams/brokenStreamStore.js";

const STORAGE_KEY = "nuvioDubOffsets";
const MAX_ENTRIES = 200;
const BIG_CHANGE_S = 0.3;
const AGREE_S = 0.15;

// Series: one season pack is the same source for every episode, but the delay
// is not, so the episode is part of the key.
export function dubPairKey(movieStream, dubStream, { season = null, episode = null } = {}) {
  const movie = brokenStreamKey(movieStream || {});
  const dub = brokenStreamKey(dubStream || {});
  if (!movie || !dub) return "";
  const part = season != null && episode != null ? `#s${season}e${episode}` : "";
  return `${movie}>${dub}${part}`;
}

function load() {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || "{}") || {};
  } catch (_) {
    return {};
  }
}

export function recallDubOffset(key) {
  const entry = key ? load()[key] : null;
  return entry && Number.isFinite(entry.offset) && entry.ratio > 0 ? entry : null;
}

// A dub from another cut is remembered with its pieces (B310), so the next time it
// plays the same way without measuring again.
export function rememberDubOffset(
  key,
  { offset, ratio, manual = false, server = false, pieces = null, end = 0 }
) {
  if (!key || !Number.isFinite(offset) || !(ratio > 0)) return;
  const cut = Array.isArray(pieces) && pieces.length ? { pieces, end: Number(end) || 0 } : {};
  try {
    const entries = {
      ...load(),
      [key]: { offset, ratio, manual, ...(server ? { server } : {}), ...cut, at: Date.now() }
    };
    const newest = Object.entries(entries)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, MAX_ENTRIES);
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(newest)));
  } catch (_) {
    // Private mode or full storage: nothing is remembered.
  }
}

// "accept" the new estimate, or keep it as "pending" until the next check
// agrees with it. Small corrections are accepted at once.
export function judgeDubEstimate(result, current, pending = null) {
  const same = (a, b, within) =>
    Math.abs(a.offset - b.offset) < within && Math.abs(a.ratio - b.ratio) <= 0.0005;
  if (same(result, current, BIG_CHANGE_S)) return { accept: true, pending: null };
  if (pending && same(result, pending, AGREE_S)) return { accept: true, pending: null };
  return { accept: false, pending: { offset: result.offset, ratio: result.ratio } };
}
