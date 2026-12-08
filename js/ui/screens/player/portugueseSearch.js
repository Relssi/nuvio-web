// A source's name often does not say it has Portuguese audio (streaming
// releases carry many tracks). Before the gear menu says there is none, ask
// TorBox for the real tracks of the sources in that resolution (B76).
import { Environment } from "../../../platform/environment.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { dubProbeKey, getDubProbe } from "../../../core/debrid/torboxDubProbeStore.js";
import { resolutionId } from "../../../core/streams/playerQualityMenu.js";

const MAX_CHECKS = 8;

function text(stream = {}) {
  return [stream.title, stream.name, stream.description, stream.behaviorHints?.filename]
    .map((value) => String(value || ""))
    .join(" ");
}

// Names that usually carry several audio tracks go first.
export function likelihood(stream) {
  const name = text(stream);
  if (/\b(multi|dual)\b/i.test(name)) return 2;
  if (/\b(nf|netflix|amzn|dsnp|hmax|max|atvp|pcok|pmtp)\b/i.test(name)) return 1;
  return 0;
}

// Ready-on-TorBox sources of the resolution not checked yet, best guess first.
export function sourcesToCheck(streams = [], resolution, known = getDubProbe, max = MAX_CHECKS) {
  const seen = new Set();
  return streams
    .filter((stream) => {
      const key = dubProbeKey(stream);
      if (!key || seen.has(key) || resolutionId(stream) !== resolution) return false;
      seen.add(key);
      if (known(stream) !== null) return false;
      return String(stream.debridCacheStatus?.state || "").toUpperCase() === "CACHED";
    })
    .sort((left, right) => likelihood(right) - likelihood(left))
    .slice(0, max);
}

export function isSearchingPortuguese(screen, resolution) {
  return screen?.portugueseSearch?.[resolution] === "running";
}

// One search per resolution while the player is open; the panel redraws as
// answers arrive and stops at the first source with Portuguese.
export function searchPortuguese(screen, resolution) {
  if (!Environment.isBrowser() || !resolution) return false;
  const searches = (screen.portugueseSearch ||= {});
  if (searches[resolution]) return searches[resolution] === "running";
  const queue = sourcesToCheck(screen.streamCandidates || [], resolution);
  if (!queue.length) return false;
  searches[resolution] = "running";
  const context = {
    season: screen.params?.season == null ? null : Number(screen.params.season),
    episode: screen.params?.episode == null ? null : Number(screen.params.episode)
  };
  void (async () => {
    for (const stream of queue) {
      const result = await DirectDebridResolver.probePreferredAudio(stream, context).catch(
        () => null
      );
      if (result?.hasPreferred) break;
    }
    searches[resolution] = "done";
    screen.scheduleSourcesPanelRender?.();
  })();
  return true;
}
