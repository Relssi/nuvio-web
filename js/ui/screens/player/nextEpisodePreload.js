// The next episode is prepared while this one plays (B91): its sources are
// looked up and the chosen link is opened on TorBox, so it starts at once.
// The video itself is not downloaded in advance.
import { Environment } from "../../../platform/environment.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { PlayerSettingsStore } from "../../../data/local/playerSettingsStore.js";

// TorBox links are kept for 15 minutes, so not earlier than this.
const WHEN_LEFT_S = 10 * 60;
const AFTER_S = 60;

export function shouldPreload(current, duration) {
  return duration > 0 && current >= AFTER_S && duration - current <= WHEN_LEFT_S;
}

export function preloadNextEpisode(screen, isBrowser = Environment.isBrowser()) {
  if (!isBrowser || screen.params?.season == null) return;
  const current = Number(screen.getPlaybackCurrentSeconds?.() || 0);
  const duration = Number(screen.getPlaybackDurationSeconds?.() || 0);
  if (!shouldPreload(current, duration)) return;
  const next = screen.resolveNextEpisodeInfo?.();
  if (!next?.videoId || next.hasAired === false) return;
  const key = `${screen.playerMountToken}:${next.videoId}`;
  if (screen.preloadedEpisodeKey === key) return;
  screen.preloadedEpisodeKey = key;
  const episode = { season: next.season, episode: next.episode };
  void (async () => {
    const streams = await screen.getPlayableStreamsForVideo(
      next.videoId,
      screen.params.itemType,
      episode
    );
    const selected = await screen.selectNextEpisodeStreamByAutoPlayPolicy(
      streams,
      PlayerSettingsStore.get(),
      { nextEpisode: next }
    );
    if (selected && !selected.url) await DirectDebridResolver.resolve(selected, episode);
  })().catch(() => {
    // Nothing lost: it is looked up again when the episode starts.
  });
}
