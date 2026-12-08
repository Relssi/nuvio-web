// Tests the first sources of each group before the person picks one, and hides
// the ones that are surely broken (B64). Browser only.
//
// "Surely broken": TorBox no longer has the file, the address answers
// "not found", or it answers with a web page instead of a video. Anything else
// (blocked server, timeout, TorBox busy) is "unknown" and stays on the list.
import { DirectDebridResolver } from "../debrid/directDebridResolver.js";
import { fetchViaBrowserProxy, isBrowserProxyable } from "../network/browserProxy.js";
import { Environment } from "../../platform/environment.js";
import { markBrokenStream } from "./brokenStreamStore.js";
import { streamCategoryId } from "./streamCategories.js";

const PER_CATEGORY = 2;
const MAX_TESTS = 8;
const TIMEOUT_MS = 8000;

// The first sources of each group, in the order they are shown.
export function pickSourcesToTest(
  streams = [],
  { perCategory = PER_CATEGORY, max = MAX_TESTS } = {}
) {
  const counts = new Map();
  return streams
    .filter((stream) => {
      const id = streamCategoryId(stream);
      const count = counts.get(id) || 0;
      counts.set(id, count + 1);
      return count < perCategory;
    })
    .slice(0, max);
}

export function judgeLinkResponse(status, contentType = "") {
  if (status === 404 || status === 410) return "broken";
  if (status === 200 || status === 206) {
    return /text\/html/i.test(contentType) ? "broken" : "ok";
  }
  return "unknown";
}

// Asks for the first bytes only; the download is cancelled once the answer
// arrives.
async function testAddress(url, headers = {}) {
  if (!/^https?:/i.test(String(url || "")) || !isBrowserProxyable(url)) return "unknown";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchViaBrowserProxy(url, {
      headers: { ...headers, Range: "bytes=0-1023" },
      signal: controller.signal
    });
    return judgeLinkResponse(response.status, response.headers?.get?.("content-type") || "");
  } catch (_) {
    return "unknown";
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export async function testStream(stream, { season = null, episode = null } = {}) {
  const url = stream?.url || stream?.externalUrl || "";
  if (url) {
    return testAddress(url, stream?.behaviorHints?.proxyHeaders?.request || {});
  }
  // Torrent: only what TorBox says is ready, so nothing starts downloading.
  if (stream?.debridCacheStatus?.state !== "CACHED") return "unknown";
  const resolved = await DirectDebridResolver.resolve(stream, {
    season,
    episode,
    preferDirectDownload: true
  }).catch(() => null);
  if (resolved?.status === "stale" || resolved?.status === "not_cached") return "broken";
  if (resolved?.status !== "success") return "unknown";
  return testAddress(resolved.stream?.url);
}

// One at a time, so the debrid service is not flooded. onBroken is called for
// each source found broken; isStillOpen stops the work when the screen closes.
export async function testSourceLinks(streams, context, { isStillOpen, onBroken }) {
  if (!Environment.isBrowser()) return;
  for (const stream of pickSourcesToTest(streams)) {
    if (!isStillOpen()) return;
    const verdict = await testStream(stream, context).catch(() => "unknown");
    if (!isStillOpen()) return;
    if (verdict === "broken") {
      markBrokenStream(stream);
      onBroken(stream);
    }
  }
}
