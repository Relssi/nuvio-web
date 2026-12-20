import { findSourceRefreshCandidate } from "../../../core/player/playbackUrlCredentials.js";

// A direct URL can stop serving ranges even while the add-on still has the episode.
export async function freshNativeFile(candidate, params, search, flatten, timeoutMs = 6000) {
  const videoId = params.videoId || (params.episode == null ? params.itemId : "");
  if (!videoId || !candidate?.addonName || !candidate.url) return null;
  const hints = candidate.behaviorHints || candidate.raw?.behaviorHints || {};
  const expected = {
    addonName: candidate.addonName,
    streamName: candidate.name,
    filename: hints.filename,
    bingeGroup: hints.bingeGroup
  };
  const select = (result) => {
    const streams = flatten(result, params, { includeBroken: true }).filter((stream) => {
      const metadata = stream.behaviorHints || stream.raw?.behaviorHints || {};
      return (
        /^https?:\/\//i.test(stream.url) &&
        !stream.debridResolved &&
        (!expected.filename || metadata.filename === expected.filename) &&
        (!expected.bingeGroup || metadata.bingeGroup === expected.bingeGroup) &&
        (!candidate.name || stream.name === candidate.name)
      );
    });
    return findSourceRefreshCandidate(streams, candidate.url, expected);
  };
  const controller = new AbortController();
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
      const onChunk = (chunk) => {
        if (controller.signal.aborted) return;
        try {
          const match = select(chunk);
          if (match) resolve(match);
        } catch (error) {
          reject(error);
        }
      };
      Promise.resolve(
        search(videoId, {
          itemId: params.itemId,
          season: params.season,
          episode: params.episode,
          forceRefresh: true,
          signal: controller.signal,
          onChunk
        })
      )
        .then(select)
        .then(resolve, reject);
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export function stalledNativeFile(screen, video, start) {
  return Boolean(
    screen.bufferingActive &&
    !screen.paused &&
    !screen.seekLoading &&
    video &&
    !video.paused &&
    !video.seeking &&
    !video.ended &&
    !video.error &&
    video.readyState < 3 &&
    start > 0 &&
    Math.abs(video.currentTime - start) < 0.25
  );
}
