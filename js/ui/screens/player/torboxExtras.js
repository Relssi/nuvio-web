// Opening detected by TorBox for the file being played.
export function torboxMetaOf(candidate) {
  return candidate?.torboxStreamMeta || candidate?.raw?.torboxStreamMeta || null;
}

// TorBox often calls the first chapter "intro", cold open included, so one
// starting at zero is not trusted.
export function torboxIntro(meta) {
  const start = Number(meta?.intro?.start_time);
  const end = Number(meta?.intro?.end_time);
  if (!(start > 1) || !(end - start >= 10) || end - start > 150) return null;
  return { startTime: start, endTime: end, type: "intro", provider: "torbox" };
}

// Only for series, and only when no other source knows the opening.
export function withTorboxIntro(screen, intervals = []) {
  if (screen?.params?.season == null) return intervals;
  const intro = torboxIntro(torboxMetaOf(screen.getCurrentStreamCandidate?.()));
  if (!intro || intervals.some((entry) => /intro|op/i.test(entry?.type || ""))) return intervals;
  return [...intervals, intro];
}

export function addTorboxIntro(screen) {
  const current = screen.skipIntervals || [];
  const next = withTorboxIntro(screen, current);
  if (next !== current) screen.skipIntervals = next;
}
