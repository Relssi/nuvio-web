// Keep the selected source when a browser reports zero decoded audio bytes.

export const SILENT_AFTER_SECONDS = 3;

// Pure rule, unit tested: is this a source the browser cannot play the sound of?
export function isSilentPlayback({ decodedAudioBytes, playedSeconds }) {
  if (typeof decodedAudioBytes !== "number") return false; // browser does not tell
  return playedSeconds >= SILENT_AFTER_SECONDS && decodedAudioBytes === 0;
}

function streamUrlOf(candidate) {
  return String(candidate?.url || candidate?.externalUrl || "").trim();
}

function candidateKey(candidate) {
  const hash = String(candidate?.infoHash || candidate?.raw?.infoHash || "").toLowerCase();
  if (hash) return `${hash}:${candidate?.fileIdx ?? ""}`;
  return streamUrlOf(candidate) || String(candidate?.id || "");
}

// Next source after the current one in the player's order, skipping the ones
// already found silent. Pure, unit tested.
export function nextSourceWithSound(ordered = [], current = null, silentKeys = new Set()) {
  const currentKey = current ? candidateKey(current) : "";
  const start = Math.max(0, ordered.findIndex((entry) => candidateKey(entry) === currentKey) + 1);
  for (let step = 0; step < ordered.length; step += 1) {
    const entry = ordered[(start + step) % ordered.length];
    const key = candidateKey(entry);
    if (!entry || key === currentKey || silentKeys.has(key)) continue;
    return entry;
  }
  return null;
}

export function stopSilentAudioWatch(screen) {
  if (screen?.silentAudioTimer) clearInterval(screen.silentAudioTimer);
  if (screen) screen.silentAudioTimer = null;
}

export function startSilentAudioWatch(screen) {
  stopSilentAudioWatch(screen);
}
