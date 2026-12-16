// "Baixar versão dublada" (B89). TorBox only plays at once what it already has,
// so dubbed torrents it has not got were dropped from the lists. They are kept
// here, and TorBox can be asked to download one; when it is ready it plays like
// any other source. Downloads are remembered, so leaving the film keeps them.
import { dubRank, streamResolutionScore } from "../streams/streamOrdering.js";
import { DebridApi } from "../../data/remote/api/debridApi.js";
import { DebridSettingsStore } from "../../data/local/debridSettingsStore.js";
import { DebridProviders, DEBRID_PROVIDER_IDS } from "./debridProviders.js";

const KEY = "nuvioDubDownloads";
const MAX_REMEMBERED = 20;
// TorBox limits createtorrent per hour: a queued download is asked about rarely.
const QUEUED_ASK_EVERY_MS = 60000;
// Nothing downloaded in this long: most likely nobody is sharing it (B199).
const STUCK_AT_ZERO_MS = 60000;
const STUCK_MIDWAY_MS = 300000;
const MAX_DOWNLOADS_PER_FILM = 4;
// A good torrent takes seconds on TorBox, so one that looks long after this
// gets another version racing it (B200).
const SLOW_AFTER_MS = 30000;
const SLOW_IF_MINUTES_OVER = 3;
const SLOW_IF_PERCENT_UNDER = 15;
const MAX_AT_ONCE = 3;
// Torrentio often sends few or no trackers, and without them TorBox may never
// find anyone to download from.
const PUBLIC_TRACKERS = [
  "udp://tracker.opentrackr.org:1337/announce",
  "udp://open.demonii.com:1337/announce",
  "udp://open.stealth.si:80/announce",
  "udp://tracker.torrent.eu.org:451/announce",
  "udp://exodus.desync.com:6969/announce"
];
// Releases from Brazilian groups: "Dual" from them does mean Portuguese.
const BRAZILIAN = /🇧🇷|🇵🇹|\b(bludv|comando|micoleao\w*|dublado|nacional|pt[\s._-]?br)\b/i;

const uncached = new Map();

function textOf(stream = {}) {
  return [stream.name, stream.title, stream.description, stream.behaviorHints?.filename]
    .map((value) => String(value || ""))
    .join(" ");
}

export function hashOf(stream = {}) {
  return String(stream.infoHash || "")
    .trim()
    .toLowerCase();
}

// A torrent TorBox does not have, whose name clearly says Portuguese.
export function isDownloadableDub(stream = {}) {
  if (!hashOf(stream) || stream.url) return false;
  if (String(stream.debridCacheStatus?.state || "").toUpperCase() !== "NOT_CACHED") return false;
  const rank = dubRank(stream);
  return rank <= 1 || (rank === 2 && BRAZILIAN.test(textOf(stream)));
}

export function seedsOf(stream = {}) {
  const match = textOf(stream).match(/👤\s*(\d+)/);
  return match ? Number(match[1]) : null;
}

export function sizeOf(stream = {}) {
  const match = textOf(stream).match(/💾\s*([\d.,]+\s*[GM]B)/i);
  return match ? match[1] : "";
}

export function rememberUncachedDubs(videoId, group = {}) {
  if (!videoId) return;
  const found = (group.streams || []).filter(isDownloadableDub);
  if (!found.length) return;
  const byHash = uncached.get(videoId) || new Map();
  for (const stream of found) {
    byHash.set(hashOf(stream), { ...stream, addonName: stream.addonName || group.addonName });
  }
  uncached.set(videoId, byHash);
}

function readSaved() {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) || "{}") || {};
  } catch (_) {
    return {};
  }
}

function writeSaved(saved) {
  const newest = Object.entries(saved)
    .sort((left, right) => (right[1].at || 0) - (left[1].at || 0))
    .slice(0, MAX_REMEMBERED);
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(Object.fromEntries(newest)));
  } catch (_) {
    // Storage full: the download still happens on TorBox.
  }
}

export function savedDownload(hash) {
  return readSaved()[hash] || null;
}

function update(hash, patch) {
  const saved = readSaved();
  if (!saved[hash]) return;
  saved[hash] = { ...saved[hash], ...patch };
  writeSaved(saved);
}

// What can be offered for this film: the ones already asked for first, then
// the most shared (they download faster), 1080p before 4K.
export function dubDownloads(videoId, max = 4) {
  if (!videoId) return [];
  const saved = readSaved();
  const byHash = new Map(uncached.get(videoId) || []);
  for (const [hash, entry] of Object.entries(saved)) {
    if (entry.videoId === videoId && entry.stream) byHash.set(hash, entry.stream);
  }
  const is1080 = (stream) => (streamResolutionScore(stream) === 1080 ? 0 : 1);
  return [...byHash.entries()]
    .map(([hash, stream]) => ({ hash, stream, state: saved[hash] || null }))
    .sort(
      (left, right) =>
        Number(Boolean(right.state)) - Number(Boolean(left.state)) ||
        (seedsOf(right.stream) || 0) - (seedsOf(left.stream) || 0) ||
        is1080(left.stream) - is1080(right.stream)
    )
    .slice(0, max);
}

function torboxKey() {
  const settings = DebridSettingsStore.get();
  if (!settings.enabled) return "";
  return DebridProviders.apiKeyFor(settings, DEBRID_PROVIDER_IDS.TORBOX) || "";
}

function magnetOf(stream = {}) {
  const own = (Array.isArray(stream.sources) ? stream.sources : [])
    .map((value) => String(value || ""))
    .filter((value) => value.startsWith("tracker:"))
    .map((value) => value.slice("tracker:".length));
  const trackers = [...new Set([...own, ...PUBLIC_TRACKERS])]
    .map((value) => `&tr=${encodeURIComponent(value)}`)
    .join("");
  return `magnet:?xt=urn:btih:${hashOf(stream)}${trackers}`;
}

export async function startDubDownload(
  videoId,
  stream,
  { api = DebridApi, apiKey = torboxKey() } = {}
) {
  const hash = hashOf(stream);
  if (!apiKey || !hash) return { ok: false, message: "TorBox não está conectado" };
  const existing = savedDownload(hash);
  if (existing && (existing.status === "ready" || existing.status === "downloading")) {
    return { ok: true };
  }
  const response = await api
    .torboxCreateTorrent(apiKey, magnetOf(stream), { onlyIfCached: false })
    .catch(() => null);
  const data = response?.data?.data || {};
  const torrentId = data.torrent_id ?? data.id ?? null;
  const queuedId = data.queued_id ?? null;
  if (!response?.ok || (torrentId == null && queuedId == null)) {
    return {
      ok: false,
      message: String(response?.data?.detail || "O TorBox não aceitou o download")
    };
  }
  const saved = readSaved();
  saved[hash] = {
    videoId,
    stream,
    torrentId,
    at: Date.now(),
    moveAt: Date.now(),
    askedAt: Date.now(),
    status: torrentId == null ? "queued" : "downloading",
    percent: 0
  };
  writeSaved(saved);
  if (torrentId != null) {
    await checkDubDownload(hash, { api, apiKey }).catch(() => null);
  }
  return { ok: true };
}

// Pure, for the tests: what TorBox's torrent entry means.
export function readTorrent(torrent = {}) {
  const raw = Number(torrent.progress || 0);
  const percent = Math.max(0, Math.min(100, Math.floor(raw <= 1 ? raw * 100 : raw)));
  if (torrent.download_present || torrent.download_finished) {
    return { status: "ready", percent: 100 };
  }
  const state = String(torrent.download_state || "").toLowerCase();
  if (/error|missing|failed/.test(state)) return { status: "failed", percent };
  const eta = Number(torrent.eta || 0);
  return {
    status: /stalled|no seeds/.test(state) ? "stalled" : "downloading",
    percent,
    minutes: eta > 0 && eta < 86400 ? Math.max(1, Math.round(eta / 60)) : null
  };
}

export async function checkDubDownload(hash, { api = DebridApi, apiKey = torboxKey() } = {}) {
  const entry = savedDownload(hash);
  if (!entry || !apiKey) return null;
  if (entry.status === "ready") return entry;
  let torrentId = entry.torrentId;
  let torrent = null;
  if (torrentId == null) {
    // Queued on TorBox: ask again, which returns the torrent once it started.
    if (Date.now() - (entry.askedAt || 0) < QUEUED_ASK_EVERY_MS) return entry;
    update(hash, { askedAt: Date.now() });
    const response = await api
      .torboxCreateTorrent(apiKey, magnetOf(entry.stream), { onlyIfCached: false })
      .catch(() => null);
    torrentId = response?.data?.data?.torrent_id ?? response?.data?.data?.id ?? null;
    if (torrentId != null) update(hash, { torrentId, status: "downloading" });
  }
  if (torrentId != null) {
    const response = await api.torboxGetTorrent(apiKey, torrentId).catch(() => null);
    const rawTorrent = response?.ok ? response.data?.data : null;
    torrent = Array.isArray(rawTorrent) ? rawTorrent[0] || null : rawTorrent;
  }
  if (torrent) {
    const read = readTorrent(torrent);
    const moved = read.percent > (entry.percent || 0);
    update(hash, { minutes: null, ...read, ...(moved ? { moveAt: Date.now() } : {}) });
  }
  return savedDownload(hash);
}

// Pure: has this download gone too long without advancing?
export function isStuckDownload(state, now = Date.now()) {
  if (!state || state.status === "ready") return false;
  if (state.status === "failed") return true;
  const idle = now - (state.moveAt || state.at || 0);
  return idle > (state.percent > 0 ? STUCK_MIDWAY_MS : STUCK_AT_ZERO_MS);
}

// Pure: will this download take a while longer?
export function isSlowDownload(state, now = Date.now()) {
  if (!state || state.status === "ready") return false;
  if (isStuckDownload(state, now)) return true;
  if (now - (state.at || 0) <= SLOW_AFTER_MS) return false;
  if (state.minutes) return state.minutes > SLOW_IF_MINUTES_OVER;
  return (state.percent || 0) < SLOW_IF_PERCENT_UNDER;
}

function gigabytesOf(stream) {
  const match = sizeOf(stream).match(/([\d.,]+)\s*([GM])B/i);
  if (!match) return 8;
  const value = Number(match[1].replace(",", ".")) || 8;
  return match[2].toUpperCase() === "M" ? value / 1024 : value;
}

// Which version is likely to finish first. Only its sound is needed, so many
// people sharing a small file beats a big 4K one.
function speedScore(stream) {
  return (seedsOf(stream) ?? 3) / Math.sqrt(Math.max(0.5, gigabytesOf(stream)));
}

// One TorBox may have got since the list was made: that one is ready at once.
async function cachedNow(candidates, { api = DebridApi, apiKey = torboxKey() }) {
  if (!apiKey || typeof api.torboxCheckCached !== "function") return null;
  const response = await api
    .torboxCheckCached(
      apiKey,
      candidates.map((download) => download.hash)
    )
    .catch(() => null);
  if (!response?.ok || !response.data?.data) return null;
  const data = response.data.data;
  const found = new Set(
    (Array.isArray(data) ? data.map((entry) => entry?.hash) : Object.keys(data)).map((hash) =>
      String(hash || "").toLowerCase()
    )
  );
  return candidates.find((download) => found.has(download.hash)) || null;
}

// A download that does not advance, or advances too slowly, gets another
// dubbed version racing it; the first to finish is used (B199, B200). Nothing
// new while one of them is fast or has only just started.
export async function rescueDubDownload(videoId, options = {}) {
  const all = dubDownloads(videoId, 50);
  const asked = all.filter((download) => download.state);
  if (!asked.length || asked.some((download) => download.state.status === "ready")) return null;
  if (asked.some((download) => !isSlowDownload(download.state))) return null;
  const stuck = asked.filter((download) => isStuckDownload(download.state));
  const allStuck = stuck.length === asked.length;
  if (asked.length >= MAX_DOWNLOADS_PER_FILM) return allStuck ? { exhausted: true } : null;
  if (asked.length - stuck.length >= MAX_AT_ONCE) return null;
  const left = all
    .filter((download) => !download.state && seedsOf(download.stream) !== 0)
    .sort((a, b) => speedScore(b.stream) - speedScore(a.stream));
  if (!left.length) return allStuck ? { exhausted: true } : null;
  const next = (await cachedNow(left, options)) || left[0];
  const result = await startDubDownload(videoId, next.stream, options);
  return result.ok ? { started: next } : { failed: result.message };
}

// The finished download as a source the player can use.
export function readySource(entry) {
  return {
    ...entry.stream,
    debridCacheStatus: {
      providerId: DEBRID_PROVIDER_IDS.TORBOX,
      providerName: "TorBox",
      state: "CACHED"
    }
  };
}
