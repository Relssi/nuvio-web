// "Escolher stream" in the gear (website, B96): every source the add-ons
// returned, picked by hand. The ones the app would not offer by itself stay in
// the list, last, saying why.
import { brokenStreamKey, hideBrokenStreams } from "../../../core/streams/brokenStreamStore.js";
import {
  isDubbedChoice,
  languageLabel,
  resolutionId,
  resolutionLabel
} from "../../../core/streams/playerQualityMenu.js";
import { saveSeriesChoice } from "../../../core/streams/seriesPreference.js";
import { sizeOf } from "../../../core/debrid/torboxDubDownload.js";
import { isReadyOnDebrid } from "./playableSources.js";
import { stopDubAudio } from "./playerDubAudio.js";

const releaseName = (source = {}) =>
  String(source.behaviorHints?.filename || source.title || source.name || "").split("\n")[0];

// Pure, for the tests: `offered` is what the app would pick from on its own.
export function buildStreamRows({ all = [], offered = [], working = all, playing = null } = {}) {
  const good = new Set(offered);
  const alive = new Set(working);
  const seen = new Set();
  return [...offered, ...all.filter((source) => !good.has(source))]
    .filter((source) => {
      const key = brokenStreamKey(source);
      if (key && seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((source) => {
      const selected = source === playing || Boolean(playing?.url && source.url === playing.url);
      const note = selected
        ? "tocando agora"
        : !alive.has(source)
          ? "falhou antes"
          : !isReadyOnDebrid(source)
            ? "o TorBox ainda não tem pronto"
            : good.has(source)
              ? ""
              : "não testado neste aparelho";
      return {
        source,
        selected,
        title: `${resolutionLabel(resolutionId(source))} · ${languageLabel(source)}`,
        name: releaseName(source),
        detail: [source.addonName, sizeOf(source), note].filter(Boolean).join(" · ")
      };
    });
}

export function streamRows(screen) {
  const all = screen.streamCandidates || [];
  return buildStreamRows({
    all,
    offered: screen.getOrderedStreamCandidates(),
    working: hideBrokenStreams(all),
    playing: screen.getCurrentStreamCandidate?.() || null
  });
}

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function streamListMarkup(rows = []) {
  return rows
    .map(
      (row, index) =>
        `<button type="button" class="player-audio-row${row.selected ? " selected" : ""}" data-stream-row="${index}" data-native-click>` +
        `<span class="player-audio-title">${escape(row.title)}</span>` +
        `<span class="player-stream-name">${escape(row.name)}</span>` +
        `<span class="player-audio-detail">${escape(row.detail)}</span></button>`
    )
    .join("");
}

export async function chooseStream(screen, row) {
  if (!row) return;
  screen.closeSourcesPanel?.();
  if (screen.dubAudio || screen.dubAudioLoading) stopDubAudio(screen);
  screen.borrowedAudioKey = "";
  screen.audioIntent = { kind: isDubbedChoice(row.source) ? "pt" : "original" };
  // Series: the next episodes follow this choice (B91).
  if (screen.params?.season != null) {
    saveSeriesChoice(screen.params.itemId, {
      audio: screen.audioIntent.kind,
      resolution: resolutionId(row.source),
      addon: row.source.addonName
    });
  }
  screen.rearmSourceFallback?.(row.source);
  await screen.playStreamCandidate(row.source, { preservePlaybackState: true });
}
