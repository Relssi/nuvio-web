// The one download queue of the site, wired to the real TorBox links and to the
// browser's private file storage.
import { logProblem } from "../diagnostics/problemLog.js";
import { DirectDebridResolver } from "../debrid/directDebridResolver.js";
import { createKeepAlive } from "./backgroundKeepAlive.js";
import { ensureBoundLink } from "./boundLink.js";
import { createDownloadManager } from "./downloadManager.js";
import { DownloadError } from "./downloadEngine.js";
import {
  isWatched,
  looksLikeSubtitle,
  pickPlannedOption,
  pickPtBrSubtitle,
  subtitleLanguageRank
} from "./downloadExtras.js";
import { DELETED_KEY, cloneSource, sanitizeFilename, takeDeleted } from "./downloadQueueStore.js";
import { formatSpeed } from "./transferStats.js";
import {
  isOpfsSupported,
  openOpfsSink,
  readOpfsFile,
  removeOpfsFile,
  storageRoom
} from "./opfsSink.js";

// Keeps the screen on while something downloads: a phone that locks stops the
// page, and with it the download.
export function createScreenKeepAwake(nav = globalThis.navigator, doc = globalThis.document) {
  let sentinel = null;
  let wanted = false;
  const request = async () => {
    if (!wanted || sentinel || !nav?.wakeLock?.request) return;
    try {
      sentinel = await nav.wakeLock.request("screen");
      sentinel.addEventListener?.("release", () => {
        sentinel = null;
      });
    } catch (_) {
      sentinel = null;
    }
  };
  doc?.addEventListener?.("visibilitychange", () => {
    if (doc.visibilityState === "visible") void request();
  });
  return {
    acquire() {
      wanted = true;
      void request();
    },
    release() {
      wanted = false;
      try {
        void sentinel?.release?.();
      } catch (_) {}
      sentinel = null;
    }
  };
}

// B402: an ElfHosted link saved with the download may belong to another connection.
function boundLink(link, item, { signal, renew = false } = {}) {
  const media = item.media || {};
  const context = item.context || {};
  return ensureBoundLink(link, item, {
    signal,
    renew,
    search: async () => {
      if (!media.itemId) return [];
      const { fetchTitleSources } = await import("../../ui/screens/player/downloadOptions.js");
      return fetchTitleSources({
        itemType: media.itemType,
        itemId: media.itemId,
        videoId: media.videoId,
        season: context.season ?? null,
        episode: context.episode ?? null,
        signal,
        forceRefresh: true
      });
    },
    resolve: (source) => DirectDebridResolver.resolveDownloadUrl(source, context),
    onSource: (source) => getDownloadManager().update(item.id, { source: cloneSource(source) })
  });
}

let manager = null;

export function getDownloadManager() {
  if (manager) return manager;
  manager = createDownloadManager({
    resolveUrl: async (item, { signal } = {}) => {
      if (!item.source && item.plan) await planSource(item, signal);
      return DirectDebridResolver.resolveDownloadUrl(item.source, item.context);
    },
    prepareUrl: (link, item, signal) => boundLink(link, item, { signal }),
    openSink: openOpfsSink,
    removeFile: removeOpfsFile,
    readFile: readOpfsFile,
    storageRoom,
    isSupported: isOpfsSupported,
    keepAwake: createScreenKeepAwake(),
    // B329: a link that fails is swapped for another source of the same kind,
    // and anything under 5 MB is not a video.
    findAlternative,
    minBytes: 5 * 1024 * 1024,
    onProblem: (item, error) =>
      logProblem(
        "Download falhou",
        [
          item.title,
          item.subtitle,
          item.source?.addonName,
          error?.code || error?.name,
          error?.detail || error?.message,
          `${item.offset || 0}/${item.total || 0}`
        ]
          .filter(Boolean)
          .join(" · ")
      )
  });
  return manager;
}

// A fresh address of the same file, for Safari to download by itself (B400).
export async function linkToSave(item) {
  if (!item?.source) return "";
  try {
    const saved = await DirectDebridResolver.resolveDownloadUrl(item.source, item.context || {});
    const result = await boundLink(saved, item, { renew: true });
    return result?.status === "success" && /^https?:/i.test(result.url || "") ? result.url : "";
  } catch (_) {
    return "";
  }
}

// An episode of a season download: its sources are looked up only now, so
// the links are fresh, and the lightest one matching the choice is taken (B329).
async function planSource(item, signal) {
  const { buildDownloadOptions, fetchTitleSources } =
    await import("../../ui/screens/player/downloadOptions.js");
  const media = item.media || {};
  const context = item.context || {};
  const streams = await fetchTitleSources({
    itemType: media.itemType,
    itemId: media.itemId,
    videoId: media.videoId,
    season: context.season ?? null,
    episode: context.episode ?? null,
    signal
  });
  const { items } = await buildDownloadOptions({
    streams,
    playing: null,
    context,
    prefer: item.plan,
    maxChecks: 3
  });
  const choice = pickPlannedOption(items, item.plan);
  if (!choice) {
    if (item.plan?.strictQuality && item.plan.quality) {
      throw new DownloadError(
        "quality_unavailable",
        `Sem fonte em ${item.plan.quality} para este episódio`
      );
    }
    throw new Error("no download for this episode");
  }
  const episode = context.season != null ? `T${context.season} E${context.episode}` : "";
  getDownloadManager().update(item.id, {
    source: cloneSource(choice.source),
    filename: item.filename || sanitizeFilename(choice.filename),
    sizeBytes: choice.sizeBytes || 0,
    subtitle: [episode, media.episodeTitle, choice.quality, choice.size].filter(Boolean).join(" · ")
  });
}

async function findAlternative(item, { tried = [], avoidAddon = false } = {}) {
  const { findAlternativeSource } = await import("../../ui/screens/player/downloadOptions.js");
  return findAlternativeSource({
    media: item.media || {},
    context: item.context || {},
    current: item.source,
    plan: item.plan,
    tried,
    avoidAddon
  });
}

// The Portuguese subtitle of a finished download, kept next to it (B329).
const captionJobs = new Set();

async function fetchCaptions(item) {
  const downloads = getDownloadManager();
  captionJobs.add(item.id);
  downloads.update(item.id, { captions: { state: "loading" } });
  const none = () => downloads.update(item.id, { captions: { state: "none" } });
  try {
    const media = item.media;
    const { subtitleRepository } = await import("../../data/repository/subtitleRepository.js");
    const list = await subtitleRepository.getSubtitles(
      media.itemType,
      media.itemId,
      media.videoId || null,
      {
        season: item.context?.season ?? null,
        episode: item.context?.episode ?? null,
        title: media.title || item.title,
        year: media.year || "",
        filename: item.filename || null
      }
    );
    const choice = pickPtBrSubtitle(list);
    if (!choice) return none();
    const response = await fetch(choice.url);
    const text = response.ok ? await response.text() : "";
    if (!looksLikeSubtitle(text)) return none();
    const fileId = `${item.id}.srt`;
    const sink = await openOpfsSink(fileId, { truncateTo: 0 });
    await sink.write(0, new TextEncoder().encode(text));
    await sink.close();
    if (!downloads.get(item.id)) return void removeOpfsFile(fileId).catch(() => {});
    downloads.update(item.id, {
      captions: {
        state: "ready",
        fileId,
        label: subtitleLanguageRank(choice) === 0 ? "Português (Brasil)" : "Português"
      }
    });
  } catch (_) {
    if (downloads.get(item.id)) none();
  } finally {
    captionJobs.delete(item.id);
  }
}

function followCaptions(downloads) {
  downloads.subscribe((items) => {
    for (const item of items) {
      if (!["done", "saved"].includes(item.status) || !item.media?.itemId) continue;
      const stale = item.captions?.state === "loading" && !captionJobs.has(item.id);
      if (!item.captions || stale) void fetchCaptions(item);
    }
  });
}

// "Apagar sozinho o que já assisti" (B329): off unless turned on.
export const AUTO_CLEAN_KEY = "nuvio.downloads.autoclean";

export function autoCleanEnabled() {
  try {
    return localStorage.getItem(AUTO_CLEAN_KEY) === "1";
  } catch (_) {
    return false;
  }
}

export function setAutoClean(value) {
  try {
    localStorage.setItem(AUTO_CLEAN_KEY, value ? "1" : "0");
  } catch (_) {}
  if (value) void sweepWatched();
}

async function watchHistory() {
  const [{ WatchProgressStore }, { WatchedItemsStore }, { ProfileManager }] = await Promise.all([
    import("../../data/local/watchProgressStore.js"),
    import("../../data/local/watchedItemsStore.js"),
    import("../profile/profileManager.js")
  ]);
  const profileId = ProfileManager.getActiveProfileId?.() ?? 1;
  return {
    progress: WatchProgressStore.listForProfile(profileId),
    watched: WatchedItemsStore.listForProfile(profileId)
  };
}

// The finished downloads that were already watched.
export async function listWatchedDownloads() {
  const items = getDownloadManager()
    .list()
    .filter((item) => ["done", "saved"].includes(item.status));
  if (!items.length) return [];
  let history = { progress: [], watched: [] };
  try {
    history = await watchHistory();
  } catch (_) {}
  return items.filter((item) => isWatched(item, history));
}

// A download open in the downloads player is never deleted under it.
const inUse = new Set();

export function markInUse(id, value) {
  if (value) inUse.add(id);
  else inUse.delete(id);
}

export async function sweepWatched({ force = false } = {}) {
  if (!force && !autoCleanEnabled()) return [];
  const watched = (await listWatchedDownloads()).filter((item) => !inUse.has(item.id));
  for (const item of watched) getDownloadManager().removeCopy(item.id);
  return watched;
}

let keepAlive = null;

export function getKeepAlive() {
  if (!keepAlive) keepAlive = createKeepAlive();
  return keepAlive;
}

const RUNNING = ["queued", "preparing", "downloading"];

// The lock screen shows the download that is running; its pause button pauses
// the downloads and its play button continues the ones it paused (B328).
function followKeepAlive(downloads) {
  const alive = getKeepAlive();
  let pausedHere = [];
  let lastShown = 0;
  const handlers = {
    onPause() {
      pausedHere = downloads
        .list()
        .filter((item) => RUNNING.includes(item.status))
        .map((item) => item.id);
      for (const id of pausedHere) downloads.pause(id);
    },
    onPlay() {
      for (const id of pausedHere) downloads.resume(id);
      pausedHere = [];
    }
  };
  downloads.subscribe((items) => {
    if (!downloads.hasWork() && !pausedHere.length) {
      alive.stop();
      return;
    }
    if (Date.now() - lastShown < 2000) return;
    lastShown = Date.now();
    const current =
      items.find((item) => item.status === "downloading") ||
      items.find((item) => RUNNING.includes(item.status));
    if (!current) return;
    const total = current.total || current.sizeBytes || 0;
    const done = current.loaded ?? current.offset ?? 0;
    const percent = total ? Math.min(100, Math.floor((done / total) * 100)) : 0;
    const waiting = items.filter((item) => item.status === "queued").length;
    alive.show(
      {
        title: `Baixando ${current.title} · ${percent}%`,
        artist: [current.subtitle, formatSpeed(current.speed), waiting ? `+${waiting} na fila` : ""]
          .filter(Boolean)
          .join(" · "),
        artwork: current.poster || ""
      },
      handlers
    );
  });
  // The player keeps the sound to itself while it is open.
  const root = document.documentElement;
  let onPlayer = root.classList.contains("nv-on-player");
  new MutationObserver(() => {
    const now = root.classList.contains("nv-on-player");
    if (now === onPlayer) return;
    onPlayer = now;
    if (now) alive.pauseForPlayer();
    else if (downloads.hasWork()) alive.resumeAfterPlayer();
  }).observe(root, { attributes: true, attributeFilter: ["class"] });
}

let started = false;

// Called once when the site opens: continue what a closed page interrupted, and
// again whenever the page comes back to the front (a phone that was locked or
// switched away drops the connection).
export function startDownloadsService() {
  if (started) return getDownloadManager();
  started = true;
  const downloads = getDownloadManager();
  try {
    void navigator.storage?.persist?.();
  } catch (_) {}
  followKeepAlive(downloads);
  followCaptions(downloads);
  // After the app is opened again the sound can only start from a tap, so any
  // tap brings it back while something downloads.
  document.addEventListener(
    "pointerdown",
    () => {
      if (downloads.hasWork()) getKeepAlive().ensure();
    },
    { capture: true, passive: true }
  );
  setTimeout(() => {
    downloads.resumeInterrupted();
    void sweepWatched();
  }, 2500);
  const dropDeleted = () => {
    for (const id of takeDeleted()) downloads.removeCopy(id);
  };
  dropDeleted();
  globalThis.addEventListener?.("storage", (event) => {
    if (event.key === DELETED_KEY && event.newValue) dropDeleted();
  });
  // The internet came back with the page still open.
  globalThis.addEventListener?.("online", () => downloads.resumeInterrupted());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    dropDeleted();
    downloads.resumeInterrupted();
    void sweepWatched();
  });
  return downloads;
}
