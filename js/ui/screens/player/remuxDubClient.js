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
