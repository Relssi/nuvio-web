// How long a movie takes from Play to the first picture (B261). One line goes
// to the problem log when the first frame shows, so a slow start can be read
// stage by stage instead of guessed. Only the first start of a mount counts.
import { logProblem } from "../../../core/diagnostics/problemLog.js";

export function beginStartupTiming(screen, params = {}) {
  const clicked = Number(params?.playClickedAt);
  const now = Date.now();
  screen.startupTiming = {
    t0: Number.isFinite(clicked) && clicked > 0 && clicked <= now ? clicked : now,
    mount: now,
    stages: {},
    logged: false
  };
}

export function markStartupStage(screen, stage) {
  const timing = screen?.startupTiming;
  if (!timing || timing.logged || timing.stages[stage] != null) return;
  timing.stages[stage] = Date.now();
}

const seconds = (ms) => `${(Math.max(0, ms) / 1000).toFixed(1)}s`;

export function describeStartupTiming(timing, extras = []) {
  const { t0, mount, stages } = timing;
  const parts = [`total ${seconds(stages.frame - t0)}`, `abrir o player ${seconds(mount - t0)}`];
  if (stages.url != null) parts.push(`link pronto +${seconds(stages.url - mount)}`);
  if (stages.metadata != null)
    parts.push(`duração lida +${seconds(stages.metadata - (stages.url ?? mount))}`);
  parts.push(`1º quadro +${seconds(stages.frame - (stages.metadata ?? stages.url ?? mount))}`);
  return [...parts, ...extras.filter(Boolean)].join(" · ");
}

// "lista 0.4s (espera 0.2s)": the server's share of the wait, from hls.js.
export function describeHlsStartup(stats) {
  if (!stats) return "";
  const piece = (label, entry) =>
    entry
      ? `${label} ${seconds(entry.total)}${entry.wait == null ? "" : ` (espera ${seconds(entry.wait)})`}`
      : "";
  const size = stats.fragBytes > 0 ? ` ${(stats.fragBytes / 1048576).toFixed(1)}MB` : "";
  return [
    piece("lista", stats.manifest),
    piece("faixa", stats.level),
    piece("1º pedaço", stats.frag) + (stats.frag ? size : "")
  ]
    .filter(Boolean)
    .join(" · ");
}

export function finishStartupTiming(screen, extras = []) {
  const timing = screen?.startupTiming;
  if (!timing || timing.logged) return;
  markStartupStage(screen, "frame");
  timing.logged = true;
  try {
    logProblem("Tempo de início do vídeo", describeStartupTiming(timing, extras));
  } catch (_) {
    // The log is only a diagnostic.
  }
}
