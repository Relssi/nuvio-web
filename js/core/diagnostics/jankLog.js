// Writes each slow tap and each long freeze of the page to the problem log (B266),
// with what was tapped and where, so "I had to press twice" and "it froze while I
// moved on Home" show up as numbers instead of a feeling. Only reads the browser's
// own timings; it never changes what the page does, and it writes after a pause
// so the log itself cannot add a freeze.
import { readHomeActivitySnapshot } from "./framePaceDiagnostics.js";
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

// What Home was doing when the page froze: the clue to what freezes it.
export function describeHomeWork(snapshot = readHomeActivitySnapshot()) {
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

export function describeScreen(loc = globalThis.location) {
  const hash = String(loc?.hash || "").replace(/^#\/?/, "");
  return hash.split(/[?&]/)[0] || "home";
}

export function describeTap(entry) {
  const ms = (n) => `${Math.round(n)}ms`;
  const wait = Math.max(0, (entry.processingStart || 0) - (entry.startTime || 0));
  const work = Math.max(0, (entry.processingEnd || 0) - (entry.processingStart || 0));
  const paint = Math.max(
    0,
    (entry.startTime || 0) + (entry.duration || 0) - (entry.processingEnd || 0)
  );
  return `${entry.name} em ${describeTarget(entry.target)} · ${ms(entry.duration)} (esperou ${ms(wait)}, rodou ${ms(work)}, pintou ${ms(paint)}) · tela ${describeScreen()}${describeHomeWork()}`;
}

export function installJankLog({
  observer = globalThis.PerformanceObserver,
  log = logProblem,
  setTimer = globalThis.setTimeout,
  now = () => Date.now()
} = {}) {
  if (typeof observer !== "function") return false;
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
  const freeze = watch("longtask", {}, (entry) => {
    if (entry.duration >= FREEZE_MS)
      later(
        "Travada",
        `${Math.round(entry.duration)}ms parado · tela ${describeScreen()}${describeHomeWork()}`
      );
  });
  return tap || freeze;
}
