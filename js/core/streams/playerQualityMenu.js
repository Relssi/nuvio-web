// The player's source panel as two simple choices (B66): the resolutions that
// exist, then the languages that exist in that resolution. Each language is one
// source: the first of the list, or the one playing now.
import { dubRank, streamResolutionScore } from "./streamOrdering.js";

const RESOLUTIONS = [
  { id: "res-2160", label: "4K" },
  { id: "res-1080", label: "1080p" },
  { id: "res-720", label: "720p" },
  { id: "res-other", label: "Outra" }
];

export function resolutionId(stream = {}) {
  const score = streamResolutionScore(stream);
  if (score >= 2160) return "res-2160";
  if (score >= 1080) return "res-1080";
  if (score >= 720) return "res-720";
  return "res-other";
}

export function resolutionLabel(id) {
  return RESOLUTIONS.find((entry) => entry.id === id)?.label || id;
}

export function availableResolutions(streams = []) {
  const present = new Set(streams.map(resolutionId));
  return RESOLUTIONS.filter((entry) => present.has(entry.id)).map((entry) => entry.id);
}

export function isDubbedChoice(stream) {
  return dubRank(stream) <= 2;
}

export function languageLabel(stream) {
  return isDubbedChoice(stream) ? "Dublado (Português)" : "Original (sem dublagem)";
}

export function languageChoices(streams = [], resolution, playing = null) {
  const inResolution = streams.filter((stream) => resolutionId(stream) === resolution);
  return [true, false]
    .map((dubbed) => {
      const group = inResolution.filter((stream) => isDubbedChoice(stream) === dubbed);
      return group.find((stream) => playing?.url && stream.url === playing.url) || group[0];
    })
    .filter(Boolean);
}

// The resolution shown when the panel has none chosen: the one playing now.
export function chosenResolution(selected, streams = [], playing = null) {
  const available = availableResolutions(streams);
  if (available.includes(selected)) return selected;
  const current = playing ? resolutionId(playing) : "";
  return available.includes(current) ? current : available[0] || "";
}
