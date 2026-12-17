import { logProblem } from "../../../core/diagnostics/problemLog.js";
export const REMUX_BASE_URL = "https://relssi-vipsclub.hf.space";

let lastWakeAt = 0;

export function wakeRemuxServer() {
  const now = Date.now();
  if (now - lastWakeAt < 5 * 60 * 1000) return;
  lastWakeAt = now;
  try {
    void globalThis
      .fetch?.(`${REMUX_BASE_URL}/gradio_api/remux/health`, { method: "GET" })
      .catch(() => {});
  } catch (_) {
    // Ignore wake failures.
  }
}

// Where the browser cannot listen to the sound (iPhone), the server compares
// the two soundtracks and answers with the delay (B204). Null: no answer.
export async function requestDubOffset(
  { mainUrl, dubUrl, mainDuration = 0, dubDuration = 0 } = {},
  { timeoutMs = 180000 } = {}
) {
  const main = String(mainUrl || "").trim();
  const dub = String(dubUrl || "").trim();
  if (!/^https?:\/\//i.test(main) || !/^https?:\/\//i.test(dub)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await globalThis.fetch(`${REMUX_BASE_URL}/gradio_api/remux/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        main_url: main,
        dub_url: dub,
        main_duration: Number(mainDuration) || 0,
        dub_duration: Number(dubDuration) || 0
      }),
      signal: controller.signal
    });
    const data = await response.json();
    const offset = Number(data?.offset);
    const ratio = Number(data?.ratio);
    if (!data?.ok || !Number.isFinite(offset) || !(ratio > 0.9 && ratio < 1.1)) {
      logProblem("O servidor não achou a sincronia", data?.detail || `http ${response.status}`);
      return null;
    }
    return { offset, ratio };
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

export async function requestRemuxStream({ videoUrl, audioUrl, offset = 0, start = 0 } = {}) {
  const v = String(videoUrl || "").trim();
  const a = String(audioUrl || "").trim();
  if (!/^https?:\/\//i.test(v) || !/^https?:\/\//i.test(a)) {
    return { ok: false, error: "invalid_urls" };
  }
  const response = await globalThis.fetch?.(`${REMUX_BASE_URL}/gradio_api/remux/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      video_url: v,
      audio_url: a,
      offset: Number(offset || 0),
      start: Math.max(0, Number(start || 0))
    })
  });
  const data = await response?.json?.().catch(() => null);
  if (!response?.ok || !data?.ok || !data?.hls_url) {
    return { ok: false, error: data?.detail || `http_${response?.status || 0}` };
  }
  return {
    ok: true,
    sessionId: data.session_id || "",
    hlsUrl: data.hls_url.startsWith("http") ? data.hls_url : `${REMUX_BASE_URL}${data.hls_url}`
  };
}
