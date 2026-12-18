/* global __NUVIO_BUILD_ID__ */
// The website on an iPad/iPhone home screen (or a tab left open) keeps running
// the code it started with: a new build only showed up after the app was closed
// and opened again. This asks the server which build is online and reloads
// when it is newer, never in the middle of a movie (B217).
const CHECK_EVERY_MS = 5 * 60 * 1000;
const WAIT_IN_PLAYER_MS = 30 * 1000;
const RELOADED_KEY = "nuvioAutoReloadedFor";

export function loadedBuildId() {
  return typeof __NUVIO_BUILD_ID__ !== "undefined" ? String(__NUVIO_BUILD_ID__) : "";
}

export async function fetchOnlineBuildId(fetchImpl = globalThis.fetch) {
  try {
    const response = await fetchImpl(`build-id.json?t=${Date.now()}`, {
      cache: "no-store",
      credentials: "same-origin"
    });
    if (!response?.ok) return "";
    const data = await response.json();
    return String(data?.id || "");
  } catch (_) {
    return "";
  }
}

export function shouldReload({ loaded, online, alreadyReloadedFor = "" }) {
  return Boolean(loaded && online && online !== loaded && online !== alreadyReloadedFor);
}

export function installWebAutoUpdate({
  getRoute,
  fetchImpl = globalThis.fetch,
  reload = () => globalThis.location.reload(),
  storage = globalThis.sessionStorage,
  doc = globalThis.document,
  loaded = loadedBuildId()
} = {}) {
  if (!loaded || typeof fetchImpl !== "function") return () => {};
  let waiting = null;
  const check = async () => {
    if (doc?.visibilityState && doc.visibilityState !== "visible") return;
    const online = await fetchOnlineBuildId(fetchImpl);
    const already = (() => {
      try {
        return storage?.getItem(RELOADED_KEY) || "";
      } catch (_) {
        return "";
      }
    })();
    if (!shouldReload({ loaded, online, alreadyReloadedFor: already })) return;
    if (getRoute?.() === "player") {
      // Not in the middle of a movie: try again soon.
      clearTimeout(waiting);
      waiting = setTimeout(check, WAIT_IN_PLAYER_MS);
      return;
    }
    try {
      storage?.setItem(RELOADED_KEY, online);
    } catch (_) {
      // Without storage a failed reload could repeat; the check stays the same.
    }
    reload();
  };
  const onVisible = () => {
    if (!doc?.visibilityState || doc.visibilityState === "visible") void check();
  };
  doc?.addEventListener?.("visibilitychange", onVisible);
  const timer = setInterval(() => void check(), CHECK_EVERY_MS);
  setTimeout(() => void check(), 15000);
  return () => {
    clearInterval(timer);
    clearTimeout(waiting);
    doc?.removeEventListener?.("visibilitychange", onVisible);
  };
}
