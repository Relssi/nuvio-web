export function adjustPlayerVolume(video, direction, step = 0.05) {
  if (!video || !Number.isFinite(direction) || !direction) return false;
  const current = video.muted ? 0 : Math.max(0, Math.min(1, Number(video.volume ?? 1) || 0));
  const next = Math.max(
    0,
    Math.min(1, Math.round((current + Math.sign(direction) * step) * 100) / 100)
  );
  try {
    video.volume = next;
    video.muted = next === 0;
    return true;
  } catch (_) {
    return false;
  }
}
