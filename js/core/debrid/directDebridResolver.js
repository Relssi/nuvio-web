import { audioSettings } from "../streams/audioDefault.js";
import { DebridSettingsStore } from "../../data/local/debridSettingsStore.js";
import { DebridApi } from "../../data/remote/api/debridApi.js";
import { DEBRID_CAPABILITIES, DEBRID_PROVIDER_IDS, DebridProviders } from "./debridProviders.js";
import {
  getDebridFileDisplayName,
  getDebridFileSize,
  selectDebridFile
} from "./debridFileSelection.js";
import { resolveAlternativeHashMatches, torboxCachedEntries } from "./torboxCacheAliases.js";
import { Environment } from "../../platform/environment.js";
import { PlayerSettingsStore } from "../../data/local/playerSettingsStore.js";
import {
  decideTorboxAudio,
  pickTorboxAudioIndex,
  preferredAudioTargets
} from "./torboxAudioChoice.js";
import { dubProbeKey, getDubProbe, setDubProbe } from "./torboxDubProbeStore.js";
import { isStreamPtBrAvailable } from "../streams/streamOrdering.js";
import { isAppleMobileAgent } from "../player/torboxStreamAccess.js";
import { isTvBrowser } from "../diagnostics/liteMode.js";

const HLS_MIME_TYPE = "application/vnd.apple.mpegurl";
// Set once TorBox says this account cannot use web streaming (not Pro), so
// later titles skip the extra request until the page is reloaded.
let torboxWebStreamUnavailable = false;
const torboxStreamMetaCache = new Map();
let pendingPreferSecondaryForDual = false;

// Dolby / DTS sound the browser would drop. Edge and Safari play Dolby; a TV's
// browser is left alone with it, even when it says it cannot (B366).
export function hasUnplayableAudio(audio, canPlayType = browserCanPlayType, isTv = isTvBrowser()) {
  const text = [audio?.codec, audio?.codec_name, audio?.format, audio?.title]
    .map((value) => String(value || "").toLowerCase())
    .join(" ");
  if (/\b(dts|truehd)/.test(text)) return true;
  if (isTv) return false;
  if (/\b(e-?ac-?3|ec-3|dd\+|ddp)/.test(text)) return !canPlayType('audio/mp4; codecs="ec-3"');
  if (/\b(ac-?3|dolby)/.test(text)) return !canPlayType('audio/mp4; codecs="ac-3"');
  return false;
}

function browserCanPlayType(type) {
  return Boolean(globalThis.document?.createElement?.("video")?.canPlayType?.(type));
}

// Browser only (TV apps decode Dolby/DTS themselves): ask TorBox for its
// converted HLS stream, which plays everywhere, iPhone included (B25).
// Returns null when it is not available, so the caller uses the direct link.
// What the converted stream offers besides sound (B95).
function extrasOf(data = {}) {
  return {
    videoWidth: Number(data.metadata?.video?.width || 0),
    intro: data.intro_information || null
  };
}

export async function requestTorboxWebStream(
  apiKey,
  torrentId,
  fileId,
  {
    enabled = Environment.isBrowser(),
    audioTargets = null,
    preferSecondaryForDual = false,
    fileName = ""
  } = {}
) {
  const useDualFallback = Boolean(preferSecondaryForDual || pendingPreferSecondaryForDual);
  pendingPreferSecondaryForDual = false;
  if (!enabled || torboxWebStreamUnavailable || torrentId == null || fileId == null) {
    return null;
  }
  const askStream = () => DebridApi.torboxCreateStream(apiKey, { id: torrentId, fileId });
  let response = await askStream().catch(() => null);
  // One more try: a passing failure would silently play the original file,
  // which is mute in Chrome when its sound is Dolby/DTS (B59).
  if (!response?.ok && response?.status !== 403) {
    response = await askStream();
  }
  const data = response?.data?.data || null;
  if (!response?.ok || !data) {
    const error = String(response?.data?.error || "");
    if (response?.status === 403 || error === "PLAN_RESTRICTED_FEATURE") {
      torboxWebStreamUnavailable = true;
    }
    return null;
  }
  const audios = Array.isArray(data?.metadata?.audios) ? data.metadata.audios : [];
  // The first answer lists the audio tracks. Browsers only play the first one,
  // so when the preferred language is another track, ask for that one (B26).
  // Fully automatic (B35): the best guess plays; the player's audio menu can
  // still switch tracks.
  const targets =
    audioTargets ||
    preferredAudioTargets(
      audioSettings(PlayerSettingsStore.get(), Environment.isBrowser()),
      browserLocale()
    );
  const decision = decideTorboxAudio(audios, targets, { preferSecondaryForDual: useDualFallback });
  const audioIndex = decision.index;
  let selectedAudioIndex = 0;
  let resolvedHlsUrl = typeof data.hls_url === "string" ? data.hls_url.trim() : "";
  if (audioIndex > 0) {
    const chosen = await DebridApi.torboxCreateStream(apiKey, {
      id: torrentId,
      fileId,
      audioIndex
    });
    const chosenUrl =
      typeof chosen?.data?.data?.hls_url === "string" ? chosen.data.data.hls_url.trim() : "";
    if (chosen?.ok && chosenUrl) {
      selectedAudioIndex = audioIndex;
      resolvedHlsUrl = chosenUrl;
      torboxStreamMetaCache.set(`${torrentId}:${fileId}`, {
        torrentId,
        fileId,
        audios,
        selectedAudioIndex,
        ...extrasOf(data)
      });
      return chosenUrl;
    }
  }
  // TorBox says the original file already plays in browsers: keep it direct,
  // unless its sound is one this browser cannot play (B59).
  // iPhone and iPad never open an MKV file themselves (B307).
  const appleCannotOpen =
    isAppleMobileAgent() && /\.(mkv|avi|wmv)$/i.test(String(fileName || "").trim());
  const direct =
    !resolvedHlsUrl ||
    (!appleCannotOpen &&
      /\b(e-?ac-?3|ec-3|dd\+|ddp|ac-?3|dolby)/i.test(
        [audios[0]?.codec, audios[0]?.codec_name, audios[0]?.format, audios[0]?.title].join(" ")
      ) &&
      !hasUnplayableAudio(audios[0])) ||
    (data.needs_transcoding === false && !hasUnplayableAudio(audios[0]) && !appleCannotOpen);
  torboxStreamMetaCache.set(`${torrentId}:${fileId}`, {
    torrentId,
    fileId,
    audios,
    selectedAudioIndex,
    // B307: TorBox's own HLS of the file, for when the browser does not open the
    // file itself (a 4K file on iPhone did not answer in 8 s, then "erro").
    ...(direct && resolvedHlsUrl ? { hlsUrl: resolvedHlsUrl } : {}),
    ...extrasOf(data)
  });
  if (direct) return null;
  return resolvedHlsUrl;
}

function browserLocale() {
  return String(globalThis.navigator?.language || "");
}

// What TorBox said about a file's stream (its tracks, and its HLS when the file
// itself plays), for the player and the tests.
export function torboxStreamMetaFor(torrentId, fileId) {
  return torboxStreamMetaCache.get(`${torrentId}:${fileId}`) || null;
}

export function resetTorboxWebStreamAvailability() {
  torboxWebStreamUnavailable = false;
}

function isHlsStreamUrl(url = "", mimeType = "") {
  if (
    String(mimeType || "")
      .trim()
      .toLowerCase() === HLS_MIME_TYPE
  ) {
    return true;
  }
  return /\.m3u8(\?|$)/i.test(String(url || "").trim());
}

function hlsFilename(filename) {
  const name = String(filename || "").trim();
  return name ? `${name.replace(/\.[a-z0-9]{2,4}$/i, "")}.m3u8` : null;
}

const RESOLVE_CACHE_TTL_MS = 15 * 60 * 1000;
const RESOLVE_CACHE_MAX_ENTRIES = 100;
const resolvedCache = new Map();
const inFlightResolves = new Map();

function isMagnetLink(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .startsWith("magnet:");
}

function getStreamUrl(stream = {}) {
  return [stream.url, stream.externalUrl].find((value) => value && !isMagnetLink(value)) || null;
}

function torrentMagnetUri(stream = {}) {
  return [stream.url, stream.externalUrl].find((value) => isMagnetLink(value)) || null;
}

function isDirectDebrid(stream = {}) {
  const resolve = stream.clientResolve || stream.raw?.clientResolve;
  return Boolean(
    resolve &&
    String(resolve.type || "").toLowerCase() === "debrid" &&
    DebridProviders.isSupported(resolve.service) &&
    resolve.isCached === true
  );
}

function needsLocalDebridResolve(stream = {}) {
  return (
    !isDirectDebrid(stream) &&
    !getStreamUrl(stream) &&
    Boolean(stream.infoHash || torrentMagnetUri(stream))
  );
}

function stableFingerprint(value) {
  const text = String(value || "");
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash << 5) - hash + text.charCodeAt(index);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

function trackerUrl(source) {
  const value = String(source || "").trim();
  if (!value || value.toLowerCase().startsWith("dht:")) {
    return null;
  }
  return value.replace(/^tracker:/i, "").trim() || null;
}

function buildMagnetUri(resolve = {}) {
  const existing = String(resolve.magnetUri || "").trim();
  if (existing) {
    return existing;
  }
  const hash = String(resolve.infoHash || "").trim();
  if (!hash) {
    return null;
  }
  const displayName = String(resolve.filename || resolve.torrentName || "").trim();
  const trackers = (Array.isArray(resolve.sources) ? resolve.sources : [])
    .map(trackerUrl)
    .filter(Boolean)
    .filter((value, index, list) => list.indexOf(value) === index);
  return `magnet:?xt=urn:btih:${encodeURIComponent(hash)}${displayName ? `&dn=${encodeURIComponent(displayName)}` : ""}${trackers.map((source) => `&tr=${encodeURIComponent(source)}`).join("")}`;
}

function buildLocalResolve(stream = {}, season, episode, providerId) {
  const magnet =
    torrentMagnetUri(stream) ||
    buildMagnetUri({
      infoHash: stream.infoHash,
      sources: stream.sources
    });
  if (!magnet) {
    return null;
  }
  return {
    type: "torrent",
    infoHash: stream.infoHash || null,
    fileIdx: stream.fileIdx ?? null,
    magnetUri: magnet,
    sources: Array.isArray(stream.sources) ? stream.sources : [],
    torrentName: stream.title || stream.name || null,
    filename: stream.behaviorHints?.filename || null,
    title: stream.title || stream.name || null,
    season,
    episode,
    service: providerId,
    isCached: stream.debridCacheStatus?.state === "CACHED"
  };
}

function getResolve(
  stream = {},
  season = null,
  episode = null,
  settings = DebridSettingsStore.get()
) {
  const directResolve = stream.clientResolve || stream.raw?.clientResolve || null;
  if (directResolve) {
    return directResolve;
  }
  if (!needsLocalDebridResolve(stream)) {
    return null;
  }
  const credential = DebridProviders.preferredResolverService(settings);
  if (
    !credential ||
    !DebridProviders.supports(credential.provider.id, DEBRID_CAPABILITIES.LOCAL_TORRENT_RESOLVE)
  ) {
    return null;
  }
  return buildLocalResolve(stream, season, episode, credential.provider.id);
}

function cacheKeyFor(
  stream = {},
  season = null,
  episode = null,
  settings = DebridSettingsStore.get()
) {
  const resolve = getResolve(stream, season, episode, settings);
  if (!resolve) {
    return null;
  }
  const provider = DebridProviders.byId(resolve.service);
  const apiKey = DebridProviders.apiKeyFor(settings, provider?.id);
  if (!provider || !apiKey) {
    return null;
  }
  const identity = resolve.infoHash || resolve.magnetUri || resolve.torrentName || resolve.filename;
  if (!identity) {
    return null;
  }
  return [
    provider.id,
    stableFingerprint(apiKey),
    String(identity).trim().toLowerCase(),
    String(resolve.fileIdx ?? ""),
    String(resolve.filename || stream.behaviorHints?.filename || "")
      .trim()
      .toLowerCase(),
    String(season ?? resolve.season ?? ""),
    String(episode ?? resolve.episode ?? "")
  ].join("|");
}

function cachedResult(cacheKey) {
  const entry = resolvedCache.get(cacheKey);
  if (!entry) {
    return null;
  }
  if (Date.now() - entry.cachedAtMs > RESOLVE_CACHE_TTL_MS) {
    resolvedCache.delete(cacheKey);
    return null;
  }
  return entry.result;
}

function rememberResolved(cacheKey, result) {
  resolvedCache.set(cacheKey, { result, cachedAtMs: Date.now() });
  while (resolvedCache.size > RESOLVE_CACHE_MAX_ENTRIES) {
    const oldestKey = resolvedCache.keys().next().value;
    if (oldestKey == null) {
      break;
    }
    resolvedCache.delete(oldestKey);
  }
}

function failure(status, detail = "") {
  return { status, detail };
}

function success(url, filename = null, videoSize = null, mimeType = null) {
  return { status: "success", url, filename, videoSize, ...(mimeType ? { mimeType } : {}) };
}

function isServiceDegradedResponse(response = {}) {
  const status = Number(response?.status || 0);
  return status === 502 || status === 503 || status === 504;
}

function serviceDegradedFailure(response = {}, providerName = "Debrid") {
  if (!isServiceDegradedResponse(response)) {
    return null;
  }
  const status = Number(response?.status || 0);
  return failure("service_degraded", `${providerName} service returned HTTP ${status}.`);
}

// No answer, too many requests or a server error: try again later (B64).
function isPassingFailure(response = {}) {
  const status = Number(response?.status || 0);
  return status === 0 || status === 429 || status >= 500;
}

async function resolveTorbox(
  resolve,
  apiKey,
  season,
  episode,
  { preferDirectDownload = false, preferSecondaryForDual = false } = {}
) {
  const magnet = buildMagnetUri(resolve);
  if (!magnet) {
    return failure("stale");
  }
  const create = await DebridApi.torboxCreateTorrent(apiKey, magnet);
  const torrentId = create.data?.data?.torrent_id ?? create.data?.data?.id;
  if (!create.ok || !torrentId) {
    const degraded = serviceDegradedFailure(create, "Torbox");
    if (degraded) {
      return degraded;
    }
    if (isPassingFailure(create)) {
      return failure("error");
    }
    return create.status === 409
      ? failure("not_cached")
      : failure(create.status === 401 || create.status === 403 ? "error" : "stale");
  }
  const torrent = await DebridApi.torboxGetTorrent(apiKey, torrentId);
  const files = torrent.data?.data?.files || [];
  if (!torrent.ok || !Array.isArray(files)) {
    const degraded = serviceDegradedFailure(torrent, "Torbox");
    if (degraded) {
      return degraded;
    }
    if (isPassingFailure(torrent)) {
      return failure("error");
    }
    return failure("stale");
  }
  const file = selectDebridFile(files, resolve, { season, episode, kind: "torbox" });
  if (!file) {
    return failure("stale");
  }
  if (!preferDirectDownload) {
    pendingPreferSecondaryForDual = Boolean(preferSecondaryForDual);
    const webStreamUrl = await requestTorboxWebStream(apiKey, torrentId, file.id, {
      fileName: getDebridFileDisplayName(file)
    }).catch(() => null);
    const torboxStreamMeta = torboxStreamMetaCache.get(`${torrentId}:${file.id}`) || null;
    if (webStreamUrl) {
      return {
        ...success(
          webStreamUrl,
          hlsFilename(getDebridFileDisplayName(file)),
          getDebridFileSize(file),
          HLS_MIME_TYPE
        ),
        ...(torboxStreamMeta ? { torboxStreamMeta } : {})
      };
    }
    const link = await DebridApi.torboxRequestDownloadLink(apiKey, torrentId, file.id);
    const url = typeof link.data?.data === "string" ? link.data.data : "";
    if (!link.ok || !url) {
      const degraded = serviceDegradedFailure(link, "Torbox");
      if (degraded) {
        return degraded;
      }
      return failure("stale");
    }
    return {
      ...success(url, getDebridFileDisplayName(file), getDebridFileSize(file)),
      ...(torboxStreamMeta ? { torboxStreamMeta } : {})
    };
  }
  const link = await DebridApi.torboxRequestDownloadLink(apiKey, torrentId, file.id);
  const url = typeof link.data?.data === "string" ? link.data.data : "";
  if (!link.ok || !url) {
    const degraded = serviceDegradedFailure(link, "Torbox");
    if (degraded) {
      return degraded;
    }
    return failure("stale");
  }
  return success(url, getDebridFileDisplayName(file), getDebridFileSize(file));
}

async function resolvePremiumize(resolve, apiKey, season, episode, stream = {}) {
  const source = buildMagnetUri(resolve) || getStreamUrl(stream);
  if (!source) {
    return failure("stale");
  }
  const response = await DebridApi.premiumizeDirectDownload(apiKey, source);
  if (!response.ok) {
    return failure(response.status === 401 || response.status === 403 ? "error" : "stale");
  }
  const body = response.data || {};
  if (String(body.status || "").toLowerCase() === "error") {
    const message = `${body.message || ""} ${body.code || ""}`.toLowerCase();
    return failure(
      message.includes("cache") || message.includes("not found") ? "not_cached" : "stale",
      message
    );
  }
  const file = selectDebridFile(body.content || [], resolve, {
    season,
    episode,
    kind: "premiumize"
  });
  const url = file?.link || "";
  if (!file || !url) {
    return failure("stale");
  }
  return success(
    url,
    getDebridFileDisplayName(file) || stream.behaviorHints?.filename || null,
    getDebridFileSize(file) || stream.behaviorHints?.videoSize || null
  );
}

async function resolveRealDebrid(resolve, apiKey, season, episode) {
  const magnet = buildMagnetUri(resolve);
  if (!magnet) {
    return failure("stale");
  }
  const add = await DebridApi.realDebridAddMagnet(apiKey, magnet);
  const torrentId = add.data?.id;
  if (!add.ok || !torrentId) {
    return failure(add.status === 401 || add.status === 403 ? "error" : "stale");
  }
  let resolved = false;
  try {
    const infoBefore = await DebridApi.realDebridTorrentInfo(apiKey, torrentId);
    const files = infoBefore.data?.files || [];
    if (!infoBefore.ok || !Array.isArray(files)) {
      return failure("stale");
    }
    const file = selectDebridFile(files, resolve, { season, episode, kind: "realdebrid" });
    if (file?.id == null) {
      return failure("stale");
    }
    const select = await DebridApi.realDebridSelectFiles(apiKey, torrentId, String(file.id));
    if (!select.ok && select.status !== 202) {
      return failure("stale");
    }
    const infoAfter = await DebridApi.realDebridTorrentInfo(apiKey, torrentId);
    if (!infoAfter.ok || String(infoAfter.data?.status || "").toLowerCase() !== "downloaded") {
      return failure("stale");
    }
    const link = (Array.isArray(infoAfter.data?.links) ? infoAfter.data.links : []).find(Boolean);
    if (!link) {
      return failure("stale");
    }
    const unrestricted = await DebridApi.realDebridUnrestrictLink(apiKey, link);
    const url = unrestricted.data?.download || "";
    if (!unrestricted.ok || !url) {
      return failure("stale");
    }
    resolved = true;
    return success(
      url,
      unrestricted.data?.filename || getDebridFileDisplayName(file),
      unrestricted.data?.filesize || getDebridFileSize(file)
    );
  } finally {
    if (!resolved) {
      DebridApi.realDebridDeleteTorrent(apiKey, torrentId).catch(() => null);
    }
  }
}

async function getLocalTorrentCacheStatus(provider, apiKey, hash) {
  const normalized = String(hash || "")
    .trim()
    .toLowerCase();
  if (!normalized) {
    return { status: "unknown" };
  }
  if (provider.id === DEBRID_PROVIDER_IDS.TORBOX) {
    const response = await DebridApi.torboxCheckCached(apiKey, [normalized]);
    const degraded = serviceDegradedFailure(response, "Torbox");
    if (degraded) {
      return degraded;
    }
    if (!response.ok || response.data?.success === false) {
      return { status: "unknown" };
    }
    const cached = await resolveAlternativeHashMatches(torboxCachedEntries(response), [normalized]);
    return { status: "success", cached: Boolean(cached[normalized]) };
  }
  if (provider.id === DEBRID_PROVIDER_IDS.PREMIUMIZE) {
    const response = await DebridApi.premiumizeCheckCache(apiKey, [normalized]);
    const degraded = serviceDegradedFailure(response, "Premiumize");
    if (degraded) {
      return degraded;
    }
    if (!response.ok || String(response.data?.status || "").toLowerCase() === "error") {
      return { status: "unknown" };
    }
    return { status: "success", cached: response.data?.response?.[0] === true };
  }
  return { status: "unknown" };
}

function withResolvedUrl(stream = {}, result) {
  // A converted TorBox stream is HLS: say so, or the player treats it as the
  // original file (MKV) and plays it as a direct file.
  const typeHints = result.mimeType
    ? { mimeType: result.mimeType, sourceType: result.mimeType }
    : {};
  return {
    ...stream,
    ...typeHints,
    ...(result.torboxStreamMeta ? { torboxStreamMeta: result.torboxStreamMeta } : {}),
    url: result.url,
    externalUrl: null,
    behaviorHints: {
      ...(stream.behaviorHints || {}),
      filename: result.filename || stream.behaviorHints?.filename || null,
      videoSize: result.videoSize || stream.behaviorHints?.videoSize || null
    },
    raw: {
      ...(stream.raw || stream),
      ...typeHints,
      ...(result.torboxStreamMeta ? { torboxStreamMeta: result.torboxStreamMeta } : {}),
      url: result.url,
      externalUrl: null,
      behaviorHints: {
        ...(stream.raw?.behaviorHints || stream.behaviorHints || {}),
        filename: result.filename || stream.behaviorHints?.filename || null,
        videoSize: result.videoSize || stream.behaviorHints?.videoSize || null
      }
    }
  };
}

// The real tracks of the file being opened correct what its name claims
// (B78). Only when every track says its language.
function rememberRealAudio(stream, result) {
  const audios = result?.torboxStreamMeta?.audios;
  if (!Array.isArray(audios) || !audios.length) return;
  const targets = preferredAudioTargets(
    audioSettings(PlayerSettingsStore.get(), Environment.isBrowser()),
    browserLocale()
  );
  if (!targets.some((target) => target.startsWith("pt"))) return;
  const has = pickTorboxAudioIndex(audios, targets) >= 0;
  const allNamed = audios.every((audio) => {
    const language = String(audio?.language || "").toLowerCase();
    return language && language !== "und";
  });
  if (has || allNamed) setDubProbe(stream, has, { tracks: audios.length });
}

// The file of a ready link (given by an add-on) inside the TorBox account:
// same file name, or else the same exact size (B93).
export function findTorboxFile(torrents = [], stream = {}) {
  const hints = stream.behaviorHints || stream.raw?.behaviorHints || {};
  const baseName = (value) => {
    let text = String(value || "").split(/[?#]/)[0];
    try {
      text = decodeURIComponent(text);
    } catch (_) {
      // Already decoded.
    }
    return text.split("/").pop().trim().toLowerCase();
  };
  const names = [hints.filename, stream.url]
    .map(baseName)
    .filter((name) => /\.(mkv|mp4|m4v|avi|mov|ts)$/.test(name));
  const size = Number(hints.videoSize || 0);
  const files = (Array.isArray(torrents) ? torrents : []).flatMap((torrent) =>
    (torrent?.files || []).map((file) => ({ torrentId: torrent.id, file }))
  );
  const found =
    files.find(({ file }) => names.includes(baseName(file.short_name || file.name))) ||
    (size > 0 ? files.find(({ file }) => Number(file.size) === size) : null);
  return found ? { torrentId: found.torrentId, fileId: found.file.id } : null;
}

// The original file on TorBox, when the playing source is there (B97): the
// converted stream is a playlist that cannot be saved, and an add-on's ready
// link just plays in a new tab.
export async function torboxOriginalLink(
  stream = {},
  { api = DebridApi, apiKey = torboxApiKey() } = {}
) {
  if (!apiKey) return null;
  let found = stream.torboxStreamMeta || stream.raw?.torboxStreamMeta || null;
  if (found?.torrentId == null || found?.fileId == null) {
    if (!getStreamUrl(stream)) return null;
    const list = await api
      .torboxListCloudItems(apiKey, "v1/api/torrents/mylist?bypass_cache=true")
      .catch(() => null);
    found = list?.ok ? findTorboxFile(list.data?.data, stream) : null;
  }
  if (!found) return null;
  const link = await api
    .torboxRequestDownloadLink(apiKey, found.torrentId, found.fileId)
    .catch(() => null);
  const url = typeof link?.data?.data === "string" ? link.data.data : "";
  if (!link?.ok || !url) return null;
  return {
    status: "success",
    url,
    filename: String(stream.behaviorHints?.filename || stream.filename || "").trim()
  };
}

// Add-on ready links often carry the torrent's hash in their path (B325).
export function hashInLink(stream = {}) {
  for (const link of [stream.url, stream.externalUrl, stream.raw?.url]) {
    const match = String(link || "").match(/(?:^|[/=:])([a-f0-9]{40})(?=$|[/?&#.])/i);
    if (match) return match[1].toLowerCase();
  }
  return "";
}

// Adds the playing torrent to TorBox and finds its file there (B323).
export async function addToTorbox(
  apiKey,
  stream = {},
  { season = null, episode = null, api = DebridApi } = {}
) {
  const raw = stream.raw || {};
  const resolve = stream.clientResolve || raw.clientResolve || {};
  const magnet =
    torrentMagnetUri(stream) ||
    torrentMagnetUri(raw) ||
    buildMagnetUri({
      magnetUri: resolve.magnetUri,
      infoHash: stream.infoHash || raw.infoHash || resolve.infoHash || hashInLink(stream),
      sources: stream.sources || raw.sources || resolve.sources
    });
  if (!magnet) return failure("no_torrent");
  const create = await api.torboxCreateTorrent(apiKey, magnet).catch(() => null);
  const torrentId = create?.data?.data?.torrent_id ?? create?.data?.data?.id;
  if (!create?.ok || torrentId == null) {
    return failure(create?.status === 409 ? "not_cached" : "error");
  }
  const torrent = await api.torboxGetTorrent(apiKey, torrentId).catch(() => null);
  const files = torrent?.data?.data?.files || [];
  if (!torrent?.ok || !Array.isArray(files) || !files.length) return failure("not_cached");
  const byName = findTorboxFile([{ id: torrentId, files }], stream);
  if (byName) return byName;
  const hints = stream.behaviorHints || raw.behaviorHints || {};
  const file = selectDebridFile(
    files,
    { fileIdx: stream.fileIdx ?? raw.fileIdx ?? resolve.fileIdx, filename: hints.filename },
    { season, episode, kind: "torbox" }
  );
  return file ? { torrentId, fileId: file.id } : failure("not_cached");
}

// Where this exact file is in the person's TorBox, adding it when TorBox has it
// ready. { torrentId, fileId } or { status } with the reason.
export async function locateOnTorbox(
  stream = {},
  { season = null, episode = null } = {},
  { api = DebridApi, apiKey = torboxApiKey() } = {}
) {
  if (!apiKey) return failure("missing_api_key");
  const known = stream.torboxStreamMeta || stream.raw?.torboxStreamMeta;
  if (known?.torrentId != null && known?.fileId != null)
    return { torrentId: known.torrentId, fileId: known.fileId };
  const list = await api
    .torboxListCloudItems(apiKey, "v1/api/torrents/mylist?bypass_cache=true")
    .catch(() => null);
  const found = list?.ok ? findTorboxFile(list.data?.data, stream) : null;
  if (found) return found;
  const added = await addToTorbox(apiKey, stream, { season, episode, api });
  // Without the list, "not on TorBox" would be a guess.
  return !list?.ok && added.status === "no_torrent" ? failure("error") : added;
}

export function torboxApiKey() {
  const settings = DebridSettingsStore.get();
  if (!settings.enabled) return "";
  return DebridProviders.apiKeyFor(settings, DEBRID_PROVIDER_IDS.TORBOX) || "";
}

export const DirectDebridResolver = {
  // Gets TorBox's converted stream for a link Nuvio did not open itself.
  // addIfMissing: only when the person turned something on that needs it
  // (B323), the file is added to their TorBox instead of giving up.
  async adoptTorboxStream(
    stream = {},
    { addIfMissing = false, season = null, episode = null } = {}
  ) {
    const settings = DebridSettingsStore.get();
    const apiKey = DebridProviders.apiKeyFor(settings, DEBRID_PROVIDER_IDS.TORBOX);
    if (!apiKey) return failure("missing_api_key");
    const list = await DebridApi.torboxListCloudItems(
      apiKey,
      "v1/api/torrents/mylist?bypass_cache=true"
    ).catch(() => null);
    if (!list?.ok) return failure("error");
    let found = findTorboxFile(list.data?.data, stream);
    if (!found && addIfMissing) {
      const added = await addToTorbox(apiKey, stream, { season, episode });
      if (added.status) return added;
      found = added;
    }
    if (!found) return failure("not_found");
    const response = await DebridApi.torboxCreateStream(apiKey, {
      id: found.torrentId,
      fileId: found.fileId
    }).catch(() => null);
    const data = response?.data?.data;
    const url = typeof data?.hls_url === "string" ? data.hls_url.trim() : "";
    if (!response?.ok || !url) return failure("error");
    const audios = Array.isArray(data.metadata?.audios) ? data.metadata.audios : [];
    return {
      status: "success",
      url,
      mimeType: HLS_MIME_TYPE,
      meta: { ...found, audios, selectedAudioIndex: 0, ...extrasOf(data) }
    };
  },
  canResolveStream(stream = {}, { season = null, episode = null } = {}) {
    const settings = DebridSettingsStore.get();
    if (!settings.enabled) {
      return false;
    }
    const resolve = getResolve(stream, season, episode, settings);
    if (!resolve) {
      return false;
    }
    const provider = DebridProviders.byId(resolve.service);
    if (!provider) {
      return false;
    }
    const activeProvider = DebridProviders.preferredResolverService(settings)?.provider || null;
    if (isDirectDebrid(stream) && activeProvider?.id && provider.id !== activeProvider.id) {
      return false;
    }
    if (
      needsLocalDebridResolve(stream) &&
      !provider.capabilities.includes(DEBRID_CAPABILITIES.LOCAL_TORRENT_RESOLVE)
    ) {
      return false;
    }
    if (needsLocalDebridResolve(stream) && stream.debridCacheStatus?.state === "NOT_CACHED") {
      return false;
    }
    return Boolean(DebridProviders.apiKeyFor(settings, provider.id));
  },

  shouldListStream(stream = {}) {
    return Boolean(getStreamUrl(stream) || stream.ytId || this.canResolveStream(stream));
  },

  cachedPlayableStream(stream = {}, { season = null, episode = null } = {}) {
    const key = cacheKeyFor(stream, season, episode);
    const cached = key ? cachedResult(key) : null;
    return cached ? withResolvedUrl(stream, cached) : null;
  },

  // forceRefresh drops the remembered link first, so the provider is asked for a new one.
  async resolve(
    stream = {},
    { season = null, episode = null, forceRefresh = false, preferDirectDownload = false } = {}
  ) {
    if (getStreamUrl(stream)) {
      return { status: "success", stream };
    }
    const settings = DebridSettingsStore.get();
    if (!settings.enabled) {
      return failure("disabled");
    }
    const resolve = getResolve(stream, season, episode, settings);
    if (!resolve) {
      return failure("stale");
    }
    const provider = DebridProviders.byId(resolve.service);
    const apiKey = DebridProviders.apiKeyFor(settings, provider?.id);
    if (!provider || !apiKey) {
      return failure("missing_api_key");
    }
    const activeProvider = DebridProviders.preferredResolverService(settings)?.provider || null;
    if (isDirectDebrid(stream) && activeProvider?.id && provider.id !== activeProvider.id) {
      return failure("stale");
    }
    if (needsLocalDebridResolve(stream) && stream.debridCacheStatus?.state === "NOT_CACHED") {
      return failure("not_cached");
    }
    if (
      needsLocalDebridResolve(stream) &&
      stream.infoHash &&
      stream.debridCacheStatus?.state !== "CACHED" &&
      provider.capabilities.includes(DEBRID_CAPABILITIES.LOCAL_TORRENT_CACHE_CHECK)
    ) {
      const cacheStatus = await getLocalTorrentCacheStatus(provider, apiKey, stream.infoHash).catch(
        (error) => failure("error", error?.message || "")
      );
      if (cacheStatus?.status === "service_degraded") {
        return cacheStatus;
      }
      if (cacheStatus?.status === "success" && cacheStatus.cached === false) {
        return failure("not_cached");
      }
    }

    const baseKey = cacheKeyFor(stream, season, episode, settings);
    const key = baseKey && preferDirectDownload ? `${baseKey}|direct-download` : baseKey;
    if (key && forceRefresh) {
      resolvedCache.delete(key);
    }
    if (key) {
      const cached = cachedResult(key);
      if (cached) {
        return { status: "success", stream: withResolvedUrl(stream, cached) };
      }
      const inFlight = inFlightResolves.get(key);
      if (inFlight) {
        const result = await inFlight;
        return result.status === "success"
          ? { status: "success", stream: withResolvedUrl(stream, result) }
          : result;
      }
    }

    const task = (async () => {
      switch (provider.id) {
        case DEBRID_PROVIDER_IDS.TORBOX:
          return resolveTorbox(resolve, apiKey, season, episode, {
            preferDirectDownload,
            preferSecondaryForDual: isStreamPtBrAvailable(stream)
          });
        case DEBRID_PROVIDER_IDS.PREMIUMIZE:
          return resolvePremiumize(resolve, apiKey, season, episode, stream);
        case DEBRID_PROVIDER_IDS.REAL_DEBRID:
          return resolveRealDebrid(resolve, apiKey, season, episode);
        default:
          return failure("error");
      }
    })();

    if (key) {
      inFlightResolves.set(key, task);
    }
    try {
      const result = await task;
      rememberRealAudio(stream, result);
      if (key && result.status === "success") {
        rememberResolved(key, result);
      }
      return result.status === "success"
        ? { status: "success", stream: withResolvedUrl(stream, result) }
        : result;
    } catch (error) {
      return failure("error", error?.message || "");
    } finally {
      if (key && inFlightResolves.get(key) === task) {
        inFlightResolves.delete(key);
      }
    }
  },

  async resolveDownloadUrl(stream = {}, { season = null, episode = null } = {}) {
    const original = await torboxOriginalLink(stream);
    if (original) return original;

    const directUrl = getStreamUrl(stream);
    if (directUrl && !isHlsStreamUrl(directUrl, stream.mimeType || stream.sourceType)) {
      return {
        status: "success",
        url: directUrl,
        filename: String(stream.filename || stream.behaviorHints?.filename || "").trim()
      };
    }

    const hasDebridSource = Boolean(
      stream.clientResolve ||
      stream.raw?.clientResolve ||
      stream.infoHash ||
      torrentMagnetUri(stream)
    );
    if (hasDebridSource) {
      const downloadCandidate = {
        ...stream,
        url: null,
        externalUrl: null
      };
      const resolved = await this.resolve(downloadCandidate, {
        season,
        episode,
        preferDirectDownload: true
      });
      if (resolved?.status === "success" && resolved.stream?.url) {
        if (
          isHlsStreamUrl(
            resolved.stream.url,
            resolved.stream.mimeType || resolved.stream.sourceType
          )
        ) {
          return { status: "unsupported_hls" };
        }
        return {
          status: "success",
          url: resolved.stream.url,
          filename: String(resolved.stream.behaviorHints?.filename || stream.filename || "").trim()
        };
      }
      return resolved;
    }

    if (directUrl && isHlsStreamUrl(directUrl, stream.mimeType || stream.sourceType)) {
      return { status: "unsupported_hls" };
    }
    return failure("unavailable");
  },

  // Background check (B35): ask TorBox for the real audio tracks of a source
  // that is already ready on TorBox, and remember whether it has the
  // preferred language. Never starts a download (cached sources only, and
  // TorBox is told to add the torrent only if cached).
  async probePreferredAudio(stream = {}, { season = null, episode = null } = {}) {
    if (getDubProbe(stream) !== null || !dubProbeKey(stream)) {
      return { status: "known" };
    }
    if (String(stream?.debridCacheStatus?.state || "").toUpperCase() !== "CACHED") {
      return { status: "skipped" };
    }
    const settings = DebridSettingsStore.get();
    if (!settings.enabled) return { status: "skipped" };
    const resolve = getResolve(stream, season, episode, settings);
    if (!resolve || resolve.service !== DEBRID_PROVIDER_IDS.TORBOX) return { status: "skipped" };
    const apiKey = DebridProviders.apiKeyFor(settings, DEBRID_PROVIDER_IDS.TORBOX);
    const magnet = buildMagnetUri(resolve);
    if (!apiKey || !magnet) return { status: "skipped" };
    const create = await DebridApi.torboxCreateTorrent(apiKey, magnet);
    const torrentId = create.data?.data?.torrent_id ?? create.data?.data?.id;
    if (!create.ok || !torrentId) return { status: "failed" };
    const torrent = await DebridApi.torboxGetTorrent(apiKey, torrentId);
    const files = torrent.data?.data?.files || [];
    const file = Array.isArray(files)
      ? selectDebridFile(files, resolve, { season, episode, kind: "torbox" })
      : null;
    if (!torrent.ok || !file) return { status: "failed" };
    const response = await DebridApi.torboxCreateStream(apiKey, { id: torrentId, fileId: file.id });
    const audios = response?.data?.data?.metadata?.audios;
    if (!response?.ok || !Array.isArray(audios) || !audios.length) return { status: "failed" };
    const targets = preferredAudioTargets(
      audioSettings(PlayerSettingsStore.get(), Environment.isBrowser()),
      browserLocale()
    );
    const index = pickTorboxAudioIndex(audios, targets);
    setDubProbe(stream, index >= 0, { tracks: audios.length });
    return { status: "checked", hasPreferred: index >= 0 };
  },

  // Dubbed audio from another source (B37, beta): the dubbed source is
  // converted by TorBox at the lowest resolution (144p, little data) with its
  // Portuguese track; the player plays only its sound next to the better video.
  // The file itself (not TorBox's on-the-fly HLS) of a TorBox torrent, for the
  // sync server (B304): it reads it at its own speed, the HLS only at about the
  // speed of playback. "" when TorBox gives none.
  async torboxFileLink({ torrentId = null, fileId = null } = {}) {
    if (torrentId == null || fileId == null) return "";
    const settings = DebridSettingsStore.get();
    const apiKey = DebridProviders.apiKeyFor(settings, DEBRID_PROVIDER_IDS.TORBOX);
    if (!settings.enabled || !apiKey) return "";
    const cache = this._torboxFileLinks || (this._torboxFileLinks = new Map());
    const key = `${torrentId}:${fileId}`;
    const known = cache.get(key);
    if (known && Date.now() - known.at < 30 * 60 * 1000) return known.url;
    // Four voices measured at once ask for the movie's file at once: one request (B307).
    const asking = this._torboxFileAsks || (this._torboxFileAsks = new Map());
    if (asking.has(key)) return asking.get(key);
    const ask = DebridApi.torboxRequestDownloadLink(apiKey, torrentId, fileId)
      .catch(() => null)
      .then((link) => {
        const url = typeof link?.data?.data === "string" ? link.data.data.trim() : "";
        if (link?.ok && /^https?:\/\//i.test(url)) {
          cache.set(key, { at: Date.now(), url });
          return url;
        }
        return "";
      })
      .finally(() => asking.delete(key));
    asking.set(key, ask);
    return ask;
  },

  async resolveDubbedAudioSource(
    stream = {},
    { season = null, episode = null, withFile = false } = {}
  ) {
    const directUrl = typeof stream?.url === "string" ? stream.url.trim() : "";
    if (/^https?:\/\//i.test(directUrl)) {
      return { status: "success", url: directUrl, confident: true };
    }
    const settings = DebridSettingsStore.get();
    if (!settings.enabled) return failure("disabled");
    const resolve = getResolve(stream, season, episode, settings);
    if (!resolve || resolve.service !== DEBRID_PROVIDER_IDS.TORBOX) return failure("unavailable");
    const cacheKey = `${resolve.infoHash || ""}:${resolve.fileIdx ?? ""}:${season ?? ""}:${episode ?? ""}`;
    const dubbedAudioCache = this._dubbedAudioCache || (this._dubbedAudioCache = new Map());
    const cached = dubbedAudioCache.get(cacheKey);
    if (cached && Date.now() - cached.at < 15 * 60 * 1000) {
      if (withFile && !cached.result.fileUrl && cached.result.torrentId != null) {
        cached.result.fileUrl = await this.torboxFileLink(cached.result);
      }
      return cached.result;
    }
    // B307: two add-ons give the same torrent; TorBox is asked once for it.
    const asking = this._dubbedAudioAsks || (this._dubbedAudioAsks = new Map());
    const askKey = `${cacheKey}:${withFile ? 1 : 0}`;
    if (asking.has(askKey)) return asking.get(askKey);
    const fresh = async () => {
      const apiKey = DebridProviders.apiKeyFor(settings, DEBRID_PROVIDER_IDS.TORBOX);
      const magnet = buildMagnetUri(resolve);
      if (!apiKey || !magnet) return failure("missing_api_key");
      const create = await DebridApi.torboxCreateTorrent(apiKey, magnet);
      const torrentId = create.data?.data?.torrent_id ?? create.data?.data?.id;
      if (!create.ok || !torrentId) return failure(create.status === 409 ? "not_cached" : "error");
      let torrent = await DebridApi.torboxGetTorrent(apiKey, torrentId);
      // TorBox answers "not found" for a moment right after adding a torrent (B205).
      for (let tries = 0; tries < 3 && torrent.status === 404; tries += 1) {
        await new Promise((done) => setTimeout(done, 1500));
        torrent = await DebridApi.torboxGetTorrent(apiKey, torrentId);
      }
      const files = torrent.data?.data?.files || [];
      const file = Array.isArray(files)
        ? selectDebridFile(files, resolve, { season, episode, kind: "torbox" })
        : null;
      if (!torrent.ok || !file) return failure("stale");
      // The file's link is asked for while TorBox makes the stream (B307).
      const fileLink = withFile
        ? this.torboxFileLink({ torrentId, fileId: file.id })
        : Promise.resolve("");
      const first = await DebridApi.torboxCreateStream(apiKey, {
        id: torrentId,
        fileId: file.id,
        resolutionIndex: 0
      });
      const audios = first?.data?.data?.metadata?.audios;
      if (!first?.ok) return failure("error");
      const targets = preferredAudioTargets(
        audioSettings(PlayerSettingsStore.get(), Environment.isBrowser()),
        browserLocale()
      );
      const decision = decideTorboxAudio(Array.isArray(audios) ? audios : [], targets, {
        preferSecondaryForDual: true
      });
      let url =
        typeof first?.data?.data?.hls_url === "string" ? first.data.data.hls_url.trim() : "";
      if (decision.index > 0) {
        const chosen = await DebridApi.torboxCreateStream(apiKey, {
          id: torrentId,
          fileId: file.id,
          audioIndex: decision.index,
          resolutionIndex: 0
        });
        const chosenUrl =
          typeof chosen?.data?.data?.hls_url === "string" ? chosen.data.data.hls_url.trim() : "";
        if (chosen?.ok && chosenUrl) url = chosenUrl;
      }
      if (!url) return failure("error");
      const list = Array.isArray(audios) ? audios : [];
      const result = {
        status: "success",
        url,
        mimeType: HLS_MIME_TYPE,
        confident: decision.confident,
        // For the sync server, which reads the file itself (B304): the dub's track
        // and its language tag (the server checks the number against the file).
        torrentId,
        fileId: file.id,
        track: decision.index,
        language: String(list[decision.index]?.language || ""),
        fileUrl: await fileLink
      };
      dubbedAudioCache.set(cacheKey, { at: Date.now(), result });
      return result;
    };
    const ask = fresh().finally(() => asking.delete(askKey));
    asking.set(askKey, ask);
    return ask;
  },

  async switchTorboxAudioTrack(torboxStreamMeta = null, audioIndex = 0) {
    const torrentId = torboxStreamMeta?.torrentId;
    const fileId = torboxStreamMeta?.fileId;
    if (torrentId == null || fileId == null) {
      return failure("unavailable");
    }
    const settings = DebridSettingsStore.get();
    const apiKey = DebridProviders.apiKeyFor(settings, DEBRID_PROVIDER_IDS.TORBOX);
    if (!apiKey) {
      return failure("missing_api_key");
    }
    const response = await DebridApi.torboxCreateStream(apiKey, {
      id: torrentId,
      fileId,
      audioIndex: Math.max(0, Number(audioIndex) || 0),
      // The other choices of this file stay (B95).
      resolutionIndex: torboxStreamMeta.resolutionIndex ?? null
    });
    const hlsUrl =
      typeof response?.data?.data?.hls_url === "string" ? response.data.data.hls_url.trim() : "";
    if (!response?.ok || !hlsUrl) {
      return failure("error");
    }
    return {
      status: "success",
      url: hlsUrl,
      mimeType: HLS_MIME_TYPE
    };
  }
};
