// Some sources answer with a short clip (an advert or a channel's opening)
// instead of the title (B72). Only direct files are judged: a converted stream
// can report a short length while it is still being prepared.
const MIN_MOVIE_SECONDS = 10 * 60;
const MIN_EPISODE_SECONDS = 3 * 60;

export function isFakeVideo({ duration, itemType = "movie", url = "" } = {}) {
  const seconds = Number(duration);
  if (!Number.isFinite(seconds) || seconds <= 0) return false;
  if (/\.m3u8(\?|$)/i.test(String(url))) return false;
  const movie = String(itemType).toLowerCase() === "movie";
  return seconds < (movie ? MIN_MOVIE_SECONDS : MIN_EPISODE_SECONDS);
}
