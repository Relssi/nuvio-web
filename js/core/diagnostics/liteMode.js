// "Modo leve" (B337): a TV's browser has little memory and often a single video
// decoder, and its tab dies when the player does extra work (a second hidden
// video for the seek thumbnail, filters over the picture, sources tried in
// parallel, long buffers). Lite mode turns those extras off. It is on in a TV's
// browser, on a screen a phone is controlling, and for a week on a device whose
// page has crashed.
const KEY = "vipLiteUntil";
const AFTER_CRASH_MS = 7 * 24 * 60 * 60 * 1000;

let controlled = () => false;

export function setRemoteControlledProbe(probe) {
  controlled = probe;
}

export function isTvBrowser(win = globalThis) {
  const ua = String(win.navigator?.userAgent || "");
  if (/SmartTV|SMART-TV|HbbTV|GoogleTV|Android TV|Web0S|Tizen|AFT[A-Z]|BRAVIA|\bTV\b|TCL/i.test(ua))
    return true;
  return Boolean(win.matchMedia?.("(hover: none) and (pointer: none)")?.matches);
}

export function rememberCrash(now = Date.now()) {
  try {
    globalThis.localStorage?.setItem(KEY, String(now + AFTER_CRASH_MS));
  } catch (_) {
    // Private mode.
  }
}

export function isLiteMode(now = Date.now()) {
  try {
    if (isTvBrowser() || controlled()) return true;
    return Number(globalThis.localStorage?.getItem(KEY) || 0) > now;
  } catch (_) {
    return false;
  }
}
