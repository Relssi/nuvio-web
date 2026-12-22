// "Baixar" on the title page: finds the sources and opens the downloads sheet
// without opening the player (B327).
import * as internals from "./metaDetailsScreenContext.js";
import { openDownloadChooser, installDownloadsPill } from "../../components/downloadsPanel.js";
import { buildDownloadOptions, fetchTitleSources } from "../player/downloadOptions.js";
import { seasonEpisodes } from "../../../core/downloads/downloadExtras.js";

export function startDetailDownload(screen, { videoId = null, seasonOnly = false } = {}) {
  const { isSeriesDetailMeta, resolvePlayableDetailType, resolveMovieStreamIdentity } = internals;
  const series = isSeriesDetailMeta(screen.meta, screen.episodes);
  let episode = null;
  if (series) {
    if (seasonOnly) {
      episode = seasonEpisodes(screen.episodes, screen.selectedSeason)[0] || null;
    } else if (videoId) {
      episode = screen.episodes?.find((entry) => entry.id === videoId) || null;
    } else {
      episode =
        screen.nextEpisodeToWatch ||
        screen.episodes?.find((entry) => entry.season === screen.selectedSeason) ||
        screen.episodes?.[0] ||
        null;
    }
    if (!episode?.id && !seasonOnly) return false;
    if (episode?.available === false) return false;
  }
  const itemType = resolvePlayableDetailType(
    screen.params?.itemType || screen.meta?.type,
    screen.meta
  );
  const identity = series
    ? { itemId: screen.params?.itemId || screen.meta?.id, videoId: episode?.id || null }
    : resolveMovieStreamIdentity(screen.meta, screen.params);
  const context = { season: episode?.season ?? null, episode: episode?.episode ?? null };
  const subtitle = seasonOnly
    ? `Temporada ${screen.selectedSeason}`
    : episode
      ? [`T${episode.season} E${episode.episode}`, episode.title].filter(Boolean).join(" · ")
      : String(screen.meta?.releaseInfo || "").match(/\d{4}/)?.[0] || "";
  const title = screen.meta?.name || screen.params?.fallbackTitle || "Download";
  installDownloadsPill();
  openDownloadChooser({
    title,
    subtitle,
    poster: screen.meta?.poster || "",
    context,
    // For the subtitle, "already watched" and the whole season (B329).
    media: {
      itemType,
      itemId: identity.itemId,
      videoId: identity.videoId,
      title,
      year: String(screen.meta?.releaseInfo || "").match(/\d{4}/)?.[0] || "",
      episodeTitle: episode?.title || ""
    },
    season: series
      ? {
          number: seasonOnly ? screen.selectedSeason : episode.season,
          episodes: screen.episodes || []
        }
      : null,
    seasonOnly,
    load: async ({ signal, setStatus }) => {
      setStatus("Buscando fontes…");
      const streams = await fetchTitleSources({ itemType, ...identity, ...context, signal });
      if (!streams.length) return { items: [] };
      return buildDownloadOptions({ streams, playing: null, context, onStatus: setStatus });
    }
  });
  return true;
}
