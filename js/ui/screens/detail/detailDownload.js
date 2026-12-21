// "Baixar" on the title page: finds the sources and opens the downloads sheet
// without opening the player (B327).
import * as internals from "./metaDetailsScreenContext.js";
import { openDownloadChooser, installDownloadsPill } from "../../components/downloadsPanel.js";
import { buildDownloadOptions, fetchTitleSources } from "../player/downloadOptions.js";

export function startDetailDownload(screen) {
  const { isSeriesDetailMeta, resolvePlayableDetailType, resolveMovieStreamIdentity } = internals;
  const series = isSeriesDetailMeta(screen.meta, screen.episodes);
  let episode = null;
  if (series) {
    episode =
      screen.nextEpisodeToWatch ||
      screen.episodes?.find((entry) => entry.season === screen.selectedSeason) ||
      screen.episodes?.[0] ||
      null;
    if (!episode?.id) return false;
  }
  const itemType = resolvePlayableDetailType(
    screen.params?.itemType || screen.meta?.type,
    screen.meta
  );
  const identity = series
    ? { itemId: screen.params?.itemId || screen.meta?.id, videoId: episode.id }
    : resolveMovieStreamIdentity(screen.meta, screen.params);
  const context = { season: episode?.season ?? null, episode: episode?.episode ?? null };
  const subtitle = episode
    ? [`T${episode.season} E${episode.episode}`, episode.title].filter(Boolean).join(" · ")
    : String(screen.meta?.releaseInfo || "").match(/\d{4}/)?.[0] || "";
  installDownloadsPill();
  openDownloadChooser({
    title: screen.meta?.name || screen.params?.fallbackTitle || "Download",
    subtitle,
    poster: screen.meta?.poster || "",
    context,
    load: async ({ signal, setStatus }) => {
      setStatus("Buscando fontes…");
      const streams = await fetchTitleSources({ itemType, ...identity, ...context, signal });
      if (!streams.length) return { items: [] };
      return buildDownloadOptions({ streams, playing: null, context, onStatus: setStatus });
    }
  });
  return true;
}
