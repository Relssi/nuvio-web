// On the website, Play always starts a source by itself (B69). The "choose a
// source" setting is synced with the account, which still had the old manual
// value and brought the list back, so the site no longer depends on it. TVs
// keep their own setting. The list can still be opened with a long press on
// Play, and the gear in the player changes quality and language.
import { Environment } from "../../platform/environment.js";

export function playSettings(settings = {}, isBrowser = Environment.isBrowser()) {
  if (!isBrowser) return settings;
  return {
    ...settings,
    streamAutoPlayMode: "FIRST_STREAM",
    streamAutoPlaySource: "ALL_SOURCES",
    streamAutoPlaySelectedAddons: [],
    streamAutoPlaySelectedPlugins: [],
    streamAutoPlayFallbackOnFailure: true,
    streamAutoPlayFallbackMaxSources: 8,
    // The next episode comes up by itself on the last minute (B102).
    autoplayNextEpisode: true,
    nextEpisodeThresholdMode: "MINUTES_BEFORE_END",
    nextEpisodeThresholdMinutesBeforeEnd: 1
  };
}
