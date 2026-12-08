// A source's name often does not say it has Portuguese audio (streaming
// releases carry many tracks). Before the gear menu says there is none, ask
// TorBox for the real tracks of the sources in that resolution (B76).
import { Environment } from "../../../platform/environment.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { dubProbeKey, getDubProbe } from "../../../core/debrid/torboxDubProbeStore.js";
import { availableResolutions, resolutionId } from "../../../core/streams/playerQualityMenu.js";
import { prefersPortugueseAudio } from "../../../core/streams/streamOrdering.js";
import { Router } from "../../navigation/routerState.js";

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

function contextOf(screen) {
  return {
    season: screen.params?.season == null ? null : Number(screen.params.season),
    episode: screen.params?.episode == null ? null : Number(screen.params.episode)
  };
}

// Checks one resolution; stops at the first source with Portuguese or when the
// player is left. Returns whether one was found.
async function runSearch(screen, resolution, isStillOpen) {
  const searches = (screen.portugueseSearch ||= {});
  const queue = sourcesToCheck(screen.streamCandidates || [], resolution);
  if (!queue.length) return false;
  searches[resolution] = "running";
  let found = false;
  for (const stream of queue) {
    if (!isStillOpen()) break;
    const result = await DirectDebridResolver.probePreferredAudio(stream, contextOf(screen)).catch(
      () => null
    );
    if (result?.hasPreferred) {
      found = true;
      break;
    }
  }
  searches[resolution] = "done";
  if (isStillOpen()) screen.scheduleSourcesPanelRender?.();
  return found;
}

// The gear menu asks for a resolution not searched yet.
export function searchPortuguese(screen, resolution) {
  if (!Environment.isBrowser() || !resolution) return false;
  const state = screen.portugueseSearch?.[resolution];
  if (state) return state === "running";
  if (!sourcesToCheck(screen.streamCandidates || [], resolution).length) return false;
  void runSearch(screen, resolution, stillOpen(screen));
  return true;
}

function stillOpen(screen) {
  const token = screen.playerMountToken;
  return () => screen.playerMountToken === token && Router.getCurrent() === "player";
}

// Which resolutions to search, the one playing first.
export function searchOrder(streams = [], playing = null) {
  const first = playing ? [resolutionId(playing)] : [];
  return [...new Set([...first, ...availableResolutions(streams)])];
}

// Starts with the film, without opening the menu (B84): the resolution playing
// first, the others only while nothing was found. Leaving the player stops it.
export function startPortugueseSearch(screen) {
  if (!Environment.isBrowser() || !prefersPortugueseAudio()) return;
  const playing = screen.getCurrentStreamCandidate?.() || null;
  if (!playing || screen.portugueseAutoSearch === screen.playerMountToken) return;
  screen.portugueseAutoSearch = screen.playerMountToken;
  const isStillOpen = stillOpen(screen);
  void (async () => {
    for (const resolution of searchOrder(screen.streamCandidates || [], playing)) {
      if (!isStillOpen()) return;
      if (screen.portugueseSearch?.[resolution]) continue;
      if (await runSearch(screen, resolution, isStillOpen)) return;
    }
  })();
}
