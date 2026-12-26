import { AUTO_DUB_ENABLED } from "./autoDubEnabled.js";
// The next episode is prepared while this one plays (B91): its sources are
// looked up and the chosen link is opened on TorBox. Just before the end the
// start of the video is asked for too (B107), so the switch is quicker.
import { Environment } from "../../../platform/environment.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { PlayerSettingsStore } from "../../../data/local/playerSettingsStore.js";
import { isSmartPlayOn } from "../../../core/streams/smartPlay.js";
import { prefersPortugueseAudio } from "../../../core/streams/streamOrdering.js";
import { flattenStreams } from "../stream/streamScreenHelpers-02-flatten-streams.js";
import { prepareTitle } from "./dubWarmup.js";
import { isTvBrowser } from "../../../core/diagnostics/liteMode.js";

// TorBox links are kept for 15 minutes, so not earlier than this.
const WHEN_LEFT_S = 10 * 60;
const AFTER_S = 60;
// The video is warmed only here, so it does not compete with the episode.
const WARM_WHEN_LEFT_S = 90;
const PLAYLIST = /\.m3u8(\?|$)/i;

export function shouldPreload(current, duration) {
  return duration > 0 && current >= AFTER_S && duration - current <= WHEN_LEFT_S;
}

// An HLS stream is converted by TorBox when first asked for: ask for the lists
// and the first piece. A plain file is opened in a hidden, silent video.
export async function warmVideo(url, fetcher = (address) => fetch(address), isTv = isTvBrowser) {
  if (!/^https?:/i.test(String(url || ""))) return;
  if (!PLAYLIST.test(url)) {
    // B352: a TV decodes one video at a time: a second one, even hidden and
    // silent, paused the episode 90 s before its end.
    if (typeof document === "undefined" || isTv()) return;
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "metadata";
    video.src = url;
    video.load();
    setTimeout(() => {
      video.removeAttribute("src");
      video.load();
    }, 20000);
    return;
  }
  let address = url;
  // Master list, quality list, first piece.
  for (let depth = 0; depth < 2 && PLAYLIST.test(address); depth += 1) {
    const list = await (await fetcher(address)).text();
    const line = list
      .split("\n")
      .map((entry) => entry.trim())
      .find((entry) => entry && !entry.startsWith("#"));
    if (!line) return;
    address = new URL(line, address).href;
  }
  await (await fetcher(address)).arrayBuffer();
}

// Once this episode is going, the next one's Portuguese is prepared (B207):
// skipping to it at any moment finds the voice loaded and the delay known.
const DUB_AFTER_S = 25;

function prepareNextDub(screen) {
  if (!isSmartPlayOn() || !prefersPortugueseAudio()) return;
  if (Number(screen.getPlaybackCurrentSeconds?.() || 0) < DUB_AFTER_S) return;
  // This episode's own dub comes first.
  if (screen.dubAudioLoading) return;
  const next = screen.resolveNextEpisodeInfo?.();
  if (!next?.videoId || next.hasAired === false) return;
  const key = `${screen.playerMountToken}:${next.videoId}`;
  if (screen.preparedDubEpisodeKey === key) return;
  screen.preparedDubEpisodeKey = key;
  const episode = { season: next.season, episode: next.episode };
  void (async () => {
    const found = await screen.getPlayableStreamsForVideo(
      next.videoId,
      screen.params.itemType,
      episode
    );
    const list = Array.isArray(found) ? found : flattenStreams(found);
    await prepareTitle(list, episode);
  })().catch(() => {
    // Nothing lost: it is prepared when the episode starts.
  });
}

export function preloadNextEpisode(screen, isBrowser = Environment.isBrowser()) {
  if (!isBrowser || screen.params?.season == null) return;
  if (AUTO_DUB_ENABLED) prepareNextDub(screen);
  const current = Number(screen.getPlaybackCurrentSeconds?.() || 0);
  const duration = Number(screen.getPlaybackDurationSeconds?.() || 0);
  if (!shouldPreload(current, duration)) return;
  const next = screen.resolveNextEpisodeInfo?.();
  if (!next?.videoId || next.hasAired === false) return;
  const warm = duration - current <= WARM_WHEN_LEFT_S || Boolean(screen.nextEpisodeCardTriggered);
  const key = `${screen.playerMountToken}:${next.videoId}:${warm}`;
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
    if (!selected) return;
    // Asked again when warming: a link older than 15 minutes is renewed.
    const url =
      selected.url || (await DirectDebridResolver.resolve(selected, episode))?.stream?.url;
    if (warm) await warmVideo(url);
  })().catch(() => {
    // Nothing lost: it is looked up again when the episode starts.
  });
}
