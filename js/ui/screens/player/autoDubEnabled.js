// The old preloading and series dubbing paths remain paused. Movies use the
// independently tested audio-master correction path after playback starts.
export const AUTO_DUB_ENABLED = false;
export const MOVIE_DUB_ENABLED = true;

export function movieDubEnabledFor(screen) {
  return (
    MOVIE_DUB_ENABLED &&
    screen?.params?.itemType === "movie" &&
    screen.params?.season == null &&
    !screen.params?.playerPreview
  );
}
