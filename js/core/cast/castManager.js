import { isTvBrowser } from "../diagnostics/liteMode.js";
import { playingMetadata } from "./playingMetadata.js";
import { addTrail, noteError } from "../diagnostics/remoteLog.js";
import { requestTvFullscreen, showFullscreenConfirmation } from "./castFullscreen.js";

// Cast / Screen-Mirroring client manager (Netflix / YouTube style).
// Phone acts as controller; TV or Laptop acts as receiver.

const DEVICE_ID_KEY = "nuvioCastDeviceIdV1";
const DEVICE_NAME_KEY = "nuvioCastDeviceNameV1";
const TV_CODE_KEY = "nuvioCastTvCodeV1";
// Remembered so nobody has to repeat the pairing: a device that was set up as a
// TV turns itself on again, and a phone reconnects to the last TV by itself.
const ROLE_KEY = "nuvioCastRoleV1";
const LAST_TV_KEY = "nuvioCastLastTvV1";
const ALIAS_KEY = "nuvioCastTvNamesV1";
// B373: a phone that was using a TV this recently goes back to it by itself.
const RESUME_TV_MS = 12 * 60 * 60 * 1000;
const TV_OFF_SESSION_KEY = "nuvioCastTvOffSessionV1";

// The phone side: once paired it stays paired, on every visit, until the person
// disconnects by hand. That choice is kept (not just for this visit) until they
// connect again by hand. (A new key: old per-visit values must not count.)
const CTRL_OFF_KEY = "nuvioCastCtrlOffV2";

function ctrlTurnedOffThisSession() {
  try {
    return globalThis.localStorage?.getItem(CTRL_OFF_KEY) === "1";
  } catch {
    return false;
  }
}

function setCtrlOff(on) {
  try {
    if (on) globalThis.localStorage?.setItem(CTRL_OFF_KEY, "1");
    else globalThis.localStorage?.removeItem(CTRL_OFF_KEY);
  } catch {}
}

function tvTurnedOffThisSession() {
  try {
    return globalThis.sessionStorage?.getItem(TV_OFF_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function lsGet(key) {
  try {
    return globalThis.localStorage?.getItem(key) || "";
  } catch {
    return "";
  }
}

function lsSet(key, value) {
  try {
    if (value) globalThis.localStorage?.setItem(key, value);
    else globalThis.localStorage?.removeItem(key);
  } catch {}
}

function readAliases() {
  try {
    return JSON.parse(lsGet(ALIAS_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

// B370: the name chosen on this phone shows at once, even while the TV still says
// the old one (asleep, or an older page). A newer name from the TV wins.
function withAliases(snapshot) {
  const aliases = readAliases();
  const named = (code, name) => {
    const alias = aliases[code];
    if (!alias) return name;
    return !name || name === `TV ${code}` || alias.was.includes(name) ? alias.name : name;
  };
  snapshot.devices = snapshot.devices.map((d) => ({ ...d, name: named(d.code, d.name) }));
  if (snapshot.mode === "ctrl") snapshot.peerName = named(snapshot.code, snapshot.peerName);
  return snapshot;
}

function readLastTv() {
  try {
    const parsed = JSON.parse(lsGet(LAST_TV_KEY) || "null");
    return parsed?.code ? parsed : null;
  } catch {
    return null;
  }
}

function saveLastTv(code, name, deviceId) {
  if (!code) return;
  const before = readLastTv();
  const id = deviceId || (before?.code === code ? before.deviceId : "") || "";
  lsSet(LAST_TV_KEY, JSON.stringify({ code, name: name || "", deviceId: id, at: Date.now() }));
}

function recentTv(devices, last) {
  if (!last || Date.now() - (last.at || 0) > RESUME_TV_MS) return null;
  return (
    devices.find((d) => last.deviceId && d.deviceId === last.deviceId) ||
    devices.find((d) => d.code === last.code) ||
    null
  );
}

const listeners = new Set();
let returningToTv = false;

// B388: the iPhone reloads the page after some time in the background. Go back
// to the last TV right away, without waiting for the account lookup, and try for
// a few seconds while the network wakes up.
async function backToLastTv() {
  if (returningToTv) return true;
  const last = readLastTv();
  if (ctrlTurnedOffThisSession() || !last || Date.now() - (last.at || 0) > RESUME_TV_MS)
    return false;
  returningToTv = true;
  try {
    for (let i = 0; i < 8 && !state.mode && !ctrlTurnedOffThisSession(); i += 1) {
      await CastManager.refreshDevices();
      const mine = recentTv(state.devices, last);
      if (mine && !state.mode) {
        addTrail("controle-volta", "voltou para a última TV");
        await CastManager.connectToTv(mine.code, mine.name || last.name || "", {
          auto: true,
          syncOnly: true
        });
        return true;
      }
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    addTrail("controle-volta", "última TV não apareceu");
    return Boolean(state.mode);
  } finally {
    returningToTv = false;
  }
}

function randomId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function getOrCreateDeviceId() {
  try {
    let id = globalThis.localStorage?.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = randomId();
      globalThis.localStorage?.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return randomId();
  }
}

function isMobileBrowser() {
  const ua = String(globalThis.navigator?.userAgent || "");
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

// B393: a phone is only a remote, it never becomes the screen that plays.
// Tablets (iPad, Android without "Mobile") and computers may.
export function isPhoneBrowser(win = globalThis) {
  if (isTvBrowser(win)) return false;
  const ua = String(win.navigator?.userAgent || "");
  if (/iPhone|iPod|Windows Phone/i.test(ua) || (/Android/i.test(ua) && /Mobile/i.test(ua)))
    return true;
  // "Versão para computador" on a phone hides it from the user agent.
  const side = Math.min(Number(win.screen?.width) || 0, Number(win.screen?.height) || 0);
  return Number(win.navigator?.maxTouchPoints) > 1 && side > 0 && side < 600;
}

export function getCastDeviceName() {
  try {
    const saved = globalThis.localStorage?.getItem(DEVICE_NAME_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {}
  return isMobileBrowser() ? "Celular" : "TV / Laptop";
}

export function setCastDeviceName(name) {
  const clean = String(name || "")
    .trim()
    .slice(0, 40);
  if (!clean) return;
  try {
    globalThis.localStorage?.setItem(DEVICE_NAME_KEY, clean);
  } catch {}
}

function normalizeCode(code) {
  return String(code || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
}

function sanitizePlayerParams(params = {}) {
  const safeCandidates = Array.isArray(params.streamCandidates)
    ? params.streamCandidates.slice(0, 12).map((c) => ({
        id: c.id || null,
        url: c.url || c.externalUrl || null,
        headers: c.headers || null,
        title: c.title || "",
        name: c.name || "",
        addonName: c.addonName || "",
        quality: c.quality || ""
      }))
    : [];
  // B341: the first 60 of a long series did not reach the episode being watched.
  const current = Array.isArray(params.episodes)
    ? params.episodes.findIndex((ep) => ep?.id && ep.id === params.videoId)
    : -1;
  const from = Math.max(0, current - 10);
  const safeEpisodes = Array.isArray(params.episodes)
    ? params.episodes.slice(from, from + 60).map((ep) => ({
        id: ep.id || null,
        season: ep.season ?? null,
        episode: ep.episode ?? null,
        title: ep.title || ep.name || "",
        overview: ep.overview || "",
        thumbnail: ep.thumbnail || ep.still || null,
        released: ep.released || null
      }))
    : null;

  return {
    streamUrl: params.streamUrl || null,
    streamHeaders: params.streamHeaders || null,
    itemId: params.itemId || null,
    itemType: params.itemType || "movie",
    imdbId: params.imdbId || null,
    tmdbId: params.tmdbId || null,
    traktId: params.traktId || null,
    contentLanguage: params.contentLanguage || null,
    videoId: params.videoId || null,
    // The receiver switches to the phone's profile, so nobody picks one there.
    castProfileId: currentProfileId() || null,
    resumePositionMs: Number(params.resumePositionMs || 0) || 0,
    resumeProgressPercent: params.resumeProgressPercent ?? null,
    resumeDurationMs: Number(params.resumeDurationMs || 0) || 0,
    startFromBeginning: Boolean(params.startFromBeginning),
    episodeLabel: params.episodeLabel || null,
    playerTitle: params.playerTitle || "Sem título",
    playerSubtitle: params.playerSubtitle || "",
    playerEpisodeTitle: params.playerEpisodeTitle || "",
    playerReleaseYear: params.playerReleaseYear || "",
    playerBackdropUrl: params.playerBackdropUrl || null,
    playerLogoUrl: params.playerLogoUrl || null,
    season: params.season ?? null,
    episode: params.episode ?? null,
    episodes: safeEpisodes,
    streamCandidates: safeCandidates,
    selectedStreamIndex: Number.isInteger(params.selectedStreamIndex)
      ? params.selectedStreamIndex
      : 0
  };
}

let lastStreamRoute = null;
let autoStarted = false;
let getProfileIdRef = null;
let adoptProfileRef = null;

function currentProfileId() {
  try {
    return String(getProfileIdRef?.() || "");
  } catch {
    return "";
  }
}

const state = {
  mode: null, // null | "tv" | "ctrl"
  code: null,
  deviceId: getOrCreateDeviceId(),
  peerName: "",
  connected: false,
  error: "",
  tvStarting: false,
  authRequired: false,
  fullscreenStatus: "",
  devices: [],
  now: null,
  playback: null,
  tvStreams: { requestId: "", streams: [], chips: [], done: false }
};

let eventSource = null;
let routerRef = null;
let fetchStreamsRef = null;
let audioApiRef = null;
let tvHeartbeatTimer = null;
let tvStateTimer = null;
let tvVideoBound = null;
let reconnectTimer = null;
let pendingPlayParams = null;
// B348: the server pings every 20 s; this much silence means the link is dead,
// even when the browser still calls it open (a phone back from a locked screen).
const STREAM_SILENCE_MS = 50 * 1000;
const DROP_GRACE_MS = 4000;
let streamWatchTimer = null;
let dropTimer = null;
let streamOpenedAt = 0;
let lastHeardAt = 0;
let lastTvRecoverAt = 0;

function clearDropTimer() {
  if (dropTimer) {
    clearTimeout(dropTimer);
    dropTimer = null;
  }
}

function emit() {
  const snapshot = withAliases({ ...state, devices: [...state.devices] });
  for (const listener of [...listeners]) {
    try {
      listener(snapshot);
    } catch (error) {
      console.warn("[cast] listener error", error);
    }
  }
}

// The account id is looked up once (it needs the signed-in session) and then
// kept, so the rest of the code can read it without waiting.
let accountIdFnRef = null;
let accountIdCache = "";

function getAccountId() {
  return accountIdCache;
}

async function refreshAccountId() {
  if (accountIdCache) return accountIdCache;
  try {
    const id = await accountIdFnRef?.();
    accountIdCache = String(id || "").trim();
  } catch {
    accountIdCache = "";
  }
  return accountIdCache;
}

async function apiPost(path, body, signal) {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    const error = new Error(
      response.status === 401
        ? "A sessão de acesso ao site expirou. Entre novamente para ativar o Modo TV."
        : data.error || `HTTP ${response.status}`
    );
    if (response.status === 401) error.code = "SITE_LOGIN_REQUIRED";
    error.status = response.status;
    throw error;
  }
  return data;
}

async function sendCastMessage(type, payload = {}, { retry = true } = {}) {
  const code = state.code;
  if (!code) return false;
  try {
    await apiPost("/api/cast/send", {
      code,
      fromDeviceId: state.deviceId,
      type,
      payload
    });
    return true;
  } catch (error) {
    console.warn("[cast] send failed", type, error);
    // The server forgot the TV (restart): the TV registers again at once, and the
    // phone repeats a tap that reached nobody.
    if (error?.status === 404 && state.code === code) {
      if (state.mode === "tv" && Date.now() - lastTvRecoverAt > 5000) {
        lastTvRecoverAt = Date.now();
        void CastManager.startTvMode();
      } else if (state.mode === "ctrl" && retry && (type === "cmd" || type === "play")) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        if (state.mode === "ctrl" && state.code === code) {
          return sendCastMessage(type, payload, { retry: false });
        }
      }
    }
    return false;
  }
}

// What the TV shows right now: the same skip button and next-episode card, at the same moment.
function previousEpisodeOf(screen) {
  try {
    const list = Array.isArray(screen.episodes) ? screen.episodes : [];
    const current = screen.resolveCurrentEpisodeEntry?.();
    const at = current
      ? list.findIndex((e) => String(e?.id || "") === String(current.id || ""))
      : -1;
    if (at <= 0) return null;
    for (let i = at - 1; i >= 0; i -= 1) {
      const ep = list[i];
      if (ep?.id && !(Number(ep.season) === 0 && Number(current.season) > 0)) return ep;
    }
  } catch {}
  return null;
}

// The big lists (sounds, subtitles, speeds) travel only while the phone has them open.
let optionsUntil = 0;
let optionsKind = "";

// B377: add-ons return hundreds of files. The phone shows a few in Portuguese
// and English (another language only when neither exists), plus the one in use.
function shortSubtitleList(screen) {
  const groups = (screen.getSubtitleLanguageRailItems?.() || [])
    .filter((lang) => lang.key !== "__off__")
    .map((lang) => {
      const key = `${lang.key} ${lang.label || ""}`.toLowerCase();
      const rank = /^(pt|por|pob|pb\b)|portugu/.test(key)
        ? 0
        : /^en|english|ingl/.test(key)
          ? 1
          : 2;
      return { lang, rank, options: screen.getSubtitleOptionsForLanguage?.(lang.key) || [] };
    })
    .filter((group) => group.options.length)
    .sort((a, b) => a.rank - b.rank);
  const main = groups.some((group) => group.rank < 2);
  return groups
    .map(({ lang, rank, options }, position) => {
      const limit = rank === 0 ? 6 : rank === 1 ? 3 : !main && position < 3 ? 3 : 0;
      const kept = options.filter((opt, index) => index < limit || opt.selected);
      return { lang, options: kept };
    })
    .filter((group) => group.options.length);
}

function readSubtitleOptions(screen) {
  const out = [];
  try {
    const all = screen.collectSubtitleOptionItems?.() || [];
    const off = all.find((o) => o.sourceType === "off");
    if (off) {
      out.push({
        id: String(off.id),
        title: "Sem legenda",
        detail: "",
        section: "",
        selected: Boolean(off.selected)
      });
    }
    for (const { lang, options } of shortSubtitleList(screen)) {
      options.forEach((opt, index) => {
        // Add-on files are named by a number, which tells nobody anything.
        const detail = String(opt.secondary || "");
        const title = String(opt.title || lang.label || "Legenda");
        out.push({
          id: String(opt.id),
          title: title === String(lang.label || "") ? `Opção ${index + 1}` : title,
          detail: /^\d+$/.test(detail) ? "" : detail,
          section: String(lang.label || ""),
          selected: Boolean(opt.selected)
        });
      });
    }
  } catch {}
  return out;
}

const audioRowId = (row) => `${row.kind}:${row.index ?? row.key ?? ""}`;

function audioRowsOf(screen) {
  try {
    return (audioApiRef?.rows?.(screen) || []).filter((row) => row.kind !== "download");
  } catch {
    return [];
  }
}

function readLevelOptions(screen) {
  try {
    return (audioApiRef?.levels?.(screen) || []).map((row) => ({
      id: String(row.id),
      title: String(row.title || ""),
      detail: String(row.detail || ""),
      section: "",
      selected: Boolean(row.selected)
    }));
  } catch {
    return [];
  }
}

function readSkipState() {
  try {
    if (routerRef?.getCurrent?.() !== "player") return {};
    const screen = routerRef.getCurrentScreen?.();
    if (!screen) return {};
    const interval = screen.activeSkipInterval;
    let skip = "";
    if (interval && !screen.skipIntervalDismissed) {
      const type = String(interval.type || "").toLowerCase();
      if (["outro", "ed", "mixed-ed", "credits", "ending", "movie-credits"].includes(type))
        skip = "credits";
      else if (type === "recap") skip = "recap";
      else skip = "intro";
    }
    // Each piece on its own: one failing must never leave the phone loading forever.
    const safe = (fn, fallback) => {
      try {
        return fn() ?? fallback;
      } catch {
        return fallback;
      }
    };
    const next = safe(() => screen.resolveNextEpisodeInfo?.(), null);
    const wantOptions = Date.now() < optionsUntil;
    const audio = wantOptions
      ? safe(() => audioRowsOf(screen), []).map((row) => ({
          id: audioRowId(row),
          title: row.title,
          detail: row.detail,
          section: row.section || "",
          selected: Boolean(row.selected)
        }))
      : [];
    const speed = safe(() => Number(screen.getPlaybackSpeed?.() || 1), 1);
    return {
      skip,
      speed,
      ...safe(() => audioApiRef?.extras?.(screen, { wantOptions, kind: optionsKind }), {}),
      ...(wantOptions
        ? {
            audio,
            levels: safe(() => readLevelOptions(screen), []),
            subs: safe(() => readSubtitleOptions(screen), []),
            speeds: safe(() => screen.getPlaybackSpeedOptions?.(), [])
          }
        : {}),
      canNext: Boolean(next?.videoId && next.hasAired !== false),
      canPrev: safe(() => Boolean(previousEpisodeOf(screen)), false),
      nextCard: Boolean(screen.nextEpisodeCardTriggered && !screen.nextEpisodeLaunching)
    };
  } catch {
    return {};
  }
}

function readVideoPlaybackState() {
  const video = document.getElementById("videoPlayer");
  if (!video) return null;
  const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  const onPlayerScreen = routerRef?.getCurrent?.() === "player";
  const params = onPlayerScreen ? routerRef?.getCurrentScreen?.()?.params : null;
  const now = onPlayerScreen ? playingMetadata(params, state.now) : null;
  return {
    now,
    paused: Boolean(video.paused),
    ended: Boolean(video.ended),
    muted: Boolean(video.muted),
    volume: Number.isFinite(video.volume) ? video.volume : 1,
    currentTime,
    duration,
    buffering: video.readyState < 3 && !video.paused,
    ...readSkipState(),
    onPlayerScreen
  };
}

function pushTvPlaybackState() {
  if (state.mode !== "tv" || !state.code) return;
  const playback = readVideoPlaybackState();
  if (!playback) return;
  state.playback = playback;
  state.now = playback.now;
  void sendCastMessage("state", playback);
}

function unbindTvVideoListeners() {
  if (tvStateTimer) {
    clearInterval(tvStateTimer);
    tvStateTimer = null;
  }
  if (tvVideoBound) {
    const events = ["play", "pause", "seeked", "volumechange", "loadedmetadata", "ended"];
    events.forEach((ev) => tvVideoBound.removeEventListener(ev, pushTvPlaybackState));
    tvVideoBound = null;
  }
}

function bindTvVideoListeners() {
  unbindTvVideoListeners();
  const video = document.getElementById("videoPlayer");
  if (video) {
    const events = ["play", "pause", "seeked", "volumechange", "loadedmetadata", "ended"];
    events.forEach((ev) => video.addEventListener(ev, pushTvPlaybackState));
    tvVideoBound = video;
  }
  tvStateTimer = setInterval(pushTvPlaybackState, 1200);
}

function executeTvCommand(payload = {}) {
  const cmd = String(payload.cmd || "");
  if (cmd !== "options") addTrail("controle", `${cmd} ${payload.value ?? ""}`);
  const video = document.getElementById("videoPlayer");
  if (cmd === "stop") {
    globalThis.document?.querySelector?.("[data-cast-fullscreen-confirm]")?.remove();
    state.now = null;
    state.playback = null;
    if (routerRef?.getCurrent?.() === "player") {
      // back() so fechava os controles quando eles estavam abertos, e o filme
      // seguia tocando (B182).
      try {
        video?.pause?.();
        const screen = routerRef.getCurrentScreen?.();
        if (typeof screen?.navigateBackToStreamScreen === "function") {
          screen.navigateBackToStreamScreen({ forceDetail: true });
        } else {
          void routerRef.back();
        }
      } catch {}
    }
    emit();
    return;
  }
  if (!video) return;
  if (cmd === "fullscreen") {
    if (routerRef?.getCurrent && routerRef.getCurrent() !== "player") return;
    void requestTvFullscreen().then((success) => {
      if (success) {
        void sendCastMessage("fullscreen-result", { status: "active" });
      } else {
        showFullscreenConfirmation((confirmed) => {
          void sendCastMessage("fullscreen-result", {
            status: confirmed ? "active" : "unavailable"
          });
        });
        void sendCastMessage("fullscreen-result", { status: "confirm" });
      }
    });
    return;
  }

  // Play, pausa e saltos passam pelo player, para a tela e o filme nao
  // discordarem; fora do player nao se mexe no <video> escondido (B193).
  if (["toggle", "play", "pause", "seekDelta", "seekTo"].includes(cmd)) {
    if (routerRef?.getCurrent && routerRef.getCurrent() !== "player") return;
    const screen = routerRef?.getCurrentScreen?.();
    if (
      typeof screen?.togglePause === "function" &&
      typeof screen?.seekPlaybackSeconds === "function"
    ) {
      const paused = screen.getPlaybackControlPaused();
      if (cmd === "toggle" || (cmd === "play" && paused) || (cmd === "pause" && !paused)) {
        screen.togglePause();
      } else if (cmd === "seekDelta" || cmd === "seekTo") {
        const base = cmd === "seekDelta" ? Number(screen.getPlaybackCurrentSeconds()) || 0 : 0;
        const duration = Number(screen.getPlaybackDurationSeconds());
        const target = Math.max(0, base + Number(payload.value || 0));
        const seconds = duration > 0 ? Math.min(duration, target) : target;
        if (typeof screen.userSeekTo === "function") screen.userSeekTo(seconds);
        else screen.seekPlaybackSeconds(seconds);
      }
      pushTvPlaybackState();
      return;
    }
  }

  if (cmd === "toggle") {
    if (video.paused) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  } else if (cmd === "play") {
    void video.play().catch(() => {});
  } else if (cmd === "pause") {
    video.pause();
  } else if (cmd === "seekDelta") {
    const delta = Number(payload.value || 0);
    const maxTime =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
    video.currentTime = Math.max(0, Math.min(maxTime, (video.currentTime || 0) + delta));
  } else if (cmd === "seekTo") {
    const target = Number(payload.value || 0);
    const maxTime =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
    video.currentTime = Math.max(0, Math.min(maxTime, target));
  } else if (cmd === "skip") {
    try {
      routerRef?.getCurrentScreen?.()?.skipActiveInterval?.();
    } catch {}
  } else if (cmd === "nextEpisode") {
    try {
      void routerRef?.getCurrentScreen?.()?.playNextEpisode?.({ userInitiated: true });
    } catch {}
  } else if (cmd === "options") {
    optionsUntil = Date.now() + 60000;
    optionsKind = String(payload.value || "");
  } else if (cmd === "extra") {
    try {
      const screen = routerRef?.getCurrentScreen?.();
      if (routerRef?.getCurrent?.() === "player" && screen)
        audioApiRef?.runExtra?.(screen, payload.value);
    } catch {}
  } else if (cmd === "subtitle") {
    try {
      const screen = routerRef?.getCurrentScreen?.();
      const option = screen
        ?.collectSubtitleOptionItems?.()
        .find((o) => String(o.id) === String(payload.value));
      if (option?.sourceType === "off") {
        const offEntry = screen
          .getSubtitleEntries()
          .find((e) => e.off || e.id === "subtitle-off") || { id: "subtitle-off", trackIndex: -1 };
        screen.applySubtitleEntry(offEntry);
        screen.rememberSubtitleTrackSelection?.({
          sourceType: "off",
          languageKey: "__off__",
          entry: offEntry
        });
      } else if (option) {
        screen.selectSubtitleOption(option, { focusOptions: false });
      }
    } catch {}
  } else if (cmd === "speed") {
    try {
      void routerRef?.getCurrentScreen?.()?.applyPlaybackSpeed?.(Number(payload.value) || 1);
    } catch {}
  } else if (cmd === "audio") {
    try {
      const screen = routerRef?.getCurrentScreen?.();
      const row =
        screen && audioRowsOf(screen).find((r) => audioRowId(r) === String(payload.value));
      if (row) void audioApiRef?.choose?.(screen, row);
    } catch {}
  } else if (cmd === "soundLevel") {
    try {
      const screen = routerRef?.getCurrentScreen?.();
      if (screen) void audioApiRef?.chooseLevel?.(screen, String(payload.value || "off"));
    } catch {}
  } else if (cmd === "prevEpisode") {
    try {
      const screen = routerRef?.getCurrentScreen?.();
      const prev = screen && previousEpisodeOf(screen);
      if (prev) {
        // Alvo so desta chamada: se a troca nao acontecer, o "proximo" continua o mesmo.
        void screen.playNextEpisode({ userInitiated: true, targetVideoId: prev.id });
      }
    } catch {}
  } else if (cmd === "mute") {
    video.muted = !video.muted;
  } else if (cmd === "volume") {
    video.volume = Math.max(0, Math.min(1, Number(payload.value ?? 1)));
    if (video.volume > 0 && video.muted) video.muted = false;
  }
  setTimeout(pushTvPlaybackState, 80);
}

function handleTvIncomingEvent(msg) {
  if (!msg || state.mode !== "tv") return;
  const { type, payload } = msg;
  if (type === "rename") {
    setCastDeviceName(payload?.name);
    const name = getCastDeviceName();
    void apiPost("/api/cast/register", {
      code: state.code,
      deviceId: state.deviceId,
      name,
      accountId: getAccountId()
    }).catch(() => {});
    void sendCastMessage("welcome", { name });
    emit();
    return;
  }
  if (type === "hello") {
    state.peerName = String(payload?.from || "Celular");
    if (!payload?.syncOnly)
      void Promise.resolve(adoptProfileRef?.(payload?.profileId)).catch(() => {});
    const playback = readVideoPlaybackState();
    state.now = playback?.now || null;
    void sendCastMessage("welcome", {
      name: getCastDeviceName(),
      now: state.now,
      playback
    });
    emit();
    return;
  }
  if (type === "play" && payload?.streamUrl) {
    addTrail("controle", `abrir ${payload.playerTitle || ""}`);
    state.peerName = String(payload.from || state.peerName || "Celular");
    state.now = payload;
    emit();
    if (routerRef?.navigate) {
      void (async () => {
        // Same profile as the phone (settings, TorBox key) before the film opens.
        try {
          await adoptProfileRef?.(payload.castProfileId);
        } catch {}
        await routerRef.navigate(
          "player",
          // B341: the phone sends only part of the list; the TV loads the whole series.
          { ...payload, fromCast: true, nextEpisodeMetadataResolved: false },
          { replaceHistory: routerRef.getCurrent?.() === "player" }
        );
        setTimeout(() => {
          bindTvVideoListeners();
          pushTvPlaybackState();
        }, 400);
      })();
    }
    return;
  }
  if (type === "fetch-streams" && payload?.requestId && fetchStreamsRef) {
    void (async () => {
      try {
        await adoptProfileRef?.(payload.profileId);
      } catch {}
      try {
        await fetchStreamsRef(payload, (chunk) => {
          void sendCastMessage("streams-result", {
            requestId: payload.requestId,
            ...chunk
          });
        });
      } catch (error) {
        void sendCastMessage("streams-result", {
          requestId: payload.requestId,
          streams: [],
          chips: [],
          done: true,
          error: error?.message || "Falha ao buscar fontes na TV"
        });
      }
    })();
    return;
  }
  if (type === "cmd") {
    executeTvCommand(payload);
  }
}

function mergeTvStreamList(existing = [], incoming = []) {
  const seen = new Set();
  const out = [];
  for (const item of [...existing, ...incoming]) {
    if (!item || typeof item !== "object") continue;
    const key =
      String(item.id || "") || `${item.url || item.externalUrl || ""}|${item.addonName || ""}`;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function handleControllerIncomingEvent(msg) {
  if (!msg || state.mode !== "ctrl") return;
  const { type, payload } = msg;
  if (type === "welcome") {
    if (payload?.name) state.peerName = payload.name;
    if (Object.prototype.hasOwnProperty.call(payload || {}, "now")) state.now = payload.now || null;
    if (payload?.playback) state.playback = payload.playback;
    emit();
    return;
  }
  if (type === "fullscreen-result") {
    state.fullscreenStatus = String(payload?.status || "");
    emit();
    return;
  }
  if (type === "state") {
    state.playback = payload;
    if (Object.prototype.hasOwnProperty.call(payload || {}, "now")) state.now = payload.now || null;
    emit();
    return;
  }
  if (type === "streams-result" && payload?.requestId) {
    if (payload.requestId !== state.tvStreams.requestId) return;
    const nextStreams = Array.isArray(payload.streams)
      ? mergeTvStreamList(state.tvStreams.streams, payload.streams)
      : state.tvStreams.streams;
    const nextChips =
      Array.isArray(payload.chips) && payload.chips.length ? payload.chips : state.tvStreams.chips;
    state.tvStreams = {
      requestId: payload.requestId,
      streams: nextStreams,
      chips: nextChips,
      done: Boolean(payload.done) || state.tvStreams.done,
      error: payload.error || state.tvStreams.error || ""
    };
    emit();
    return;
  }
  if (type === "tv-offline") {
    noteError("tv-caiu", "A TV se desconectou");
    state.error = "A TV/Laptop foi desconectada.";
    closeConnectionOnly();
    emit();
  }
}

function closeConnectionOnly() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (tvHeartbeatTimer) {
    clearInterval(tvHeartbeatTimer);
    tvHeartbeatTimer = null;
  }
  unbindTvVideoListeners();
  clearDropTimer();
  if (streamWatchTimer) {
    clearInterval(streamWatchTimer);
    streamWatchTimer = null;
  }
  if (eventSource) {
    try {
      eventSource.close();
    } catch {}
    eventSource = null;
  }
  state.mode = null;
  state.code = null;
  state.peerName = "";
  state.connected = false;
  state.now = null;
  state.playback = null;
  state.fullscreenStatus = "";
  globalThis.document?.querySelector?.("[data-cast-fullscreen-confirm]")?.remove();
  state.tvStreams = { requestId: "", streams: [], chips: [], done: false };
  pendingPlayParams = null;
}

function openEventStream(code, role, { syncOnly = false } = {}) {
  if (eventSource) {
    try {
      eventSource.close();
    } catch {}
    eventSource = null;
  }
  const url = `/api/cast/events?code=${encodeURIComponent(code)}&role=${encodeURIComponent(role)}&deviceId=${encodeURIComponent(state.deviceId)}`;
  const es = new EventSource(url);
  eventSource = es;
  streamOpenedAt = Date.now();
  lastHeardAt = streamOpenedAt;
  if (streamWatchTimer) clearInterval(streamWatchTimer);
  streamWatchTimer = setInterval(() => {
    if (eventSource !== es || globalThis.document?.hidden) return;
    if (Date.now() - lastHeardAt > STREAM_SILENCE_MS) {
      addTrail("controle-conexao", "silêncio, reconectando");
      openEventStream(code, role, { syncOnly: true });
    }
  }, 10000);

  es.addEventListener("ping", () => {
    lastHeardAt = Date.now();
  });

  es.addEventListener("connected", (ev) => {
    if (eventSource !== es) return;
    lastHeardAt = Date.now();
    clearDropTimer();
    let info = {};
    try {
      info = JSON.parse(ev.data || "{}");
    } catch {}
    state.connected = true;
    state.error = "";
    if (role === "ctrl") {
      if (info.tvName) state.peerName = info.tvName;
      const known = state.devices.find((d) => d.code === state.code);
      saveLastTv(state.code, state.peerName, known?.deviceId);
      if (info.lastPlay) state.now = info.lastPlay;
      if (info.lastState) state.playback = info.lastState;
      void sendCastMessage(
        "hello",
        syncOnly
          ? { from: getCastDeviceName(), syncOnly: true }
          : { from: getCastDeviceName(), profileId: currentProfileId() }
      );
      if (pendingPlayParams) {
        const toPlay = pendingPlayParams;
        pendingPlayParams = null;
        void CastManager.playOnTv(toPlay);
      }
    } else if (role === "tv") {
      bindTvVideoListeners();
    }
    emit();
  });

  es.addEventListener("cast", (ev) => {
    if (eventSource !== es) return;
    lastHeardAt = Date.now();
    let msg = null;
    try {
      msg = JSON.parse(ev.data || "null");
    } catch {}
    if (!msg) return;
    if (role === "tv") handleTvIncomingEvent(msg);
    else handleControllerIncomingEvent(msg);
  });

  es.onerror = () => {
    if (eventSource !== es) return;
    // A blink that heals by itself is not shown as a disconnection.
    if (!dropTimer) {
      dropTimer = setTimeout(() => {
        dropTimer = null;
        if (!eventSource || eventSource.readyState === 1) return;
        state.connected = false;
        addTrail("controle-conexao", "caiu");
        emit();
      }, DROP_GRACE_MS);
    }
    if (role === "ctrl" && state.mode === "ctrl" && state.code === code && es.readyState === 2) {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        if (state.mode === "ctrl" && state.code === code && eventSource === es)
          openEventStream(code, "ctrl", { syncOnly: true });
      }, 3000);
    }
    if (role === "tv" && state.mode === "tv") {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        if (state.mode === "tv") void CastManager.startTvMode(getCastDeviceName());
      }, 2500);
    }
  };
}

export const CastManager = {
  init({
    Router,
    getProfileId,
    adoptProfile,
    fetchStreams,
    getAccountId: accountFn,
    audioApi
  } = {}) {
    if (audioApi) audioApiRef = audioApi;
    if (accountFn) accountIdFnRef = accountFn;
    if (Router) routerRef = Router;
    if (getProfileId) getProfileIdRef = getProfileId;
    if (adoptProfile) adoptProfileRef = adoptProfile;
    if (fetchStreams) fetchStreamsRef = fetchStreams;
  },

  getTvStreams() {
    return state.tvStreams;
  },

  clearTvStreams() {
    state.tvStreams = { requestId: "", streams: [], chips: [], done: false };
    emit();
  },

  async requestTvStreams(params = {}) {
    if (state.mode !== "ctrl" || !state.code) return "";
    const requestId = randomId();
    state.tvStreams = { requestId, streams: [], chips: [], done: false, error: "" };
    emit();
    const ok = await sendCastMessage("fetch-streams", {
      requestId,
      itemType: params.itemType || "movie",
      itemId: params.itemId || null,
      videoId: params.videoId || params.itemId || null,
      season: params.season ?? null,
      episode: params.episode ?? null,
      forceRefresh: Boolean(params.forceRefresh),
      profileId: getProfileIdRef?.() ?? null
    });
    return ok ? requestId : "";
  },

  // A computer or TV is a receiver unless it was turned off by hand.
  isTvDevice() {
    if (isTvBrowser()) return true;
    if (isPhoneBrowser()) return false;
    const saved = lsGet(ROLE_KEY);
    return saved === "tv" || (saved !== "ctrl" && !isMobileBrowser());
  },

  getRouter() {
    return routerRef;
  },

  getState() {
    return withAliases({ ...state, devices: [...state.devices] });
  },

  subscribe(listener) {
    listeners.add(listener);
    listener(this.getState());
    return () => listeners.delete(listener);
  },

  // Called once at start. A device set up as TV turns itself on; a phone that
  // used a TV before connects to it as soon as it is online. No code, no taps.
  lastTv() {
    return readLastTv();
  },

  autoStart() {
    if (autoStarted) return;
    autoStarted = true;
    // Computers and TVs are receivers by default; phones are remotes. A choice
    // made by hand ("off") is respected.
    // A computer is a receiver on every visit (an old "off" no longer sticks).
    const saved = lsGet(ROLE_KEY);
    // B382: a TV only receives; it has no "off".
    const onTv = isTvBrowser();
    const isTv = onTv || (!isPhoneBrowser() && (saved === "tv" || !isMobileBrowser()));
    const tick = async (attempt = 0) => {
      if (state.mode) return;
      if (!isTv && attempt === 0 && (await backToLastTv())) return;
      if (state.mode) return;
      if (!(await refreshAccountId()) && attempt < 40) {
        setTimeout(() => void tick(attempt + 1), 1500);
        return;
      }
      if (isTv) {
        if (onTv || !tvTurnedOffThisSession()) await CastManager.startTvMode();
        return;
      }
      if (ctrlTurnedOffThisSession()) return;
      await CastManager.refreshDevices();
      const last = readLastTv();
      const online = state.devices.filter((d) => d.sameLan);
      // The TV used before, or the only one online.
      const mine = recentTv(state.devices, last);
      const dev =
        mine ||
        online.find((d) => last?.deviceId && d.deviceId === last.deviceId) ||
        online.find((d) => last && d.code === last.code) ||
        online[0] ||
        null;
      // Going back to it never changes the profile the TV is on.
      if (dev && !state.mode)
        await CastManager.connectToTv(dev.code, dev.name || last?.name || "", {
          auto: true,
          syncOnly: Boolean(mine)
        });
    };
    void tick();
    if (isTv) {
      // Whatever dropped it (sleep, server restart, a failed start), it comes back by itself.
      setInterval(() => {
        if (!state.mode && (onTv || !tvTurnedOffThisSession())) void tick(40);
      }, 20000);
    }
    if (!isTv) {
      let lostTicks = 0;
      setInterval(() => {
        if (globalThis.document?.hidden) return;
        if (!state.mode) {
          void tick(40);
          return;
        }
        // Paired but the link is down for a while (the TV came back with another
        // code, or the server restarted): look the TV up again and rejoin it.
        if (state.mode === "ctrl" && !state.connected) lostTicks += 1;
        else lostTicks = 0;
        if (lostTicks >= 2 && !ctrlTurnedOffThisSession()) {
          lostTicks = 0;
          void (async () => {
            await CastManager.refreshDevices();
            const last = readLastTv();
            const online = state.devices.filter((d) => d.sameLan);
            const dev =
              recentTv(state.devices, last) ||
              online.find((d) => last?.deviceId && d.deviceId === last.deviceId) ||
              online.find((d) => last && d.code === last.code) ||
              online.find((d) => last?.name && d.name === last.name) ||
              null;
            if (dev && state.mode === "ctrl" && !state.connected)
              await CastManager.connectToTv(dev.code, dev.name || last?.name || "", {
                auto: true,
                syncOnly: true
              });
          })();
        }
      }, 15000);
      const resyncOnReturn = () => {
        if (globalThis.document?.hidden) return;
        if (!state.mode)
          void backToLastTv().then((found) => {
            if (!found) void tick(40);
          });
        else if (state.mode === "ctrl" && state.code) {
          // Always a fresh link: after a locked screen the old one can look open
          // and be dead. Both events fire together, so only once.
          if (Date.now() - streamOpenedAt > 2000) {
            openEventStream(state.code, "ctrl", { syncOnly: true });
          }
        }
      };
      globalThis.document?.addEventListener?.("visibilitychange", resyncOnReturn);
      globalThis.addEventListener?.("pageshow", resyncOnReturn);
    }
  },

  // Shows the effect of a tap right away; the TV's next report corrects it.
  patchPlayback(patch) {
    if (state.mode !== "ctrl" || !state.playback) return;
    state.playback = { ...state.playback, ...patch };
    emit();
  },

  rememberStreamRoute(params, open) {
    lastStreamRoute = { params: { ...params }, open };
  },

  // Reopens the source list of the film now on the TV, starting where it is.
  openSourcePicker(positionSec = 0) {
    const ms = Math.max(0, Math.floor(Number(positionSec) || 0) * 1000);
    const extra = {
      manualSelection: true,
      fromCastPicker: true,
      resumePositionMs: ms,
      startFromBeginning: false
    };
    if (lastStreamRoute) {
      lastStreamRoute.open({ ...lastStreamRoute.params, ...extra });
      return true;
    }
    // This phone never opened the source list (the film was already on the TV,
    // or the phone reconnected): rebuild the route from what is playing.
    const now = state.now;
    if (!now?.itemId || !routerRef?.navigate) return false;
    void routerRef.navigate("stream", {
      itemId: now.itemId,
      itemType: now.itemType || "movie",
      imdbId: now.imdbId || null,
      tmdbId: now.tmdbId || null,
      traktId: now.traktId || null,
      contentLanguage: now.contentLanguage || null,
      videoId: now.videoId || now.itemId,
      season: now.season ?? null,
      episode: now.episode ?? null,
      episodeTitle: now.playerEpisodeTitle || "",
      episodes: Array.isArray(now.episodes) ? now.episodes : [],
      itemTitle: now.playerTitle || "",
      year: now.playerReleaseYear || "",
      backdrop: now.playerBackdropUrl || null,
      logo: now.playerLogoUrl || null,
      returnToDetail: false,
      ...extra
    });
    return true;
  },

  async requestTvFullscreen() {
    if (state.mode !== "ctrl" || !state.code) return false;
    state.fullscreenStatus = "requesting";
    emit();
    const sent = await sendCastMessage("cmd", { cmd: "fullscreen" });
    if (!sent) {
      state.fullscreenStatus = "send_failed";
      emit();
    } else {
      setTimeout(() => {
        if (state.mode === "ctrl" && state.fullscreenStatus === "requesting") {
          state.fullscreenStatus = "timeout";
          emit();
        }
      }, 10000);
    }
    return sent;
  },

  isControllerActive() {
    return state.mode === "ctrl" && Boolean(state.code);
  },

  isTvActive() {
    return state.mode === "tv" && Boolean(state.code);
  },

  async refreshDevices() {
    try {
      await refreshAccountId();
      const accountId = encodeURIComponent(getAccountId());
      const exclude = encodeURIComponent(state.deviceId);
      const res = await fetch(
        `/api/cast/devices?accountId=${accountId}&excludeDeviceId=${exclude}`,
        {
          cache: "no-store"
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.devices)) {
        state.devices = data.devices;
        emit();
      }
    } catch {}
    return state.devices;
  },

  async startTvMode(customName) {
    if (isPhoneBrowser()) return null;
    if (state.tvStarting) return null;
    state.tvStarting = true;
    state.error = "";
    state.authRequired = false;
    emit();
    try {
      globalThis.sessionStorage?.removeItem(TV_OFF_SESSION_KEY);
    } catch {}
    if (customName) setCastDeviceName(customName);
    const prevCode = (() => {
      try {
        return globalThis.localStorage?.getItem(TV_CODE_KEY) || "";
      } catch {
        return "";
      }
    })();

    closeConnectionOnly();
    state.error = "";
    try {
      await Promise.race([refreshAccountId(), new Promise((resolve) => setTimeout(resolve, 1500))]);
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timeout = setTimeout(() => controller?.abort(), 10000);
      let res;
      try {
        res = await apiPost(
          "/api/cast/register",
          {
            code: prevCode,
            deviceId: state.deviceId,
            name: getCastDeviceName(),
            accountId: getAccountId()
          },
          controller?.signal
        );
      } finally {
        clearTimeout(timeout);
      }
      if (!res?.code) throw new Error("O servidor não retornou um código de pareamento.");
      state.mode = "tv";
      state.code = res.code;
      try {
        globalThis.localStorage?.setItem(TV_CODE_KEY, res.code);
      } catch {}
      lsSet(ROLE_KEY, "tv");
      openEventStream(res.code, "tv");
      tvHeartbeatTimer = setInterval(() => {
        if (state.mode !== "tv") return;
        void apiPost("/api/cast/register", {
          code: state.code,
          deviceId: state.deviceId,
          name: getCastDeviceName(),
          accountId: getAccountId()
        }).catch(() => {});
      }, 45 * 1000);
      emit();
      return res.code;
    } catch (error) {
      closeConnectionOnly();
      state.authRequired = error?.code === "SITE_LOGIN_REQUIRED";
      state.error =
        error?.name === "AbortError"
          ? "O servidor demorou para responder. Tente novamente."
          : error?.message || "Não foi possível ativar o Modo TV.";
      emit();
      return null;
    } finally {
      state.tvStarting = false;
      emit();
    }
  },

  async connectToTv(rawCode, tvName = "", { auto = false, syncOnly = false } = {}) {
    if (isTvBrowser()) return false;
    if (!auto) {
      setCtrlOff(false);
      // A phone that connects to a TV is a remote, whatever it was before.
      if (isMobileBrowser()) lsSet(ROLE_KEY, "ctrl");
    }
    const code = normalizeCode(rawCode);
    if (code.length < 4) {
      state.error = "Digite o código de 4 caracteres exibido na TV/Laptop.";
      emit();
      return false;
    }
    closeConnectionOnly();
    state.mode = "ctrl";
    state.code = code;
    state.peerName = tvName || `TV ${code}`;
    state.error = "";
    emit();

    try {
      const check = await fetch(
        `/api/cast/events?code=${encodeURIComponent(code)}&role=ctrl&deviceId=${encodeURIComponent(state.deviceId)}`,
        {
          method: "HEAD"
        }
      ).catch(() => null);
      // EventSource handles GET + 404 detection cleanly below
      void check;
      openEventStream(code, "ctrl", { syncOnly });
      return true;
    } catch (error) {
      state.error = error?.message || "Não foi possível conectar.";
      closeConnectionOnly();
      emit();
      return false;
    }
  },

  async disconnect() {
    const wasTv = state.mode === "tv";
    const oldCode = state.code;
    // Turned off by hand: stop doing it by itself until it is set up again.
    if (wasTv) {
      lsSet(ROLE_KEY, "tv");
      try {
        globalThis.sessionStorage?.setItem(TV_OFF_SESSION_KEY, "1");
      } catch {}
    } else if (state.mode === "ctrl") setCtrlOff(true);
    closeConnectionOnly();
    state.error = "";
    emit();
    if (wasTv && oldCode) {
      void apiPost("/api/cast/unregister", { code: oldCode, deviceId: state.deviceId }).catch(
        () => {}
      );
    }
  },

  async playOnTv(playerParams) {
    if (state.mode !== "ctrl" || !state.code) {
      pendingPlayParams = sanitizePlayerParams(playerParams);
      return false;
    }
    const clean = sanitizePlayerParams(playerParams);
    if (!clean.streamUrl) return false;
    state.now = clean;
    state.playback = {
      paused: false,
      currentTime: (clean.resumePositionMs || 0) / 1000,
      duration: (clean.resumeDurationMs || 0) / 1000,
      muted: false,
      volume: 1
    };
    emit();
    return sendCastMessage("play", {
      ...clean,
      from: getCastDeviceName()
    });
  },

  // B363: a TV keeps its own name, so every phone sees the new one.
  async renameTv(code, name) {
    const clean = String(name || "")
      .trim()
      .slice(0, 40);
    if (!clean || !code) return false;
    const aliases = readAliases();
    const before = aliases[code];
    const real =
      state.devices.find((d) => d.code === code)?.name ||
      (state.code === code ? state.peerName : "");
    aliases[code] = {
      name: clean,
      was: [...new Set([...(before?.was || []), before?.name, real].filter(Boolean))].slice(-8)
    };
    lsSet(ALIAS_KEY, JSON.stringify(aliases));
    emit();
    try {
      await apiPost("/api/cast/send", {
        code,
        fromDeviceId: state.deviceId,
        type: "rename",
        payload: { name: clean }
      });
    } catch (error) {
      console.warn("[cast] rename failed", error);
    }
    return true;
  },

  renameSelf(name) {
    setCastDeviceName(name);
    if (state.mode === "tv") {
      void CastManager.startTvMode(getCastDeviceName());
    } else if (state.mode === "ctrl") {
      void sendCastMessage("hello", { from: getCastDeviceName(), syncOnly: true });
    }
    emit();
  },

  async sendCommand(cmd, value) {
    if (state.mode !== "ctrl" || !state.code) return false;
    if (cmd !== "options") addTrail("enviado-para-tv", `${cmd} ${value ?? ""}`);
    if (cmd === "stop") {
      state.now = null;
      state.playback = null;
      emit();
    }
    return sendCastMessage("cmd", { cmd, value });
  }
};
