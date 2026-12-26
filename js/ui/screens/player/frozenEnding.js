// Some files end their picture a couple of minutes before the reported duration:
// the clock stops and "ended" never fires, so the next episode never starts.
export const FROZEN_END_MS = 10000;

export function frozenNearEnd(state, sample, now) {
  const { current, duration, active } = sample;
  const nearEnd = duration > 0 && duration - current <= 240 && current / duration >= 0.94;
  if (!active || !nearEnd) return { at: null, since: 0, frozen: false };
  if (state?.at == null || Math.abs(current - state.at) > 0.25)
    return { at: current, since: now, frozen: false };
  return { at: state.at, since: state.since, frozen: now - state.since >= FROZEN_END_MS };
}
