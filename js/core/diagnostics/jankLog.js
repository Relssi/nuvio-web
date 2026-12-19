// Writes each slow tap and each long freeze of the page to the problem log (B266),
// with what was tapped and where, so "I had to press twice" and "it froze while I
// moved on Home" show up as numbers instead of a feeling. Only reads the browser's
// own timings; it never changes what the page does, and it writes after a pause
// so the log itself cannot add a freeze.
import { logProblem } from "./problemLog.js";

const SLOW_TAP_MS = 200;
const FREEZE_MS = 300;
const QUIET_MS = 1500;

export function describeTarget(node) {
  if (!node || !node.tagName) return "?";
  const attrs = node.attributes ? Array.from(node.attributes) : [];
  const data = attrs.find((a) => /^data-(?!native-click)/.test(a.name));
  const className = String(node.className?.baseVal ?? node.className ?? "")
    .split(/\s+/)
    .find(Boolean);
  const text = String(node.textContent || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 24);
  return [
    node.tagName.toLowerCase() + (node.id ? `#${node.id}` : ""),
    className ? `.${className}` : "",
    data ? `[${data.name}]` : "",
    text ? `"${text}"` : ""
  ].join("");
}

// What the app was doing when the page froze: the clue to what freezes it. The
// providers come from the app (route, Home work, player state) so this file stays
// free of screen imports.
let providers = { route: () => "", home: () => null, player: () => "" };

export function describeHomeWork(snapshot) {
  if (!snapshot) return "";
  const on = [
    snapshot.initialLoad && "carga inicial",
    snapshot.render && "montando linhas",
    snapshot.hydration && "carregando capas",
    snapshot.eviction && "liberando capas"
  ].filter(Boolean);
  const queue =
    snapshot.artworkQueued || snapshot.artworkActive
      ? `capas fila ${snapshot.artworkQueued || 0}/ativas ${snapshot.artworkActive || 0}`
      : "";
  const text = [...on, queue].filter(Boolean).join(", ");
  return text ? ` · Home: ${text}` : " · Home: nada em andamento";
}

export function describePlayerWork(screen) {
  if (!screen) return "";
  const dub = screen.dubAudio?.active
    ? "dublagem tocando"
    : screen.dubAudioLoading
      ? "dublagem carregando"
      : "sem dublagem";
  const video = globalThis.document?.querySelector?.("video");
  const at = Number.isFinite(video?.currentTime)
    ? ` · ${Math.round(video.currentTime)}s de filme`
    : "";
  return ` · Player: ${dub}${at}`;
}

export function describeScreen(route = providers.route()) {
  return String(route || "") || "?";
}

function describeWork() {
  try {
    const route = describeScreen();
    if (route === "player") return describePlayerWork(providers.player());
    if (route === "home") return describeHomeWork(providers.home());
  } catch (_) {
    // A clue that cannot be read is simply left out.
  }
  return "";
}

// Long Animation Frames name the script that held the page (Chrome 123+).
export function describeFrame(entry) {
  const scripts = Array.isArray(entry?.scripts) ? entry.scripts : [];
  const top = scripts.slice().sort((a, b) => (b.duration || 0) - (a.duration || 0))[0];
  const ms = (n) => `${Math.round(n || 0)}ms`;
  const file = (url) =>
    String(url || "")
      .split("/")
      .pop()
      .split("?")[0] || "?";
  const who = top
    ? `${file(top.sourceURL)}:${top.sourceFunctionName || top.invoker || top.invokerType || "?"} ${ms(top.duration)}`
    : "sem script";
  const layout = scripts.reduce((sum, item) => sum + (item.forcedStyleAndLayoutDuration || 0), 0);
  const render = entry?.renderStart
    ? Math.max(0, entry.startTime + entry.duration - entry.renderStart)
    : 0;
  return `${ms(entry?.duration)} parado · ${who} · scripts ${scripts.length} · layout forçado ${ms(layout)} · pintura ${ms(render)}`;
}

export function describeTap(entry) {
  const ms = (n) => `${Math.round(n)}ms`;
  const wait = Math.max(0, (entry.processingStart || 0) - (entry.startTime || 0));
  const work = Math.max(0, (entry.processingEnd || 0) - (entry.processingStart || 0));
  const paint = Math.max(
    0,
    (entry.startTime || 0) + (entry.duration || 0) - (entry.processingEnd || 0)
  );
  return `${entry.name} em ${describeTarget(entry.target)} · ${ms(entry.duration)} (esperou ${ms(wait)}, rodou ${ms(work)}, pintou ${ms(paint)}) · tela ${describeScreen()}${describeWork()}`;
}

export function installJankLog({
  observer = globalThis.PerformanceObserver,
  log = logProblem,
  setTimer = globalThis.setTimeout,
  now = () => Date.now(),
  route,
  home,
  player
} = {}) {
  if (typeof observer !== "function") return false;
  providers = {
    route: route || providers.route,
    home: home || providers.home,
    player: player || providers.player
  };
  let last = 0;
  const later = (what, detail) => {
    const at = now();
    if (at - last < QUIET_MS) return;
    last = at;
    setTimer(() => log(what, detail), 400);
  };
  const watch = (type, options, onEntry) => {
    try {
      new observer((list) => list.getEntries().forEach(onEntry)).observe({
        type,
        buffered: false,
        ...options
      });
      return true;
    } catch (_) {
      return false;
    }
  };
  const tap = watch("event", { durationThreshold: SLOW_TAP_MS }, (entry) => {
    if (!/^(click|pointerup|keydown|mousedown)$/.test(entry.name)) return;
    if (entry.duration >= SLOW_TAP_MS) later("Toque lento", describeTap(entry));
  });
  const supported = globalThis.PerformanceObserver?.supportedEntryTypes || [];
  const frame =
    supported.includes?.("long-animation-frame") &&
    watch("long-animation-frame", {}, (entry) => {
      if (entry.duration >= FREEZE_MS)
        later("Travada", `${describeFrame(entry)} · tela ${describeScreen()}${describeWork()}`);
    });
  const freeze =
    !frame &&
    watch("longtask", {}, (entry) => {
      if (entry.duration >= FREEZE_MS)
        later(
          "Travada",
          `${Math.round(entry.duration)}ms parado · tela ${describeScreen()}${describeWork()}`
        );
    });
  return tap || Boolean(frame) || freeze;
}
