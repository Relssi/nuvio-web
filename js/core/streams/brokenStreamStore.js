// Sources that failed to play are hidden from the source lists (B60). Kept in
// this browser for 3 days, because links and servers often come back. A source
// that plays again is forgotten, and a list is never emptied: when every
// source of a title failed, all of them are shown again.

import { isSmartPlayOn, setSmartPlayTitle } from "./smartPlay.js";
import { isElfHostedUrl } from "../network/browserProxy.js";

const STORAGE_KEY = "nuvioBrokenStreams";
// Play automático (B196, em teste): a falha vale só para o filme ou episódio
// aberto, e a fonte só some depois de falhar duas vezes nele.
const SCOPED_KEY = "nuvioBrokenStreamsPorTitulo";
const STRIKE_GAP_MS = 20 * 1000;
let scope = "";

function scopeOf(params = {}) {
  const id = params?.videoId || params?.itemId || "";
  return id ? [id, params?.season ?? "", params?.episode ?? ""].join("/") : "";
}

export function setBrokenStreamScope(params = {}) {
  const next = scopeOf(params);
  if (!next) return;
  setSmartPlayTitle(params);
  scope = next;
}

function loadScoped(now = Date.now()) {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(SCOPED_KEY) || "{}");
    return Object.fromEntries(
      Object.entries(raw || {}).filter(([, entry]) => now - Number(entry?.at) < MAX_AGE_MS)
    );
  } catch (_) {
    return {};
  }
}

function saveScoped(entries) {
  try {
    const list = Object.entries(entries)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, MAX_ENTRIES);
    globalThis.localStorage?.setItem(SCOPED_KEY, JSON.stringify(Object.fromEntries(list)));
  } catch (_) {
    // Private mode or full storage: nothing is remembered.
  }
}
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 400;

function load(now = Date.now()) {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || "{}");
    return Object.fromEntries(
      Object.entries(raw || {}).filter(([, at]) => now - Number(at) < MAX_AGE_MS)
    );
  } catch (_) {
    return {};
  }
}

function save(entries) {
  try {
    const list = Object.entries(entries)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_ENTRIES);
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(list)));
  } catch (_) {
    // Private mode or full storage: nothing is remembered.
  }
}

// A torrent file is the same whatever addon listed it. A direct link changes
// its address often, so it is known by the addon and the file's name.
export function brokenStreamKey(stream = {}) {
  const raw = stream?.raw || {};
  const hash = String(
    stream?.infoHash ||
      stream?.clientResolve?.infoHash ||
      raw.infoHash ||
      raw.clientResolve?.infoHash ||
      ""
  )
    .trim()
    .toLowerCase();
  if (hash) return `${hash}:${stream?.fileIdx ?? raw.fileIdx ?? "*"}`;
  const name =
    stream?.behaviorHints?.filename ||
    raw.behaviorHints?.filename ||
    [raw.name, raw.title, raw.description].filter(Boolean).join("|");
  if (!name) return "";
  return `${stream?.addonName || raw.addonName || ""}|${name}`;
}

// sure: the answer leaves no doubt (not found, a fake video), so there is no
// second chance.
export function markBrokenStream(stream, { sure = false } = {}) {
  // Without internet every source "fails": remember nothing then.
  if (globalThis.navigator?.onLine === false) return;
  // A public ElfHosted link can fail because it was requested from another
  // connection or expired. A freshly requested copy may work immediately.
  if (isElfHostedUrl(stream?.url) || isElfHostedUrl(stream?.raw?.url)) return;
  const key = brokenStreamKey(stream);
  if (!key) return;
  if (isSmartPlayOn()) {
    const entries = loadScoped();
    const id = `${scope}#${key}`;
    const before = entries[id];
    const now = Date.now();
    // Several reports of the same failed try count once.
    if (!sure && before && now - before.at < STRIKE_GAP_MS) return;
    const strikes = Math.max((before?.strikes || 0) + 1, sure ? 2 : 0);
    saveScoped({ ...entries, [id]: { at: now, strikes } });
    return;
  }
  save({ ...load(), [key]: Date.now() });
}

export function forgetBrokenStream(stream) {
  const key = brokenStreamKey(stream);
  if (isSmartPlayOn()) {
    const scoped = loadScoped();
    if (key && scoped[`${scope}#${key}`]) {
      delete scoped[`${scope}#${key}`];
      saveScoped(scoped);
    }
    return;
  }
  const entries = load();
  if (key && entries[key]) {
    delete entries[key];
    save(entries);
  }
}

// scopeParams: the episode these sources belong to, when it is not the one
// that is open (the next episode is searched while the previous one plays).
export function hideBrokenStreams(streams = [], scopeParams = null) {
  const listScope = (scopeParams && scopeOf(scopeParams)) || scope;
  const smart = isSmartPlayOn();
  const entries = smart ? loadScoped() : load();
  const working = streams.filter((stream) => {
    const key = brokenStreamKey(stream);
    return smart ? !(entries[`${listScope}#${key}`]?.strikes >= 2) : !entries[key];
  });
  return working.length ? working : streams;
}

export function clearBrokenStreamsForScope(scopeParams = null, streams = []) {
  const targetScope = (scopeParams && scopeOf(scopeParams)) || scope;
  const scoped = loadScoped();
  let scopedChanged = false;
  for (const entryKey of Object.keys(scoped)) {
    if (entryKey.startsWith(`${targetScope}#`)) {
      delete scoped[entryKey];
      scopedChanged = true;
    }
  }
  if (scopedChanged) saveScoped(scoped);

  if (Array.isArray(streams) && streams.length) {
    const entries = load();
    let legacyChanged = false;
    for (const stream of streams) {
      const key = brokenStreamKey(stream);
      if (key && entries[key]) {
        delete entries[key];
        legacyChanged = true;
      }
    }
    if (legacyChanged) save(entries);
  }
}

const EPOCH_KEY = "nuvioBrokenStreamsEpoch";
const EPOCH_VERSION = "3";
function resetPreFixBrokenStreamsOnce() {
  try {
    const storage = globalThis.localStorage;
    if (!storage || storage.getItem(EPOCH_KEY) === EPOCH_VERSION) return;
    const hadOld = Boolean(storage.getItem(SCOPED_KEY) || storage.getItem(STORAGE_KEY));
    if (hadOld) {
      storage.removeItem(SCOPED_KEY);
      storage.removeItem(STORAGE_KEY);
    }
    storage.setItem(EPOCH_KEY, EPOCH_VERSION);
  } catch (_) {
    // Unavailable storage.
  }
}
resetPreFixBrokenStreamsOnce();
