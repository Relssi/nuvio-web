import { getPlayingSource } from "./playingSource.js";
// What went wrong, kept on this device so it can be read and copied later
// (B209): the bell with the news has a "Problemas registrados" section.
// Never stores links or keys: addresses are cut down to the site's name.
const KEY = "nuvioProblemLog";
const MAX_ENTRIES = 300;
const REPEAT_MS = 30000;

let title = "";

export function setProblemTitle(name) {
  title = String(name || "").slice(0, 120);
}

export function cleanDetail(value) {
  return String(value?.message || value || "")
    .replace(/magnet:\S+/gi, "magnet")
    .replace(/(?:https?|wss?):\/\/([^\/\s"'?#]+)[^\s"']*/gi, (_, host) => host.replace(/^.*@/, ""))
    .replace(/[A-Za-z0-9_\-.=]{32,}/g, "…")
    .slice(0, 300);
}

export function readProblems() {
  try {
    const list = JSON.parse(globalThis.localStorage?.getItem(KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch (_) {
    return [];
  }
}

export function clearProblems() {
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch (_) {
    // Private mode.
  }
}

let listener = null;

export function onProblem(callback) {
  listener = callback;
}

export function logProblem(what, detail = "", now = Date.now()) {
  try {
    listener?.(String(what), `${title} ${cleanDetail(detail)}`.trim());
    const entry = { at: now, what: String(what), title, detail: cleanDetail(detail) };
    const list = readProblems();
    const last = list[0];
    // The same failure in a loop is one line with a counter.
    if (
      last &&
      last.what === entry.what &&
      last.title === entry.title &&
      last.detail === entry.detail &&
      now - last.at < REPEAT_MS
    ) {
      last.times = (last.times || 1) + 1;
      last.at = now;
    } else {
      list.unshift(entry);
    }
    globalThis.localStorage?.setItem(KEY, JSON.stringify(list.slice(0, MAX_ENTRIES)));
  } catch (_) {
    // Logging must never break the app.
  }
}

export function formatProblems(list = readProblems()) {
  const two = (n) => String(n).padStart(2, "0");
  return list
    .map((entry) => {
      const d = new Date(entry.at);
      const when = `${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
      return [
        when,
        entry.title,
        entry.what + (entry.times > 1 ? ` (${entry.times}x)` : ""),
        entry.detail
      ]
        .filter(Boolean)
        .join(" · ");
    })
    .join("\n");
}

export function installProblemLog(win = globalThis.window) {
  if (!win?.addEventListener) return;
  win.addEventListener("error", (event) => {
    if (event?.message) logProblem("Erro no app", event.message);
  });
  win.addEventListener("unhandledrejection", (event) => {
    if (event?.reason?.name === "AbortError") return;
    logProblem("Erro no app", event?.reason);
  });
  win.document?.addEventListener(
    "error",
    (event) => {
      const media = event.target;
      if (media?.id !== "videoPlayer" || !media.error) return;
      logProblem(
        "O vídeo deu erro",
        `código ${media.error.code} ${media.error.message || ""}${getPlayingSource() ? ` · fonte: ${getPlayingSource()}` : ""}`
      );
    },
    true
  );
}
