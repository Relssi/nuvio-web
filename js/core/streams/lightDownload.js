// "Baixar" takes a light version instead of whatever is playing (B106): TorBox
// cannot shrink a file, so the only way to a small download is another release.
import { dubRank, getStreamSizeBytes } from "./streamOrdering.js";
import { resolutionId } from "./playerQualityMenu.js";
import { isForeignOnly } from "./streamCategories.js";

const MB = 1024 * 1024;
const BAD_COPY = /\b(cam|camrip|hdcam|ts|hdts|telesync|telecine)\b/i;

const text = (stream) =>
  [stream.name, stream.title, stream.description, stream.behaviorHints?.filename, stream.url]
    .map((value) => String(value || ""))
    .join(" ");

// What makes a Blu-ray rip big: lossless sound, HDR layers, 3D, raw remuxes.
const HEAVY =
  /\b(remux|truehd|dts[-. ]?hd|dts[-. ]?x|atmos|hdr10?\+?|dolby[ .-]?vision|dv|3d|hybrid)\b/i;
// Codecs that keep the same picture in fewer bytes.
const EFFICIENT = /\b(hevc|x265|h[ .]?265|av1)\b/i;
const isHeavy = (stream) => HEAVY.test(text(stream));
const isEfficient = (stream) => EFFICIENT.test(text(stream));
const isMp4 = (stream) => /\.mp4\b/i.test(text(stream));
const isDubbed = (stream) => dubRank(stream) <= 2;

export function formatDownloadSize(bytes) {
  if (!(bytes > 0)) return "";
  return bytes >= 1024 * MB
    ? `${(bytes / (1024 * MB)).toFixed(1).replace(".", ",")} GB`
    : `${Math.round(bytes / MB)} MB`;
}

// The smallest 720p/1080p with the same kind of sound as what is playing. MP4
// (what a phone opens) wins unless it is more than twice the smallest. Returns
// null when nothing lighter than the playing source exists.
export function pickLightDownload(streams = [], playing = null, { isSeries = false } = {}) {
  // Below this a "1080p" file is a sample or an advert.
  const floor = (isSeries ? 100 : 500) * MB;
  const playingSize = playing ? getStreamSizeBytes(playing) : null;
  const options = streams
    .map((stream) => ({ stream, size: getStreamSizeBytes(stream) }))
    .filter(
      ({ stream, size }) =>
        size >= floor &&
        ["res-1080", "res-720"].includes(resolutionId(stream)) &&
        (!playing || isDubbed(stream) === isDubbed(playing)) &&
        !BAD_COPY.test(text(stream)) &&
        !isForeignOnly(stream)
    )
    .sort((left, right) => left.size - right.size);
  if (!options.length) return null;
  // Same idea as the streaming apps: no lossless sound, HDR or remux when a
  // plain release exists, and a modern codec when it costs little extra.
  const plain = options.filter(({ stream }) => !isHeavy(stream));
  const pool = plain.length ? plain : options;
  const smallest = pool[0];
  const mp4 = pool.find(({ stream }) => isMp4(stream));
  const efficientMp4 = pool.find(
    ({ stream, size }) => isMp4(stream) && isEfficient(stream) && size <= smallest.size * 1.5
  );
  const efficient = pool.find(
    ({ stream, size }) => isEfficient(stream) && size <= smallest.size * 1.25
  );
  const best = efficientMp4 || efficient || (mp4 && mp4.size <= smallest.size * 2 ? mp4 : smallest);
  return playingSize && best.size >= playingSize ? null : best.stream;
}
