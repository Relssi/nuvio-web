// The one download queue of the site, wired to the real TorBox links and to the
// browser's private file storage.
import { DirectDebridResolver } from "../debrid/directDebridResolver.js";
import { createDownloadManager } from "./downloadManager.js";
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
  setTimeout(() => downloads.resumeInterrupted(), 2500);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") downloads.resumeInterrupted();
  });
  return downloads;
}
