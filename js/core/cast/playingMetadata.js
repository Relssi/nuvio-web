export function playingMetadata(params = {}, fallback = null) {
  const source = params && typeof params === "object" ? params : {};
  const previous = fallback && typeof fallback === "object" ? fallback : {};
  const sameItem =
    (!source.itemId || !previous.itemId || source.itemId === previous.itemId) &&
    (!source.videoId || !previous.videoId || source.videoId === previous.videoId);
  const value = (key, defaultValue = null) =>
    source[key] ?? (sameItem ? previous[key] : null) ?? defaultValue;
  const itemId = value("itemId");
  const videoId = value("videoId") || itemId;
  const title = value("playerTitle") || source.itemTitle || "";
  if (!itemId && !videoId && !title) return null;
  return {
    itemId,
    itemType: value("itemType", "movie"),
    videoId,
    imdbId: value("imdbId"),
    tmdbId: value("tmdbId"),
    traktId: value("traktId"),
    contentLanguage: value("contentLanguage"),
    season: value("season"),
    episode: value("episode"),
    episodeLabel: value("episodeLabel"),
    playerTitle: title || "Sem título",
    playerSubtitle: value("playerSubtitle", ""),
    playerEpisodeTitle: value("playerEpisodeTitle", ""),
    playerReleaseYear: value("playerReleaseYear", ""),
    playerBackdropUrl: value("playerBackdropUrl"),
    playerLogoUrl: value("playerLogoUrl"),
    episodes: Array.isArray(value("episodes"))
      ? value("episodes")
          .slice(0, 60)
          .map((ep) => ({
            id: ep.id || null,
            season: ep.season ?? null,
            episode: ep.episode ?? null,
            title: ep.title || ep.name || "",
            overview: ep.overview || "",
            thumbnail: ep.thumbnail || ep.still || null
          }))
      : null
  };
}
