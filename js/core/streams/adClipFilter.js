// Some add-ons list ads or teasers as if they were the movie (B256). They are
// tiny next to a real file, so a known size is enough to tell them apart.
// Streams with no size are kept: only what is clearly too small is dropped.
import { getStreamSizeBytes } from "./streamOrdering.js";

const MB = 1024 * 1024;
const MIN_MOVIE_BYTES = 120 * MB;
const MIN_EPISODE_BYTES = 20 * MB;

export function isAdClipStream(stream, type = "movie") {
  const size = getStreamSizeBytes(stream);
  if (!size) return false;
  const isMovie = String(type || "").toLowerCase() === "movie";
  return size < (isMovie ? MIN_MOVIE_BYTES : MIN_EPISODE_BYTES);
}

export function withoutAdClips(group, type = "movie") {
  if (!group || !Array.isArray(group.streams)) return group;
  const streams = group.streams.filter((stream) => !isAdClipStream(stream, type));
  return streams.length === group.streams.length ? group : { ...group, streams };
}
