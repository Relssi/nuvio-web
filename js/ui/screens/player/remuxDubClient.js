import { logProblem } from "../../../core/diagnostics/problemLog.js";
export const REMUX_BASE_URL = "https://relssi-vipsclub.hf.space";

let lastWakeAt = 0;

export function wakeRemuxServer() {
  const now = Date.now();
  if (now - lastWakeAt < 4 * 60 * 1000) return;
  lastWakeAt = now;
  try {
    void globalThis
      .fetch?.(`${REMUX_BASE_URL}/gradio_api/remux/health`, { method: "GET" })
      .catch(() => {});
  } catch (_) {
    // Ignore wake failures.
  }
}

// Is the sync server up right now? A sleeping server answers without the
// headers the browser needs, so the request fails (B283).
export async function isRemuxServerUp(timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await globalThis.fetch(`${REMUX_BASE_URL}/gradio_api/remux/health`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal
    });
    const data = await response.json();
    return Boolean(data?.ok);
  } catch (_) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// Asks the sleeping server to wake and waits for it. Returns true once it
// answers, false when it did not in time or the caller gave up.
export async function waitForRemuxServer({
  maxMs = 75000,
  stepMs = 3000,
  onWaiting = null,
  cancelled = () => false
} = {}) {
  if (await isRemuxServerUp()) return true;
  onWaiting?.();
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    if (cancelled()) return false;
    await new Promise((resolve) => setTimeout(resolve, stepMs));
    if (cancelled()) return false;
    if (await isRemuxServerUp()) return true;
  }
  return false;
}

const RESTART_RETRY_MS = 6000;

// A dub from another cut of the movie comes in pieces (B310): the movie's stretches
// where the dub has the scene, each with its own delay. [] when there are none or
// they make no sense.
export function cleanDubPieces(list) {
  if (!Array.isArray(list) || !list.length || list.length > 32) return [];
  const pieces = [];
  for (const item of list) {
    const from = Number(item?.from);
    const to = Number(item?.to);
    const offset = Number(item?.offset);
    if (![from, to, offset].every(Number.isFinite) || from < 0 || to <= from) return [];
    pieces.push({ from, to, offset });
  }
  pieces.sort((a, b) => a.from - b.from);
  for (let i = 1; i < pieces.length; i += 1)
    if (pieces[i].from < pieces[i - 1].to - 0.01) return [];
  return pieces;
}

// Where the browser cannot listen to the sound (iPhone), the server compares
// the two soundtracks and answers with the delay (B204). Null: no answer.
export async function requestDubOffset(
  { mainUrl, dubUrl, mainDuration = 0, dubDuration = 0, mainTrack = 0, dubTrack = 0 } = {},
  { timeoutMs = 180000, retryMs = RESTART_RETRY_MS, stillWanted = () => true, job = "" } = {}
) {
  const main = String(mainUrl || "").trim();
  const dub = String(dubUrl || "").trim();
  if (!/^https?:\/\//i.test(main) || !/^https?:\/\//i.test(dub)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response = null;
    let data;
    for (let attempt = 0; ; attempt += 1) {
      response = await globalThis.fetch(`${REMUX_BASE_URL}/gradio_api/remux/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          main_url: main,
          dub_url: dub,
          main_duration: Number(mainDuration) || 0,
          dub_duration: Number(dubDuration) || 0,
          // Which audio track of each file (B304: the files themselves, not TorBox's HLS).
          main_track: Number(mainTrack) || 0,
          dub_track: Number(dubTrack) || 0,
          // The name this measuring can be stopped by (B309).
          job: String(job || "")
        }),
        signal: controller.signal
      });
      data = await response.json().catch(() => undefined);
      // B305: the free server restarting answers with a page instead of its
      // reply ("The string did not match the expected pattern" on iPhone).
      if (data !== undefined || attempt >= 1 || controller.signal.aborted) break;
      await new Promise((resolve) => setTimeout(resolve, retryMs));
    }
    if (data === undefined)
      throw new Error(`resposta que não é do servidor (http ${response.status})`);
    const offset = data?.offset == null ? NaN : Number(data.offset);
    const ratio = Number(data?.ratio);
    if (!data?.ok || !Number.isFinite(offset) || !(ratio > 0.9 && ratio < 1.1)) {
      // Which read took the time or failed (B304): "filme(hls) 2:00+30s 41.2s slow-source".
      const reads = data?.reads ? ` · leituras: ${data.reads}` : "";
      // A voice measured beside the one that is now playing (B308): its failure is not news.
      if (stillWanted())
        logProblem(
          "O servidor não achou a sincronia",
          `${data?.detail || `http ${response.status}`}${reads}`
        );
      return null;
    }
    const pieces = cleanDubPieces(data?.pieces);
    return {
      offset,
      ratio,
      seconds: Number(data?.seconds) || null,
      reads: typeof data?.reads === "string" ? data.reads : "",
      // Another cut (B310): the pieces, where the movie ends, and the map for the log.
      pieces,
      end: pieces.length ? Number(data?.end) || pieces[pieces.length - 1].to : 0,
      map: typeof data?.map === "string" ? data.map : ""
    };
  } catch (error) {
    logProblem(
      "O servidor de sincronia não respondeu",
      controller.signal.aborted ? "demorou demais" : error
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// A few seconds' look at a dub before the long measuring (B295). null: the
// server did not answer, which says nothing about the dub.
export async function requestDubCheck(
  { dubUrl, mainDuration = 0, dubTrack = 0, dubLanguage = "", mainUrl = "", mainTrack = 0 } = {},
  { timeoutMs = 30000 } = {}
) {
  const dub = String(dubUrl || "").trim();
  if (!/^https?:\/\//i.test(dub)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await globalThis.fetch(`${REMUX_BASE_URL}/gradio_api/remux/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dub_url: dub,
        main_duration: Number(mainDuration) || 0,
        dub_track: Number(dubTrack) || 0,
        dub_language: String(dubLanguage || ""),
        // The movie's file: the server says whether it can open it (B304).
        main_url: /^https?:\/\//i.test(String(mainUrl || "")) ? String(mainUrl) : "",
        main_track: Number(mainTrack) || 0
      }),
      signal: controller.signal
    });
    const data = await response.json();
    return data && typeof data.ok === "boolean" ? data : null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function requestRemuxStream({
  videoUrl,
  audioUrl,
  offset = 0,
  ratio = 1,
  start = 0,
  audioTrack = 0,
  pieces = [],
  fillUrl = "",
  fillTrack = 0,
  end = 0,
  clean = false
} = {}) {
  const v = String(videoUrl || "").trim();
  const a = String(audioUrl || "").trim();
  // No picture link is fine: the server then makes only the dub's sound (B294).
  if ((v && !/^https?:\/\//i.test(v)) || !/^https?:\/\//i.test(a)) {
    return { ok: false, error: "invalid_urls" };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), v ? 100000 : 35000);
  try {
    const response = await globalThis.fetch?.(`${REMUX_BASE_URL}/gradio_api/remux/start`, {
      signal: controller.signal,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        video_url: v,
        audio_url: a,
        offset: Number(offset || 0),
        ratio: Number(ratio || 1),
        start: Math.max(0, Number(start || 0)),
        audio_track: Number(audioTrack) || 0,
        // A film recorded in a cinema: its own sound, cleaned (B318).
        ...(clean && !v ? { clean: true } : {}),
        // Another cut (B310): the voice piece by piece, the movie's own sound between.
        ...(cleanDubPieces(pieces).length && !v
          ? {
              pieces: cleanDubPieces(pieces),
              fill_url: /^https?:\/\//i.test(String(fillUrl || "")) ? String(fillUrl) : "",
              fill_track: Number(fillTrack) || 0,
              end: Number(end) || 0
            }
          : {})
      })
    });
    const data = await response?.json?.().catch(() => null);
    if (!response?.ok || !data?.ok || !data?.hls_url) {
      return { ok: false, error: data?.detail || `http_${response?.status || 0}` };
    }
    return {
      ok: true,
      sessionId: data.session_id || "",
      // Movie time of the stream's first picture (it starts on a key frame, B291).
      videoStart: Number(data.video_start ?? start),
      hlsUrl: data.hls_url.startsWith("http") ? data.hls_url : `${REMUX_BASE_URL}${data.hls_url}`
    };
  } catch (error) {
    if (controller.signal.aborted) return { ok: false, error: "timeout" };
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// B318: where the cinema's screen is in a recorded film, or null.
export async function requestCinemaScreen(url, duration = 0, { timeoutMs = 90000 } = {}) {
  if (!/^https?:\/\//i.test(String(url || ""))) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await globalThis.fetch?.(`${REMUX_BASE_URL}/gradio_api/remux/screen`, {
      signal: controller.signal,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: String(url), duration: Number(duration) || 0 })
    });
    const data = await response?.json?.().catch(() => null);
    const box = ["w", "h", "x", "y", "width", "height"].map((key) => Number(data?.[key]));
    if (!data?.ok || box.some((value) => !Number.isFinite(value)) || !box[4] || !box[5])
      return null;
    const [w, h, x, y, width, height] = box;
    return { w, h, x, y, width, height };
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// How much of an aligned dub the server has made, and how fast (B304):
// { made, elapsed, speed, alive, problem } or null.
export async function requestRemuxStatus(sessionId, { timeoutMs = 8000 } = {}) {
  const id = String(sessionId || "").trim();
  if (!id) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await globalThis.fetch(
      `${REMUX_BASE_URL}/gradio_api/remux/status/${encodeURIComponent(id)}`,
      { method: "GET", cache: "no-store", signal: controller.signal }
    );
    const data = await response.json();
    return data?.ok ? data : null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Best effort: the server also forgets an idle session by itself.
export function stopRemuxSession(sessionId) {
  const id = String(sessionId || "").trim();
  if (!id) return;
  try {
    void globalThis
      .fetch?.(`${REMUX_BASE_URL}/gradio_api/remux/stop/${encodeURIComponent(id)}`, {
        method: "DELETE",
        keepalive: true
      })
      .catch(() => {});
  } catch (_) {
    // Nothing to do.
  }
}

// What the measurings are doing on the server now (B312), for the loading window:
// { job: { stage, seconds, part?, parts?, wide? } }, {} when it does not answer.
export async function requestDubProgress(jobs = [], { timeoutMs = 5000 } = {}) {
  const list = [...new Set((jobs || []).map((job) => String(job || "")).filter(Boolean))].slice(
    0,
    16
  );
  if (!list.length) return {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await globalThis.fetch(`${REMUX_BASE_URL}/gradio_api/remux/progress`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobs: list }),
      cache: "no-store",
      signal: controller.signal
    });
    const data = await response.json();
    return data?.ok && data.jobs && typeof data.jobs === "object" ? data.jobs : {};
  } catch (_) {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

// A name for one measuring, so the site can stop it on the server (B309).
export function newMeasureJob() {
  const random = globalThis.crypto?.randomUUID?.();
  return random || `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

// B309: a voice is playing (or the search is over): the measurings still running
// on the server stop at their next read, so their reads go to the voice playing.
export function stopDubMeasures(jobs = []) {
  const list = [...new Set((jobs || []).map((job) => String(job || "")).filter(Boolean))].slice(
    0,
    16
  );
  if (!list.length) return false;
  try {
    void globalThis
      .fetch?.(`${REMUX_BASE_URL}/gradio_api/remux/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobs: list }),
        keepalive: true
      })
      ?.catch?.(() => {});
  } catch (_) {
    // Best effort: a measuring left alone ends by itself.
  }
  return true;
}
