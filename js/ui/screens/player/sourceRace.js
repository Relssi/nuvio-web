// The automatic source start races up to three equal sources (B264): each
// resolves its link and reads its playlist at the same time, the first that is
// ready plays, and the others are cancelled on the spot. Only light requests
// run here (the link and the playlists), never the video itself, so the loser
// costs a few small requests and no bandwidth. A source picked by hand never
// races, and a race that finds nothing leaves the normal start untouched.
import { isLiteMode } from "../../../core/diagnostics/liteMode.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { fetchWithBrowserCorsFallback } from "../../../core/network/browserProxy.js";
import { isFakeVideo } from "../../../core/streams/fakeVideo.js";
import { logProblem } from "../../../core/diagnostics/problemLog.js";
import { orderStreamsForAutoPlay } from "../../../core/streams/streamCategories.js";
import { dubRank } from "../../../core/streams/streamOrdering.js";
import { qualityOf } from "../../../core/streams/smartPlay.js";
import { isReadyOnDebrid } from "./playableSources.js";
import { loadSeriesChoice } from "../../../core/streams/seriesPreference.js";

const KEY = "nuvioSourceRace";
const MAX_RUNNERS = 3;
const TIMEOUT_MS = 12000;
const LATER_ROUND_MS = 10000;
const PROBE_MS = 8000;
const MAX_ROUNDS = 3;

export function isSourceRaceOn() {
  if (isLiteMode()) return false;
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

// A direct file is opened in a hidden video until its length is known (the same
// test as the gear menu's): a file this browser cannot open fails here in a
// second, not after the movie has "started". Resolved is not the same as playable.
export function probeDirect(url, signal, itemType = "movie", doc = globalThis.document) {
  return new Promise((resolve, reject) => {
    const video = doc.createElement("video");
    let timer = null;
    const finish = (error) => {
      clearTimeout(timer);
      signal?.removeEventListener?.("abort", onAbort);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute("src");
      video.load();
      if (error) reject(error);
      else resolve();
    };
    const onAbort = () => finish(new Error("cancelada"));
    signal?.addEventListener?.("abort", onAbort);
    timer = setTimeout(() => finish(new Error(`sem resposta em ${PROBE_MS / 1000}s`)), PROBE_MS);
    video.muted = true;
    video.preload = "metadata";
    video.playsInline = true;
    video.onloadedmetadata = () => {
      if (isFakeVideo({ duration: video.duration, itemType, url }))
        finish(new Error("vídeo curto demais"));
      else if (video.videoWidth === 0 && video.videoHeight === 0)
        finish(new Error("sem imagem que o navegador toque"));
      else finish(null);
    };
    video.onerror = () => finish(new Error(`erro de vídeo ${video.error?.code ?? ""}`.trim()));
    video.src = url;
    video.load();
  });
}

// B307: the file did not open here (a 4K file on iPhone): TorBox's own HLS of
// the same file instead, when it made one. The stream plays that from now on.
function torboxHlsOf(stream) {
  const meta = stream?.torboxStreamMeta || stream?.raw?.torboxStreamMeta || null;
  return typeof meta?.hlsUrl === "string" && /^https?:/i.test(meta.hlsUrl) ? meta.hlsUrl : "";
}

function useTorboxHls(stream, hlsUrl) {
  const hints = {
    mimeType: "application/vnd.apple.mpegurl",
    sourceType: "application/vnd.apple.mpegurl"
  };
  Object.assign(stream, {
    url: hlsUrl,
    ...hints,
    raw: { ...(stream.raw || {}), ...hints, url: hlsUrl }
  });
}

async function ready(stream, context, signal, itemType) {
  let url = await resolveLink(stream, context);
  if (
    !/\.m3u8(\?|$)/i.test(url) &&
    !/m3u8|hls/i.test(String(stream.mimeType || stream.sourceType || ""))
  ) {
    try {
      await probeDirect(url, signal, itemType);
      return;
    } catch (error) {
      const hls = torboxHlsOf(stream);
      if (!hls || signal?.aborted) throw error;
      useTorboxHls(stream, hls);
      url = hls;
    }
  }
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
  {
    now = () => Date.now(),
    timeoutMs = TIMEOUT_MS,
    isCurrent = () => true,
    itemType = "movie"
  } = {}
) {
  const controllers = runners.map(() => new AbortController());
  const started = now();
  const report = runners.map((stream) => ({ addon: addonOf(stream), state: "carregando" }));
  let winnerIndex = -1;
  const settled = runners.map((stream, index) =>
    ready(stream, context, controllers[index].signal, itemType).then(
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

// The next sources the automatic choice would have taken, other add-ons first.
export function pickLaterRunners(streams = [], tried = new Set()) {
  const runners = [];
  const seen = new Set([...tried].map((stream) => addonOf(stream)));
  for (const stream of orderStreamsForAutoPlay(streams)) {
    if (runners.length >= MAX_RUNNERS) break;
    if (!stream || tried.has(stream) || stream.partyShared || !isReadyOnDebrid(stream)) continue;
    const addon = addonOf(stream);
    if (!addon || seen.has(addon)) continue;
    seen.add(addon);
    runners.push(stream);
  }
  return runners;
}

export function keepsRememberedAddon(screen, primary, load = loadSeriesChoice) {
  if (screen?.params?.season == null) return false;
  const addon = String(load(screen.params.itemId)?.addon || "").trim();
  return Boolean(addon) && String(primary?.addonName || "").trim() === addon;
}

// Called by the player before an automatic source starts. Returns the source
// that should play: the winner, or the same one when nothing better came. When
// a whole round fails to open, the next sources the choice would take race in
// a new round, so a file this browser cannot play is never started (B264).
export async function startWithRace(screen, primary, { context, isCurrent }) {
  if (!isSourceRaceOn() || typeof document === "undefined") return primary;
  // B316: a series source from the add-on it was watched on is not raced, so
  // another add-on (English, or an advert) cannot win in its place.
  if (keepsRememberedAddon(screen, primary)) return primary;
  const streams = screen.streamCandidates || [];
  let runners = pickRunners(primary, streams, {
    skip: (stream) => screen.isSourceKnownFailed?.(stream) === true
  });
  if (runners.length < 2) return primary;
  const itemType = screen.params?.itemType || "movie";
  const tried = new Set();
  const lines = [];
  let winner = null;
  let timedOut = false;
  for (let round = 1; round <= MAX_ROUNDS && runners.length; round += 1) {
    const result = await raceSources(runners, context, {
      isCurrent,
      itemType,
      timeoutMs: round === 1 ? TIMEOUT_MS : LATER_ROUND_MS
    });
    lines.push(`rodada ${round}: ${describeRace(result)}`);
    runners.forEach((stream) => tried.add(stream));
    if (result.winner) {
      winner = result.winner;
      break;
    }
    if (result.timedOut || !isCurrent()) {
      timedOut = result.timedOut;
      break;
    }
    runners = pickLaterRunners(streams, tried);
  }
  try {
    logProblem(
      "Corrida de fontes",
      `${winner ? `venceu ${addonOf(winner)}` : timedOut ? "tempo esgotado" : "ninguém ficou pronto"} · ${lines.join(" || ")}`
    );
  } catch (_) {
    // The log is only a diagnostic.
  }
  return winner || primary;
}
