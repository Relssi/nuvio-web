// Some add-ons list ads or teasers as if they were the movie (B259). They are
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

// Listings that are not a film to watch (B268): an add-on's notice ("Ratings Addon
// not configured") shows up as a source, and "3D HSBS" files carry two copies of the
// picture side by side, made for 3D glasses. The notice is always dropped; 3D files
// are dropped when the same add-on has another file, so a lone 3D source still shows.
const NOTICE = /not configured|n[aã]o configurad|^\s*⚠/i;
const THREE_D =
  /(?:^|[^a-z0-9])(?:3d|h-?sbs|f-?sbs|half[ ._-]?sbs|full[ ._-]?sbs|sbs|h-ou|half[ ._-]?ou)(?:$|[^a-z0-9])/i;

function listingText(stream) {
  return [
    stream?.name,
    stream?.title,
    stream?.description,
    stream?.behaviorHints?.filename,
    stream?.raw?.description,
    stream?.raw?.name,
    stream?.raw?.title
  ]
    .filter(Boolean)
    .join(" ");
}

export function isNoticeStream(stream) {
  return NOTICE.test(listingText(stream));
}

export function is3dStream(stream) {
  return THREE_D.test(listingText(stream));
}

export function withoutAdClips(group, type = "movie") {
  if (!group || !Array.isArray(group.streams)) return group;
  const real = group.streams.filter(
    (stream) => !isAdClipStream(stream, type) && !isNoticeStream(stream)
  );
  const flat = real.filter((stream) => !is3dStream(stream));
  const streams = flat.length ? flat : real;
  return streams.length === group.streams.length ? group : { ...group, streams };
}
