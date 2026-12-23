import { mediaProbeIdentity } from "../../../core/player/serverMedia.js";
import { isElfHostedUrl } from "../../../core/network/browserProxy.js";

const cache = new Map();
let active = 0;
const queue = [];
function keyFor(stream) {
  return String(stream?.url || "");
}
export function sourceAudioResult(stream) {
  return cache.get(keyFor(stream))?.result || null;
}
export function inspectVisibleSources(streams, screen, repository) {
  for (const stream of streams) {
    const key = keyFor(stream);
    if (!key || cache.has(key)) continue;
    const raw = stream.raw || {};
    const addon = stream.addonBaseUrl || raw.addonBaseUrl || stream.streamOrigin?.addonBaseUrl;
    const identity = mediaProbeIdentity(stream);
    identity.filename =
      stream.behaviorHints?.filename || raw.behaviorHints?.filename || stream.filename || "";
    identity.size = stream.behaviorHints?.videoSize || raw.behaviorHints?.videoSize || null;
    const context = screen.params || {};
    const payload = { url: key, torrent_hash: identity.hash, file_id: identity.file };
    if (isElfHostedUrl(key) || isElfHostedUrl(addon)) {
      if (
        !addon ||
        !context.itemType ||
        !(context.videoId || context.itemId) ||
        (!identity.filename && !(identity.hash && identity.file.startsWith("index:")))
      )
        continue;
      payload.lookup_url = repository.buildStreamUrl(
        addon,
        context.itemType,
        context.videoId || context.itemId
      );
      payload.identity = identity;
      delete payload.url;
    }
    cache.set(key, { result: null });
    queue.push({ key, payload, screen });
  }
  pump();
}
function pump() {
  while (active < 2 && queue.length) {
    const job = queue.shift();
    if (!job.screen.sourcesPanelVisible) {
      cache.delete(job.key);
      continue;
    }
    active++;
    fetch("/__nuvio_audio/probe", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(job.payload)
    })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.ok && Array.isArray(data.tracks)) cache.set(job.key, { result: data });
      })
      .catch(() => {})
      .finally(() => {
        active--;
        if (job.screen.sourcesPanelVisible) job.screen.scheduleSourcesPanelRender?.();
        pump();
      });
  }
}
