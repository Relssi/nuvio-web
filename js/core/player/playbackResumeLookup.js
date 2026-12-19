const pending = new Map();
let nextId = 0;

export function startPlaybackResumeLookup(repository, contentId, target = {}) {
  const progress = repository.getLocalResumeByContentId?.(contentId, target) || null;
  if (progress || !contentId) return { progress, id: null };
  const now = Date.now();
  for (const [key, entry] of pending) {
    if (now - entry.createdAt > 30000) pending.delete(key);
  }
  while (pending.size >= 32) pending.delete(pending.keys().next().value);
  const id = String(++nextId);
  const promise = Promise.resolve()
    .then(() => repository.getResumeByContentId(contentId, target))
    .catch(() => null);
  pending.set(id, { promise, createdAt: now });
  return { progress: null, id };
}

export function takePlaybackResumeLookup(id) {
  const entry = pending.get(String(id || ""));
  if (!entry) return null;
  pending.delete(String(id));
  return Date.now() - entry.createdAt <= 30000 ? entry.promise : null;
}

export function canApplyLatePlaybackResume({ active, userSought, currentSeconds, hasRestore }) {
  return Boolean(
    active && !userSought && !hasRestore && Number.isFinite(currentSeconds) && currentSeconds <= 3
  );
}
