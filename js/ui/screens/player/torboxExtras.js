// What TorBox can do with the file being played (website, B95): a lighter
// picture of the same file (same sound), its own subtitles drawn into the
// picture, and the opening it detected.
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
// TorBox can only draw text subtitles; disc (image) ones are ignored.
const TEXT_CODECS = /^(subrip|srt|ass|ssa|mov_text|webvtt|text)$/i;
const LANGUAGES = [
  { codes: /^(por|pt|pob)/i, label: "Português" },
  { codes: /^(eng|en)/i, label: "Inglês" },
  { codes: /^(spa|es)/i, label: "Espanhol" }
];

export function torboxMetaOf(candidate) {
  return candidate?.torboxStreamMeta || candidate?.raw?.torboxStreamMeta || null;
}

export function lighterQualities(meta) {
  const width = Number(meta?.videoWidth || 0);
  return LIGHTER.filter((entry) => width > entry.above);
}

// TorBox counts subtitles by their position among all of them.
export function textSubtitles(meta) {
  const seen = {};
  return (meta?.subtitles || [])
    .map((subtitle, index) => {
      const language = LANGUAGES.find((entry) => entry.codes.test(subtitle?.language || ""));
      if (!language || !TEXT_CODECS.test(subtitle?.codec || "")) return null;
      const forced = /forced|forçad/i.test(subtitle?.title || "");
      return { index, language: language.label, forced };
    })
    .filter(Boolean)
    .sort(
      (a, b) =>
        LANGUAGES.findIndex((entry) => entry.label === a.language) -
          LANGUAGES.findIndex((entry) => entry.label === b.language) ||
        Number(a.forced) - Number(b.forced)
    )
    .map((entry) => {
      const name = entry.forced ? `${entry.language} (só outros idiomas)` : entry.language;
      seen[name] = (seen[name] || 0) + 1;
      return { ...entry, label: seen[name] > 1 ? `${name} ${seen[name]}` : name };
    });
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

export function subtitleMarkup(meta) {
  const options = textSubtitles(meta);
  if (!options.length) return "";
  const current = meta.subtitleIndex ?? "";
  return (
    `<div class="player-audio-section">Legenda do próprio filme</div>` +
    `<div class="player-extra-row">` +
    button("data-torbox-subtitle", "", "Sem", current === "") +
    options
      .map((entry) =>
        button("data-torbox-subtitle", entry.index, entry.label, current === entry.index)
      )
      .join("") +
    `</div>`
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

export async function chooseSubtitle(screen, value) {
  const meta = torboxMetaOf(screen.getCurrentStreamCandidate?.());
  const picked = textSubtitles(meta).find((entry) => String(entry.index) === value);
  remember(screen, { subtitle: picked ? picked.label : "" });
  screen.closeSourcesPanel?.();
  screen.showAspectToast?.(picked ? "Colocando a legenda…" : "Tirando a legenda…", 2500);
  // The player's own subtitle would sit on top of the one in the picture.
  await restream(screen, { subtitleIndex: picked ? picked.index : null, ownSubtitleChosen: true });
}

// When an episode starts, the subtitle and lighter quality chosen before.
export async function applySeriesExtras(screen) {
  if (!Environment.isBrowser() || screen.params?.season == null) return;
  if (screen.seriesExtrasApplied === screen.playerMountToken) return;
  const meta = torboxMetaOf(screen.getCurrentStreamCandidate?.());
  if (!meta || !(PlayerController.video?.readyState >= 1)) return;
  screen.seriesExtrasApplied = screen.playerMountToken;
  const choice = loadSeriesChoice(screen.params.itemId) || {};
  const patch = {};
  const subtitle = choice.subtitle
    ? textSubtitles(meta).find((entry) => entry.label === choice.subtitle)
    : null;
  if (subtitle && meta.subtitleIndex !== subtitle.index) {
    Object.assign(patch, { subtitleIndex: subtitle.index, ownSubtitleChosen: true });
  }
  if (
    lighterQualities(meta).some((entry) => entry.index === choice.lighter) &&
    meta.resolutionIndex !== choice.lighter
  ) {
    patch.resolutionIndex = choice.lighter;
  }
  if (Object.keys(patch).length) await restream(screen, patch);
}
