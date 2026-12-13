// What TorBox can do with the file being played (website, B95): a lighter
// picture of the same file (same sound), and the opening it detected.
import { Environment } from "../../../platform/environment.js";
import { PlayerController } from "../../../core/player/playerController.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { loadSeriesChoice, saveSeriesChoice } from "../../../core/streams/seriesPreference.js";

// Chosen resolution index of TorBox: 3 = 480p, 4 = 720p, 5 = 1080p.
const LIGHTER = [
  { index: 5, label: "1080p", above: 2000 },
  { index: 4, label: "720p", above: 1300 },
  { index: 3, label: "480p", above: 900 }
];
export function torboxMetaOf(candidate) {
  return candidate?.torboxStreamMeta || candidate?.raw?.torboxStreamMeta || null;
}

export function lighterQualities(meta) {
  const width = Number(meta?.videoWidth || 0);
  return LIGHTER.filter((entry) => width > entry.above);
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

function button(attribute, value, label, selected) {
  return (
    `<button type="button" class="player-extra-btn${selected ? " selected" : ""}" ` +
    `${attribute}="${value}" data-native-click>${label}</button>`
  );
}

export function qualityMarkup(meta) {
  const options = lighterQualities(meta);
  if (!options.length) return "";
  const current = meta.resolutionIndex ?? "";
  return (
    `<div class="player-audio-section">Mesmo arquivo, mais leve</div>` +
    button("data-torbox-quality", "", "Original", current === "") +
    options
      .map((entry) =>
        button("data-torbox-quality", entry.index, entry.label, current === entry.index)
      )
      .join("")
  );
}

// Asks TorBox for the same file again with the new choice, at the same moment.
export async function restream(screen, patch) {
  const candidate = screen.getCurrentStreamCandidate?.() || null;
  const meta = torboxMetaOf(candidate);
  if (!meta || typeof screen.playStreamByUrl !== "function") return false;
  // A copy: the original is also kept by the resolver for the next opening,
  // which plays the untouched file and must not show these choices as made.
  const next = { ...meta, ...patch };
  candidate.torboxStreamMeta = next;
  const result = await DirectDebridResolver.switchTorboxAudioTrack(
    next,
    Number(next.selectedAudioIndex) || 0
  ).catch(() => null);
  if (result?.status !== "success" || !result.url) {
    candidate.torboxStreamMeta = meta;
    screen.showAspectToast?.("O TorBox não conseguiu fazer essa troca", 3000);
    return false;
  }
  candidate.url = result.url;
  candidate.mimeType = result.mimeType;
  await screen.playStreamByUrl(result.url, {
    preservePlaybackState: true,
    sourceCandidate: candidate
  });
  return true;
}

function remember(screen, patch) {
  if (screen.params?.season != null) saveSeriesChoice(screen.params.itemId, patch);
}

export async function chooseQuality(screen, value) {
  const resolutionIndex = value === "" ? null : Number(value);
  remember(screen, { lighter: resolutionIndex });
  screen.closeSourcesPanel?.();
  screen.showAspectToast?.("Trocando a qualidade…", 2500);
  await restream(screen, { resolutionIndex });
}

// When an episode starts, the lighter quality chosen before.
export async function applySeriesExtras(screen) {
  if (!Environment.isBrowser() || screen.params?.season == null) return;
  if (screen.seriesExtrasApplied === screen.playerMountToken) return;
  const meta = torboxMetaOf(screen.getCurrentStreamCandidate?.());
  if (!meta || !(PlayerController.video?.readyState >= 1)) return;
  screen.seriesExtrasApplied = screen.playerMountToken;
  const choice = loadSeriesChoice(screen.params.itemId) || {};
  if (
    lighterQualities(meta).some((entry) => entry.index === choice.lighter) &&
    meta.resolutionIndex !== choice.lighter
  ) {
    await restream(screen, { resolutionIndex: choice.lighter });
  }
}
