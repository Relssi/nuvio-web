// On the website, Play always starts a source by itself (B69). The "choose a
// source" setting is synced with the account, which still had the old manual
// value and brought the list back, so the site no longer depends on it. TVs
// keep their own setting. The list can still be opened with a long press on
// Play, and the gear in the player changes quality and language.
import { Environment } from "../../platform/environment.js";

// Anything other than the store's own starting values was picked by the person.
function choseThreshold(settings) {
  const {
    nextEpisodeThresholdMode: mode = "PERCENTAGE",
    nextEpisodeThresholdPercent: percent = 99,
    nextEpisodeThresholdMinutesBeforeEnd: minutes = 2
  } = settings;
  return mode !== "PERCENTAGE" || percent !== 99 || minutes !== 2;
}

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
    // The next episode comes up by itself on the last minute (B102), unless the
    // person said otherwise in Ajustes (B362).
    autoplayNextEpisode: settings.autoplayNextEpisodeChosen
      ? settings.autoplayNextEpisode !== false
      : true,
    ...(choseThreshold(settings)
      ? {}
      : {
          nextEpisodeThresholdMode: "MINUTES_BEFORE_END",
          nextEpisodeThresholdMinutesBeforeEnd: 1
        })
  };
}
