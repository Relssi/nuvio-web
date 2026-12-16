import { isFakeVideo } from "../../../core/streams/fakeVideo.js";
// The website's gear menu only offers sources this device can really open
// (B71). A direct file link is opened in a hidden video first: an iPhone, for
// example, cannot open some files that a computer can. Torrent sources go
// through TorBox's converted stream and are listed as they are.
import { Environment } from "../../../platform/environment.js";
import { brokenStreamKey, markBrokenStream } from "../../../core/streams/brokenStreamStore.js";

const TIMEOUT_MS = 10000;
const MAX_PROBES = 12;
const AT_ONCE = 3;
// address -> "ok" | "broken" | "unknown", for this visit.
const verdicts = new Map();

export function needsProbe(stream = {}) {
  const url = String(stream.url || "");
  if (!/^https?:/i.test(url) || /\.m3u8(\?|$)/i.test(url)) return false;
  return !(stream.infoHash || stream.raw?.infoHash || stream.clientResolve);
}

// A torrent source is offered only when TorBox has it ready (B86).
export function isReadyOnDebrid(stream = {}) {
  const torrent = Boolean((stream.infoHash || stream.raw?.infoHash) && !stream.url);
  if (!torrent) return true;
  return String(stream.debridCacheStatus?.state || "").toUpperCase() === "CACHED";
}

export function isOffered(stream, playingUrl = "", known = verdicts) {
  if (stream.url && stream.url === playingUrl) return true;
  if (!isReadyOnDebrid(stream)) return false;
  if (!needsProbe(stream)) return true;
  return known.get(stream.url) === "ok";
}

export function offeredSources(streams = [], playing = null, isBrowser = Environment.isBrowser()) {
  if (!isBrowser) return streams;
  const offered = streams.filter((stream) => isOffered(stream, playing?.url || ""));
  // Never an empty menu, even if TorBox could not confirm anything.
  return offered.length ? offered : streams;
}

function probe(url) {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    let timer = null;
    const finish = (verdict) => {
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute("src");
      video.load();
      resolve(verdict);
    };
    timer = setTimeout(() => finish("unknown"), TIMEOUT_MS);
    video.muted = true;
    video.preload = "metadata";
    video.playsInline = true;
    // A clip of a few minutes is not a film (B72).
    video.onloadedmetadata = () =>
      finish(isFakeVideo({ duration: video.duration, itemType: "series", url }) ? "broken" : "ok");
    video.onerror = () => finish("broken");
    video.src = url;
    video.load();
  });
}

export async function probeSources(streams = [], { onChange = () => {} } = {}) {
  if (!Environment.isBrowser()) return;
  const queue = streams
    .filter((stream) => needsProbe(stream) && !verdicts.has(stream.url))
    .slice(0, MAX_PROBES);
  queue.forEach((stream) => verdicts.set(stream.url, "unknown"));
  const worker = async () => {
    for (let stream = queue.shift(); stream; stream = queue.shift()) {
      const verdict = await probe(stream.url);
      verdicts.set(stream.url, verdict);
      if (verdict === "broken" && brokenStreamKey(stream)) markBrokenStream(stream);
      onChange(stream, verdict);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

export function resetSourceVerdicts() {
  verdicts.clear();
}
