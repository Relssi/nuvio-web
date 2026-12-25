// The detailed log sent to the server by itself (B338), so nobody has to copy
// and paste anything. One report per visit: the device, a trail of what happened
// (screens, taps of the phone remote, video events, errors) and periodic samples
// of memory and of the video. It is uploaded on an error, every minute while a
// film plays, and on the next visit when the page died without closing (a tab
// crash runs no code, so that is the only way to see one). Links, keys and
// e-mails are cut out before anything leaves the device.
import { cleanDetail, onProblem } from "./problemLog.js";
import { rememberCrash, isLiteMode } from "./liteMode.js";

const ALIVE_PREFIX = "vipLog:alive:";
const PENDING_KEY = "vipLog:pending";
const SESSION_KEY = "vipLog:session";
const DEVICE_KEY = "vipLog:device";
const MAX_TRAIL = 250;
const MAX_SAMPLES = 60;
const SAVE_MS = 4000;
const PLAY_UPLOAD_MS = 60000;
const ERROR_WAIT_MS = 8000;
const STALE_MS = 90000;
const HIDDEN_STALE_MS = 15 * 60 * 1000;

const trail = [];
const samples = [];
let report = null;
let providers = { route: () => "", cast: () => null, player: () => null };
let errorTimer = null;
let lastUpload = 0;
// Set on pagehide: the browser reports "hidden" after it, which must not undo it.
let closed = false;

export function scrub(value) {
  return cleanDetail(value).replace(/[^\s@"']+@[^\s@"']+\.[a-z]{2,}/gi, "e-mail");
}

export function addTrail(kind, detail = "", now = Date.now()) {
  trail.push({ t: now, k: String(kind).slice(0, 40), d: scrub(detail) });
  if (trail.length > MAX_TRAIL) trail.splice(0, trail.length - MAX_TRAIL);
}

export function noteError(kind, detail) {
  addTrail(kind, detail);
  if (!report) return;
  report.errors += 1;
  if (errorTimer) return;
  errorTimer = setTimeout(() => {
    errorTimer = null;
    void upload("erro");
  }, ERROR_WAIT_MS);
}

function read(storage, key) {
  try {
    return JSON.parse(storage?.getItem(key) || "null");
  } catch (_) {
    return null;
  }
}

function write(storage, key, value) {
  try {
    if (value == null) storage?.removeItem(key);
    else storage?.setItem(key, JSON.stringify(value));
  } catch (_) {
    // Storage full or blocked: the log must never break the app.
  }
}

export function videoSample(doc = globalThis.document) {
  const videos = Array.from(doc?.querySelectorAll?.("video") || []);
  const video = doc?.getElementById?.("videoPlayer") || videos[0];
  if (!video) return { videos: 0 };
  let ahead = 0;
  try {
    for (let i = 0; i < video.buffered.length; i += 1) {
      if (
        video.buffered.start(i) <= video.currentTime &&
        video.buffered.end(i) >= video.currentTime
      )
        ahead = video.buffered.end(i) - video.currentTime;
    }
  } catch (_) {
    // No buffered ranges yet.
  }
  const quality = video.getVideoPlaybackQuality?.();
  return {
    videos: videos.length,
    at: Math.round(video.currentTime || 0),
    of: Math.round(Number.isFinite(video.duration) ? video.duration : 0),
    size: `${video.videoWidth || 0}x${video.videoHeight || 0}`,
    ready: video.readyState,
    net: video.networkState,
    paused: Boolean(video.paused),
    bufferAhead: Math.round(ahead),
    dropped: quality?.droppedVideoFrames,
    frames: quality?.totalVideoFrames,
    error: video.error ? `${video.error.code} ${scrub(video.error.message || "")}` : undefined
  };
}

function sample() {
  const memory = globalThis.performance?.memory;
  const entry = {
    t: Date.now(),
    route: String(providers.route() || ""),
    hidden: Boolean(globalThis.document?.hidden),
    online: globalThis.navigator?.onLine !== false,
    heapMB: memory ? Math.round(memory.usedJSHeapSize / 1048576) : undefined,
    heapLimitMB: memory ? Math.round(memory.jsHeapSizeLimit / 1048576) : undefined,
    nodes: globalThis.document?.getElementsByTagName?.("*").length,
    cast: providers.cast() || undefined,
    video: videoSample()
  };
  samples.push(entry);
  if (samples.length > MAX_SAMPLES) samples.splice(0, samples.length - MAX_SAMPLES);
  return entry;
}

function snapshot(reason) {
  return { ...report, reason, sentAt: Date.now(), lite: isLiteMode(), trail, samples };
}

function save(clean = false) {
  if (!report) return;
  write(globalThis.localStorage, ALIVE_PREFIX + report.session, {
    ...report,
    at: Date.now(),
    clean: clean || closed,
    hidden: Boolean(globalThis.document?.hidden),
    trail: trail.slice(-80),
    samples: samples.slice(-12)
  });
}

async function send(body) {
  try {
    const response = await globalThis.fetch("/api/log", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    return response.ok;
  } catch (_) {
    return false;
  }
}

// What could not be sent (no internet, site login expired) waits for later.
function keepPending(body) {
  const list = read(globalThis.localStorage, PENDING_KEY) || [];
  const rest = list.filter((item) => item.session !== body.session || item.reason === "queda");
  write(globalThis.localStorage, PENDING_KEY, [...rest, body].slice(-4));
}

export async function flushPending() {
  const list = read(globalThis.localStorage, PENDING_KEY) || [];
  if (!list.length) return;
  const left = [];
  for (const body of list) if (!(await send(body))) left.push(body);
  write(globalThis.localStorage, PENDING_KEY, left.length ? left : null);
}

export async function upload(reason) {
  if (!report) return false;
  lastUpload = Date.now();
  sample();
  const body = snapshot(reason);
  const sent = await send(body);
  if (!sent) keepPending(JSON.parse(JSON.stringify(body)));
  return sent;
}

// Visits that stopped without saying goodbye. `previous` is this same tab's last
// visit (kept in sessionStorage), which covers the browser reloading it by itself.
export function findCrashes(storage, previous, now = Date.now()) {
  const found = [];
  const done = [];
  for (let i = 0; i < (storage?.length || 0); i += 1) {
    const key = storage.key(i);
    if (!key?.startsWith(ALIVE_PREFIX)) continue;
    const record = read(storage, key);
    if (!record || record.clean) {
      done.push(key);
      continue;
    }
    const age = now - Number(record.at || 0);
    const gone = record.session === previous || age > (record.hidden ? HIDDEN_STALE_MS : STALE_MS);
    if (!gone) continue;
    done.push(key);
    found.push(record);
  }
  done.forEach((key) => write(storage, key, null));
  return found;
}

function deviceId() {
  let id = read(globalThis.localStorage, DEVICE_KEY);
  if (!id) {
    id = Math.random().toString(36).slice(2, 10);
    write(globalThis.localStorage, DEVICE_KEY, id);
  }
  return id;
}

export function installRemoteLog({ route, cast, player, onConsole, build = "" } = {}) {
  const win = globalThis.window;
  if (report || !win?.addEventListener) return false;
  providers = {
    route: route || providers.route,
    cast: cast || providers.cast,
    player: player || providers.player
  };
  const previous = read(win.sessionStorage, SESSION_KEY);
  const now = Date.now();
  report = {
    session: `${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    device: deviceId(),
    startedAt: now,
    build,
    ua: String(win.navigator?.userAgent || "").slice(0, 300),
    screen: `${win.screen?.width}x${win.screen?.height} janela ${win.innerWidth}x${win.innerHeight}`,
    ramGB: win.navigator?.deviceMemory,
    cores: win.navigator?.hardwareConcurrency,
    errors: 0
  };
  write(win.sessionStorage, SESSION_KEY, report.session);

  for (const record of findCrashes(win.localStorage, previous)) {
    // A page closed in the background by the system is not a crash of the app.
    const crashed = !record.hidden;
    if (crashed) rememberCrash();
    keepPending({ ...record, reason: crashed ? "queda" : "fechada-em-segundo-plano" });
  }
  void flushPending();

  win.addEventListener("error", (event) => {
    if (event?.message)
      noteError("erro", `${event.message} ${event.error?.stack || ""}`.slice(0, 600));
  });
  win.addEventListener("unhandledrejection", (event) => {
    if (event?.reason?.name !== "AbortError")
      noteError("promessa", event?.reason?.stack || event?.reason);
  });
  for (const type of ["error", "stalled", "waiting", "playing", "seeking", "loadstart", "ended"]) {
    win.document.addEventListener(
      type,
      (event) => {
        const media = event.target;
        if (media?.tagName !== "VIDEO") return;
        if (type === "error")
          noteError("video-erro", `${media.error?.code} ${media.error?.message}`);
        else addTrail(`video-${type}`, `${media.id || "extra"} ${Math.round(media.currentTime)}s`);
      },
      true
    );
  }
  // Slow taps and freezes go in the trail; failures also send the report.
  onProblem((what, detail) => {
    // Script errors are already caught below, with their stack.
    if (what === "Erro no app") return;
    if (/erro|falh|não|travou/i.test(what)) noteError(what, detail);
    else addTrail(what, detail);
  });
  onConsole?.((level, message) => addTrail(`console-${level}`, message));
  win.addEventListener("online", () => void flushPending());
  win.addEventListener("pagehide", () => {
    closed = true;
    save(true);
  });
  win.addEventListener("pageshow", () => {
    closed = false;
    save(false);
  });
  win.document.addEventListener("visibilitychange", () => {
    addTrail("visibilidade", win.document.hidden ? "escondida" : "visível");
    save(false);
  });

  let lastRoute = "";
  let ticks = 0;
  sample();
  save();
  setInterval(() => {
    const current = String(providers.route() || "");
    if (current !== lastRoute) {
      lastRoute = current;
      addTrail("tela", current);
    }
    ticks += 1;
    if (ticks % 3 === 0) sample();
    save();
    if (current === "player" && Date.now() - lastUpload > PLAY_UPLOAD_MS) void upload("tocando");
  }, SAVE_MS);
  return true;
}
