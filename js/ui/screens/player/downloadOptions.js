// What can be downloaded for a title: finds the sources (no player needed),
// keeps the ones TorBox has ready, and asks TorBox for a real download link of
// each. A source that does not give a link is left out, so the list only has
// downloads that work (B327).
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { LocalDebridAvailabilityService } from "../../../core/debrid/localDebridAvailabilityService.js";
import { formatDownloadSize, pickLightDownload } from "../../../core/streams/lightDownload.js";
import {
  dubRank,
  getStreamSizeBytes,
  isStreamPtBrAvailable,
  streamResolutionScore
} from "../../../core/streams/streamOrdering.js";
import { streamRepository } from "../../../data/repository/streamRepository.js";
import { flattenStreams } from "../stream/streamScreenHelpers-02-flatten-streams.js";
import { isReadyOnDebrid } from "./playableSources.js";

const MAX_CHECKS = 10;

export async function fetchTitleSources({
  itemType,
  itemId,
  videoId,
  season = null,
  episode = null,
  signal = null
}) {
  const result = await streamRepository.getStreamsFromAllAddons(
    itemType,
    String(videoId || itemId || ""),
    { itemId: String(itemId || ""), season, episode, signal }
  );
  let groups = result?.status === "success" ? result.data || [] : [];
  groups = await LocalDebridAvailabilityService.annotateCachedAvailability(groups);
  return flattenStreams({ status: "success", data: groups });
}

const stripFlags = (name) =>
  String(name || "")
    .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "")
    .trim();

function toItem(source, res, { lightChoice, playing }) {
  const resolution = streamResolutionScore(source);
  const quality =
    resolution >= 2160 ? "4K" : resolution >= 1080 ? "1080p" : resolution >= 720 ? "720p" : "";
  const rank = dubRank(source);
  const isPtBr = rank === 0 || isStreamPtBrAvailable(source);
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
  onStatus = () => {}
}) {
  const ready = streams.filter((stream) => stream === playing || isReadyOnDebrid(stream));
  const pool = ready.length ? ready : streams;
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
  const toCheck = ordered.slice(0, MAX_CHECKS);

  let checked = 0;
  onStatus(`Conferindo ${toCheck.length} fontes…`);
  const settled = await Promise.all(
    toCheck.map(async (source) => {
      try {
        return { source, res: await DirectDebridResolver.resolveDownloadUrl(source, context) };
      } catch (_) {
        return { source, res: null };
      } finally {
        checked += 1;
        onStatus(`Conferindo links… ${checked}/${toCheck.length}`);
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
