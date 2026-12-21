// The one download queue of the site, wired to the real TorBox links and to the
// browser's private file storage.
import { DirectDebridResolver } from "../debrid/directDebridResolver.js";
import { createKeepAlive } from "./backgroundKeepAlive.js";
import { createDownloadManager } from "./downloadManager.js";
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

let manager = null;

export function getDownloadManager() {
  if (manager) return manager;
  manager = createDownloadManager({
    resolveUrl: (item) => DirectDebridResolver.resolveDownloadUrl(item.source, item.context),
    openSink: openOpfsSink,
    removeFile: removeOpfsFile,
    readFile: readOpfsFile,
    storageRoom,
    isSupported: isOpfsSupported,
    keepAwake: createScreenKeepAwake()
  });
  return manager;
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
  setTimeout(() => downloads.resumeInterrupted(), 2500);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") downloads.resumeInterrupted();
  });
  return downloads;
}
