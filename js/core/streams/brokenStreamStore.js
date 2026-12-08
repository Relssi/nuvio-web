// Sources that failed to play are hidden from the source lists (B60). Kept in
// this browser for 3 days, because links and servers often come back. A source
// that plays again is forgotten, and a list is never emptied: when every
// source of a title failed, all of them are shown again.

const STORAGE_KEY = "nuvioBrokenStreams";
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 400;

function load(now = Date.now()) {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || "{}");
    return Object.fromEntries(
      Object.entries(raw || {}).filter(([, at]) => now - Number(at) < MAX_AGE_MS)
    );
  } catch (_) {
    return {};
  }
}

function save(entries) {
  try {
    const list = Object.entries(entries)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_ENTRIES);
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(list)));
  } catch (_) {
    // Private mode or full storage: nothing is remembered.
  }
}

// A torrent file is the same whatever addon listed it. A direct link changes
// its address often, so it is known by the addon and the file's name.
export function brokenStreamKey(stream = {}) {
  const raw = stream?.raw || {};
  const hash = String(
    stream?.infoHash ||
      stream?.clientResolve?.infoHash ||
      raw.infoHash ||
      raw.clientResolve?.infoHash ||
      ""
  )
    .trim()
    .toLowerCase();
  if (hash) return `${hash}:${stream?.fileIdx ?? raw.fileIdx ?? "*"}`;
  const name =
    stream?.behaviorHints?.filename ||
    raw.behaviorHints?.filename ||
    [raw.name, raw.title, raw.description].filter(Boolean).join("|");
  if (!name) return "";
  return `${stream?.addonName || raw.addonName || ""}|${name}`;
}

export function markBrokenStream(stream) {
  // Without internet every source "fails": remember nothing then.
  if (globalThis.navigator?.onLine === false) return;
  const key = brokenStreamKey(stream);
  if (key) save({ ...load(), [key]: Date.now() });
}

export function forgetBrokenStream(stream) {
  const key = brokenStreamKey(stream);
  const entries = load();
  if (key && entries[key]) {
    delete entries[key];
    save(entries);
  }
}

export function hideBrokenStreams(streams = []) {
  const entries = load();
  const working = streams.filter((stream) => !entries[brokenStreamKey(stream)]);
  return working.length ? working : streams;
}
