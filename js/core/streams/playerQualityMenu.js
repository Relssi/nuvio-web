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
  return id === "all" ? "Todas" : RESOLUTIONS.find((entry) => entry.id === id)?.label || id;
}

export function availableResolutions(streams = []) {
  const present = new Set(streams.map(resolutionId));
  return RESOLUTIONS.filter((entry) => present.has(entry.id)).map((entry) => entry.id);
}

export function isDubbedChoice(stream) {
  return dubRank(stream) <= 2;
}

// 0: TorBox confirmed a Portuguese track; 1: the name says dubbed; 2: the name
// only says "Dual". Only the first one is a fact (B78).
export function languageLabel(stream) {
  const rank = dubRank(stream);
  if (rank === 0) return "Dublado (Português)";
  if (rank === 1) return "Dublado? (pelo nome)";
  if (rank === 2) return "Dual (a conferir)";
  return "Original";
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
