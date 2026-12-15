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
  const mp4 = options.find(({ stream }) => isMp4(stream));
  const best = mp4 && mp4.size <= options[0].size * 2 ? mp4 : options[0];
  return playingSize && best.size >= playingSize ? null : best.stream;
}
