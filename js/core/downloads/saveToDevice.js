// Getting a finished download out of the app and into the device (B400).
// Also cached for the offline page, so it imports nothing.

export function isAppleMobile(nav = globalThis.navigator) {
  const agent = String(nav?.userAgent || "");
  return (
    /iPhone|iPad|iPod/i.test(agent) ||
    (/Macintosh/i.test(agent) && Number(nav?.maxTouchPoints || 0) > 1)
  );
}

export function isInstalledApp(root = globalThis) {
  return (
    root.navigator?.standalone === true ||
    Boolean(root.matchMedia?.("(display-mode: standalone)")?.matches)
  );
}

// Safari copies the whole file into memory before it opens the share sheet
// (WebKit's ShareDataReader), so a film of some GB would close the app.
export const SHARE_LIMIT = 200 * 1024 * 1024;

export function canShareFile(file, nav = globalThis.navigator) {
  if (!isAppleMobile(nav) || !file || file.size > SHARE_LIMIT) return false;
  try {
    return Boolean(nav.share && nav.canShare?.({ files: [file] }));
  } catch (_) {
    return false;
  }
}

// Call it straight from the tap. False when the person closed the sheet.
export async function shareFile(file, nav = globalThis.navigator) {
  try {
    await nav.share({ files: [file] });
    return true;
  } catch (error) {
    if (error?.name === "AbortError") return false;
    throw error;
  }
}

// In the installed app a link opens a small browser inside it, where a film just
// keeps loading. This scheme (iOS 17+) opens the real Safari, which asks to
// download (B401).
export function safariAddress(url, root = globalThis) {
  const link = String(url || "");
  if (!isAppleMobile(root.navigator) || !isInstalledApp(root)) return link;
  return /^https:\/\//i.test(link) ? `x-safari-${link}` : link;
}

// FenixFlix answers a download with its own protection page (FenixShield), in the
// app and in Safari. The site respects it and points to another source (B403).
export function refusesDownload(source = {}, url = "") {
  const link = String(url || source?.url || "");
  return (
    /^https?:\/\/([^/]+\.)?fenixhub\.online(?:[:/]|$)/i.test(link) ||
    /fenix\s*flix/i.test(String(source?.addonName || ""))
  );
}

// VLC downloads the file into its own library, any format.
export function vlcAddress(url, name) {
  return `vlc-x-callback://x-callback-url/download?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(name)}`;
}

// The regular browser download. The browser goes on reading a big file for a
// while after the click, so the address stays valid for half an hour.
export function downloadFile(file, name) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30 * 60 * 1000);
}
