const endpoint = "https://relssi-vipsclub.hf.space/gradio_api/remux/audio-probe";

export async function handleAudioProbe(
  request,
  response,
  { token = process.env.AUDIO_PROBE_TOKEN, fetchImpl = fetch } = {}
) {
  const reply = (status, body) => {
    response.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    response.end(JSON.stringify(body));
  };
  if (request.method !== "POST") return reply(405, { ok: false, error: "method" });
  if (!token) return reply(503, { ok: false, error: "not_configured" });
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 32000) return reply(413, { ok: false, error: "too_large" });
  }
  let data;
  try {
    data = JSON.parse(body);
  } catch (_) {
    return reply(400, { ok: false, error: "invalid_json" });
  }
  const url = typeof data?.url === "string" ? data.url : "";
  const lookupUrl = typeof data?.lookup_url === "string" ? data.lookup_url : "";
  if (
    (!/^https?:\/\//i.test(url) && !/^https:\/\//i.test(lookupUrl)) ||
    url.length > 16000 ||
    lookupUrl.length > 16000
  )
    return reply(400, { ok: false, error: "invalid_url" });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const upstream = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        url,
        torrent_hash: data.torrent_hash,
        file_id: data.file_id,
        lookup_url: lookupUrl,
        identity: data.identity
      }),
      signal: controller.signal
    });
    const result = await upstream.json();
    return reply(upstream.status, result);
  } catch (_) {
    return reply(502, { ok: false, error: "service_unavailable" });
  } finally {
    clearTimeout(timer);
  }
}
