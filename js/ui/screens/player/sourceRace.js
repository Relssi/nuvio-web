// The automatic source start races up to three equal sources (B264): each
// resolves its link and reads its playlist at the same time, the first that is
// ready plays, and the others are cancelled on the spot. Only light requests
// run here (the link and the playlists), never the video itself, so the loser
// costs a few small requests and no bandwidth. A source picked by hand never
// races, and a race that finds nothing leaves the normal start untouched.
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { fetchWithBrowserCorsFallback } from "../../../core/network/browserProxy.js";
import { logProblem } from "../../../core/diagnostics/problemLog.js";
import { orderStreamsForAutoPlay } from "../../../core/streams/streamCategories.js";
import { dubRank } from "../../../core/streams/streamOrdering.js";
import { qualityOf } from "../../../core/streams/smartPlay.js";
import { isReadyOnDebrid } from "./playableSources.js";

const KEY = "nuvioSourceRace";
const MAX_RUNNERS = 3;
const TIMEOUT_MS = 12000;

export function isSourceRaceOn() {
  try {
    return globalThis.localStorage?.getItem(KEY) !== "0";
  } catch (_) {
    return true;
  }
}

export function setSourceRaceOn(on) {
  try {
    if (on) globalThis.localStorage?.removeItem(KEY);
    else globalThis.localStorage?.setItem(KEY, "0");
  } catch (_) {
    // Private mode: it only lasts until the page closes.
  }
}

const addonOf = (stream) => String(stream?.addonName || stream?.addonId || "").trim();

// Equal in what the person asked for: the same picture size and the same kind
// of sound, from another add-on. A worse source never takes the place.
export function pickRunners(primary, streams = [], { skip = () => false } = {}) {
  if (!primary) return [];
  const runners = [primary];
  const seen = new Set([addonOf(primary)]);
  const wantedQuality = qualityOf(primary);
  const wantedDub = dubRank(primary);
  for (const stream of orderStreamsForAutoPlay(streams)) {
    if (runners.length >= MAX_RUNNERS) break;
    if (!stream || stream === primary || stream.id === primary.id || stream.partyShared) continue;
    const addon = addonOf(stream);
    if (!addon || seen.has(addon)) continue;
    if (qualityOf(stream) !== wantedQuality || dubRank(stream) !== wantedDub) continue;
    if (!isReadyOnDebrid(stream) || skip(stream)) continue;
    seen.add(addon);
    runners.push(stream);
  }
  return runners;
}

export function playlistVerdict(master, supported = defaultSupported) {
  const text = String(master || "");
  if (!text.includes("#EXTM3U")) return { ok: false, reason: "não é uma lista de vídeo" };
  const variants = text.split(/\r?\n/).filter((line) => line.startsWith("#EXT-X-STREAM-INF"));
  for (const variant of variants) {
    const codecs = /CODECS="([^"]+)"/.exec(variant)?.[1];
    if (codecs && !supported(codecs)) return { ok: false, reason: `codec sem suporte (${codecs})` };
  }
  return { ok: true, reason: "" };
}

function defaultSupported(codecs) {
  const media = globalThis.MediaSource;
  if (!media?.isTypeSupported) return true;
  return media.isTypeSupported(`video/mp4; codecs="${codecs}"`);
}

function firstVariantUrl(master, base) {
  const lines = String(master).split(/\r?\n/);
  const at = lines.findIndex((line) => line.startsWith("#EXT-X-STREAM-INF"));
  if (at < 0) return "";
  const uri = lines.slice(at + 1).find((line) => line.trim() && !line.startsWith("#"));
  if (!uri) return "";
  try {
    return new URL(uri.trim(), base).href;
  } catch (_) {
    return "";
  }
}

async function readPlaylist(url, signal) {
  const response = await fetchWithBrowserCorsFallback(url, { signal });
  if (!response?.ok) throw new Error(`lista HTTP ${response?.status}`);
  return response.text();
}

async function resolveLink(stream, context) {
  if (/^https?:/i.test(String(stream.url || ""))) return stream.url;
  if (!DirectDebridResolver.canResolveStream(stream, context)) throw new Error("sem link");
  const result = await DirectDebridResolver.resolve(stream, context);
  if (result?.status !== "success" || !result.stream?.url)
    throw new Error(result?.status || "falhou");
  // The same fields the normal start sets, so the player takes this link as it is.
  Object.assign(stream, {
    url: result.stream.url,
    externalUrl: null,
    debridResolved: true,
    mimeType: result.stream.mimeType || stream.mimeType,
    sourceType: result.stream.sourceType || stream.sourceType,
    behaviorHints: result.stream.behaviorHints || stream.behaviorHints,
    raw: { ...(stream.raw || {}), ...(result.stream.raw || {}) }
  });
  return stream.url;
}

async function ready(stream, context, signal) {
  const url = await resolveLink(stream, context);
  if (
    !/\.m3u8(\?|$)/i.test(url) &&
    !/m3u8|hls/i.test(String(stream.mimeType || stream.sourceType || ""))
  )
    return;
  const master = await readPlaylist(url, signal);
  const verdict = playlistVerdict(master);
  if (!verdict.ok) throw new Error(verdict.reason);
  const level = firstVariantUrl(master, url);
  if (level) await readPlaylist(level, signal);
}

// Resolves to { winner, report } or null when no source got ready.
export async function raceSources(
  runners,
  context,
  { now = () => Date.now(), timeoutMs = TIMEOUT_MS, isCurrent = () => true } = {}
) {
  const controllers = runners.map(() => new AbortController());
  const started = now();
  const report = runners.map((stream) => ({ addon: addonOf(stream), state: "carregando" }));
  let winnerIndex = -1;
  const settled = runners.map((stream, index) =>
    ready(stream, context, controllers[index].signal).then(
      () => {
        report[index] = { ...report[index], state: "pronta", ms: now() - started };
        return index;
      },
      (error) => {
        report[index] = {
          ...report[index],
          state: controllers[index].signal.aborted
            ? "cancelada"
            : `falhou (${String(error?.message || error).slice(0, 80)})`,
          ms: now() - started
        };
        return -1;
      }
    )
  );
  let timer = null;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(-2), timeoutMs);
  });
  const first = new Promise((resolve) => {
    let left = settled.length;
    settled.forEach((promise) =>
      promise.then((index) => {
        left -= 1;
        if (index >= 0) resolve(index);
        else if (left === 0) resolve(-1);
      })
    );
  });
  winnerIndex = await Promise.race([first, timeout]);
  clearTimeout(timer);
  controllers.forEach((controller, index) => {
    if (index !== winnerIndex) controller.abort();
  });
  if (winnerIndex < 0 || !isCurrent())
    return { winner: null, report, timedOut: winnerIndex === -2 };
  return { winner: runners[winnerIndex], report };
}

export function describeRace(result) {
  return (result?.report || [])
    .map(
      (entry) =>
        `${entry.addon}: ${entry.state}${entry.ms != null ? ` ${(entry.ms / 1000).toFixed(1)}s` : ""}`
    )
    .join(" | ");
}

// Called by the player before an automatic source starts. Returns the source
// that should play: the winner, or the same one when nothing better came.
export async function startWithRace(screen, primary, { context, isCurrent }) {
  if (!isSourceRaceOn()) return primary;
  const runners = pickRunners(primary, screen.streamCandidates || [], {
    skip: (stream) => screen.isSourceKnownFailed?.(stream) === true
  });
  if (runners.length < 2) return primary;
  const result = await raceSources(runners, context, { isCurrent });
  const winner = result.winner || primary;
  try {
    logProblem(
      "Corrida de fontes",
      `${result.winner ? `venceu ${addonOf(winner)}` : result.timedOut ? "tempo esgotado" : "ninguém ficou pronto"} · ${describeRace(result)}`
    );
  } catch (_) {
    // The log is only a diagnostic.
  }
  return winner;
}
