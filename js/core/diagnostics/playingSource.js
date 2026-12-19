// A short, token-free description of the source being played, so a failure in
// the problem log says which add-on and file it was (B263).
let current = "";

function firstLine(value) {
  return String(value || "")
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .find(Boolean);
}

export function describePlayingSource(candidate, engine = "") {
  if (!candidate) return "";
  let host = "";
  try {
    host = new URL(String(candidate.url || "")).host;
  } catch (_) {
    host = "";
  }
  const name =
    firstLine(candidate.behaviorHints?.filename) ||
    firstLine(candidate.title) ||
    firstLine(candidate.description) ||
    firstLine(candidate.name);
  return [candidate.addonName, candidate.quality, name ? name.slice(0, 90) : "", host, engine]
    .filter(Boolean)
    .join(" · ");
}

export function setPlayingSource(candidate, engine = "") {
  current = describePlayingSource(candidate, engine);
}

export function getPlayingSource() {
  return current;
}
