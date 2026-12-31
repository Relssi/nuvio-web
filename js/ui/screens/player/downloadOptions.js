// What can be downloaded for a title: finds the sources (no player needed),
// keeps the ones TorBox has ready, and asks TorBox for a real download link of
// each. A source that does not give a link is left out, so the list only has
// downloads that work (B327).
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { rankAlternatives, sourceKey } from "../../../core/downloads/alternatives.js";
import { downloadQuality } from "../../../core/downloads/downloadExtras.js";
import { LocalDebridAvailabilityService } from "../../../core/debrid/localDebridAvailabilityService.js";
import { formatDownloadSize, pickLightDownload } from "../../../core/streams/lightDownload.js";
import {
  dubRank,
  getStreamSizeBytes,
  isStreamPtBrAvailable
} from "../../../core/streams/streamOrdering.js";
import { streamRepository } from "../../../data/repository/streamRepository.js";
import { flattenStreams } from "../stream/streamScreenHelpers-02-flatten-streams.js";
import { isReadyOnDebrid } from "./playableSources.js";

const MAX_CHECKS = Infinity;

export async function fetchTitleSources({
  itemType,
  itemId,
  videoId,
  season = null,
  episode = null,
  signal = null,
  // Asks the add-ons again instead of using the list of the last minutes.
  forceRefresh = false
}) {
  const result = await streamRepository.getStreamsFromAllAddons(
    itemType,
    String(videoId || itemId || ""),
    { itemId: String(itemId || ""), season, episode, signal, forceRefresh }
  );
  let groups = result?.status === "success" ? result.data || [] : [];
  groups = await LocalDebridAvailabilityService.annotateCachedAvailability(groups);
  return flattenStreams({ status: "success", data: groups });
}

const stripFlags = (name) =>
  String(name || "")
    .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "")
    .trim();

export function describeSource(source) {
  const quality = downloadQuality(source);
  const rank = dubRank(source);
  return { quality, rank, isPtBr: rank === 0 || isStreamPtBrAvailable(source) };
}

function toItem(source, res, { lightChoice, playing }) {
  const { quality, rank, isPtBr } = describeSource(source);
  const language = rank === 0 ? "PT-BR" : isPtBr ? "Dual / PT-BR" : "Original";
  const sizeBytes = getStreamSizeBytes(source) || 0;
  const size = formatDownloadSize(sizeBytes);
  const addon = stripFlags(source.addonName || source.pluginSourceName);
  const rawName = String(
    res.filename || source.behaviorHints?.filename || source.filename || ""
  ).trim();
  return {
    url: res.url,
    filename: /\.m3u8$/i.test(rawName) ? rawName.replace(/\.m3u8$/i, ".mp4") : rawName,
    size,
    sizeBytes,
    quality,
    isPtBr,
    label: [quality, language, size, addon].filter(Boolean).join(" • ") || "Baixar arquivo",
    badge:
      source === lightChoice ? "Mais leve" : playing && source === playing ? "Stream atual" : "",
    source
  };
}

// `playing` is the stream being watched (null when downloading from the title
// page). Returns { items, sawUnsupportedHls }.
export async function buildDownloadOptions({
  streams = [],
  playing = null,
  context = {},
  onStatus = () => {},
  // A season download (B329): what the user asked for, and fewer links to check.
  prefer = null,
  maxChecks = MAX_CHECKS
}) {
  const candidates =
    prefer?.strictQuality && prefer.quality
      ? streams.filter((stream) => downloadQuality(stream) === prefer.quality)
      : streams;
  const ready = candidates.filter((stream) => stream === playing || isReadyOnDebrid(stream));
  let pool = prefer && ready.length ? ready : candidates;
  if (prefer?.ptBr) {
    const dubbed = pool.filter((stream) => describeSource(stream).isPtBr);
    if (dubbed.length) pool = dubbed;
  }
  if (prefer?.quality) {
    const same = pool.filter((stream) => describeSource(stream).quality === prefer.quality);
    if (same.length) pool = same;
  }
  const lightChoice = pickLightDownload(pool, playing, { isSeries: context.season != null });

  const ordered = [];
  const push = (entry) => {
    if (entry && !ordered.includes(entry)) ordered.push(entry);
  };
  push(lightChoice);
  push(playing);
  [...pool]
    .sort(
      (a, b) =>
        (getStreamSizeBytes(a) ?? Number.MAX_SAFE_INTEGER) -
        (getStreamSizeBytes(b) ?? Number.MAX_SAFE_INTEGER)
    )
    .forEach(push);
  const toCheck = ordered.slice(0, maxChecks);

  let checked = 0;
  onStatus(`Conferindo ${toCheck.length} fontes…`);
  const settled = new Array(toCheck.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, toCheck.length) }, async () => {
      while (next < toCheck.length) {
        const index = next++;
        const source = toCheck[index];
        try {
          settled[index] = {
            source,
            res: await DirectDebridResolver.resolveDownloadUrl(source, context)
          };
        } catch (_) {
          settled[index] = { source, res: null };
        } finally {
          checked += 1;
          onStatus(`Conferindo links… ${checked}/${toCheck.length}`);
        }
      }
    })
  );

  const seen = new Set();
  const items = [];
  let sawUnsupportedHls = false;
  for (const { source, res } of settled) {
    if (res?.status === "unsupported_hls") {
      sawUnsupportedHls = true;
      continue;
    }
    if (res?.status !== "success" || !res.url || seen.has(res.url)) continue;
    seen.add(res.url);
    items.push(toItem(source, res, { lightChoice, playing }));
  }
  return { items, sawUnsupportedHls, checked: toCheck.length };
}

// A download whose link failed (B329): the next source that gives a link, from
// the same add-on first, then another one; same resolution, dubbed when the
// first one was. `skipped` are sources that did not give a link either.
export async function findAlternativeSource({
  media = {},
  context = {},
  current = null,
  plan = null,
  tried = [],
  avoidAddon = false,
  signal = null,
  maxTries = 4
}) {
  const streams = await fetchTitleSources({
    itemType: media.itemType,
    itemId: media.itemId,
    videoId: media.videoId,
    season: context.season ?? null,
    episode: context.episode ?? null,
    signal
  });
  const { ordered, sameCount } = rankAlternatives(streams, {
    current,
    plan,
    tried,
    avoidAddon,
    describe: describeSource,
    sizeOf: getStreamSizeBytes,
    isReady: isReadyOnDebrid
  });
  const skipped = [];
  for (const [index, source] of ordered.slice(0, maxTries).entries()) {
    let res = null;
    try {
      res = await DirectDebridResolver.resolveDownloadUrl(source, context);
    } catch (_) {}
    if (res?.status === "success" && res.url) {
      const option = toItem(source, res, {});
      return {
        source,
        link: res,
        filename: option.filename,
        sizeBytes: option.sizeBytes,
        sameAddon: index < sameCount,
        skipped
      };
    }
    skipped.push(sourceKey(source));
  }
  return { source: null, skipped };
}
