// The list of downloads, kept in the browser so it survives closing the page.
export const DOWNLOADS_KEY = "nuvio.downloads.v1";
const MAX_ITEMS = 60;
const TRANSIENT = ["loaded", "nativeUrl", "speed", "left"];

export const ACTIVE_STATUSES = ["preparing", "downloading"];

export function sanitizeFilename(name = "", fallback = "download.mp4") {
  const cleaned = Array.from(String(name || ""))
    .map((char) => (char.charCodeAt(0) < 32 ? " " : char))
    .join("")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 150);
  return cleaned || fallback;
}

// The same title from the same release is one download, not two.
export function itemKey(source = {}, context = {}) {
  const part = source.infoHash || source.url || source.title || source.name || "";
  const file = source.fileIdx ?? "";
  return [String(part).slice(0, 200), file, context.season ?? "", context.episode ?? ""].join("|");
}

export function loadItems(storage = globalThis.localStorage) {
  let list = [];
  try {
    const parsed = JSON.parse(storage?.getItem(DOWNLOADS_KEY) || "[]");
    if (Array.isArray(parsed)) list = parsed;
  } catch (_) {}
  return list
    .filter((item) => item && typeof item.id === "string")
    .map((item) => {
      // A page that closed in the middle leaves these states behind.
      if (ACTIVE_STATUSES.includes(item.status)) {
        return { ...item, status: "paused", interrupted: true };
      }
      if (item.status === "native") return { ...item, status: "paused" };
      return item;
    });
}

function persistable(items) {
  return items.map((item) => {
    const copy = { ...item };
    for (const field of TRANSIENT) delete copy[field];
    return copy;
  });
}

export function saveItems(items, storage = globalThis.localStorage) {
  // Finished ones go first when the list is too long.
  let list = persistable(items);
  if (list.length > MAX_ITEMS) {
    const keep = list.filter((item) => !["saved", "done"].includes(item.status));
    const finished = list.filter((item) => ["saved", "done"].includes(item.status));
    list = [...keep, ...finished].slice(0, MAX_ITEMS);
  }
  try {
    storage?.setItem(DOWNLOADS_KEY, JSON.stringify(list));
    return true;
  } catch (_) {
    // Out of room in the browser's storage: drop the heavy part of old items.
    try {
      const light = list.map((item) =>
        ["saved", "done"].includes(item.status) ? { ...item, source: null } : item
      );
      storage?.setItem(DOWNLOADS_KEY, JSON.stringify(light));
      return true;
    } catch (_) {
      return false;
    }
  }
}

export function newId(now = Date.now(), random = Math.random) {
  return `d${now.toString(36)}${Math.floor(random() * 1e6).toString(36)}`;
}

// A plain copy of the stream that can be saved and used again later.
export function cloneSource(source) {
  try {
    return JSON.parse(JSON.stringify(source));
  } catch (_) {
    const keep = [
      "infoHash",
      "fileIdx",
      "url",
      "title",
      "name",
      "description",
      "behaviorHints",
      "clientResolve",
      "addonName",
      "filename",
      "mimeType",
      "sourceType"
    ];
    const copy = {};
    for (const key of keep) {
      try {
        copy[key] = JSON.parse(JSON.stringify(source?.[key] ?? null));
      } catch (_) {}
    }
    return copy;
  }
}
