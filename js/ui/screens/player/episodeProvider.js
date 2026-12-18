export function sameEpisodeProvider(current, candidate) {
  if (!current || !candidate) return false;
  for (const key of ["addonId", "addonBaseUrl"]) {
    if (current[key] && candidate[key]) return current[key] === candidate[key];
  }
  const currentName = String(current.addonName || "")
    .trim()
    .toLowerCase();
  const candidateName = String(candidate.addonName || "")
    .trim()
    .toLowerCase();
  if (current.sourceProviderId && candidate.sourceProviderId) {
    return (
      current.sourceProviderId === candidate.sourceProviderId &&
      (!currentName || !candidateName || currentName === candidateName)
    );
  }
  return Boolean(currentName && currentName === candidateName);
}

/** Use the current provider as soon as it returns, without waiting for unrelated addons. */
export async function loadEpisodeProviderStreams(screen, episode, itemType, provider) {
  if (!provider) return [];
  const matches = (streams) =>
    (Array.isArray(streams) ? streams : []).filter((stream) =>
      sameEpisodeProvider(provider, screen.getPlaybackSourceContext(stream))
    );
  let resolveFirst;
  const first = new Promise((resolve) => {
    resolveFirst = resolve;
  });
  const final = screen
    .getPlayableStreamsForVideo(episode.id, itemType, {
      season: episode.season,
      episode: episode.episode,
      priorityBingeGroup: screen.getCurrentStreamBingeGroup?.() || null,
      onChunk: (streams) => {
        const same = matches(streams);
        if (same.length) resolveFirst(same);
      }
    })
    .then(matches);
  return Promise.race([first, final]);
}
