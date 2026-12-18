// The "Streams" window (the one Episodes opens) is also what the player's stream
// button shows, for the title playing now (website, B99). The filters live at
// the top of its list.
import { hideBrokenStreams } from "../../../core/streams/brokenStreamStore.js";
import { isDubbedChoice, resolutionId } from "../../../core/streams/playerQualityMenu.js";
import { saveSeriesChoice } from "../../../core/streams/seriesPreference.js";
import { stopDubAudio } from "./playerDubAudio.js";
import {
  SORTS,
  activeCount,
  applyFilters,
  filterGroups,
  loadFilters,
  saveFilters
} from "./playerStreamFilters.js";

// A movie has no episode list: the window is about what is playing.
export function streamWindowTarget(screen) {
  if (screen.episodes?.length) return screen.episodes[screen.episodePanelIndex] || null;
  const id = String(screen.params?.videoId || screen.params?.itemId || "");
  if (!id) return null;
  return {
    id,
    season: screen.params?.season ?? null,
    episode: screen.params?.episode ?? null,
    title: screen.params?.playerTitle || ""
  };
}

export const isPlayingTarget = (screen, target) =>
  !screen.episodes?.length || Boolean(screen.isEpisodePanelCurrentEpisode(target));

// What can be listed before the new search answers.
export function knownStreams(screen, target, cacheKey) {
  const cached = screen.streamCandidatesByVideoId?.get?.(cacheKey) || [];
  const playing = target && isPlayingTarget(screen, target) ? screen.streamCandidates || [] : [];
  return hideBrokenStreams([...playing, ...cached]);
}

export async function openStreamWindow(screen) {
  if (screen.episodePanelVisible && screen.episodePanelMode === "streams") {
    screen.hideEpisodePanel();
    return;
  }
  screen.closeSourcesPanel?.();
  screen.closeChaptersPanel?.({ restoreFocus: false });
  screen.subtitleDialogVisible = false;
  screen.audioDialogVisible = false;
  screen.speedDialogVisible = false;
  const current = (screen.episodes || []).findIndex((entry) =>
    screen.isEpisodePanelCurrentEpisode(entry)
  );
  if (current >= 0) screen.episodePanelIndex = current;
  screen.episodePanelVisible = true;
  screen.updateModalBackdrop();
  screen.setControlsVisible(true, { focus: false });
  screen.renderSubtitleDialog();
  screen.renderAudioDialog();
  screen.renderSpeedDialog();
  await screen.openEpisodeStreamsView();
}

const rowsOf = (streams) => streams.map((source) => ({ source }));

export function filterWindowStreams(screen, streams) {
  const filters = (screen.streamFilters ||= loadFilters());
  return applyFilters(rowsOf(streams), filters).map((row) => row.source);
}

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const chip = (group, value, label, selected) =>
  `<button type="button" class="player-filter-chip${selected ? " selected" : ""}" data-filter-group="${group}" data-filter-value="${escape(value)}" aria-pressed="${selected}" data-native-click>${escape(label)}</button>`;

const line = (label, chips) =>
  `<div class="player-filter-line"><span class="player-filter-label">${label}</span><div class="player-filter-chips">${chips}</div></div>`;

// Folded until asked for: the list is what people open this window to see.
export function windowFilterMarkup(screen, streams = []) {
  if (!streams.length) return "";
  const filters = (screen.streamFilters ||= loadFilters());
  const count = activeCount(filters);
  const shown = applyFilters(rowsOf(streams), filters).length;
  const lines = screen.streamFiltersOpen
    ? filterGroups(rowsOf(streams), filters)
        .filter((group) => group.id !== "addon") // the window has its own add-on chips
        .map((group) =>
          line(
            group.label,
            chip(group.id, "", "Todos", !filters[group.id]) +
              group.options.map((o) => chip(group.id, o.value, o.label, o.selected)).join("")
          )
        )
        .join("") +
      line(
        "Ordem",
        SORTS.map((o) => chip("sort", o.id, o.label, (filters.sort || "") === o.id)).join("")
      )
    : "";
  return (
    `<div class="player-filter-bar">` +
    chip(
      "open",
      "",
      `Filtros${count ? ` (${count})` : ""} ${screen.streamFiltersOpen ? "▴" : "▾"}`,
      false
    ) +
    (count ? chip("clear", "", "Limpar", false) : "") +
    `<span class="player-filter-count">${shown} de ${streams.length} fontes</span></div>${lines}`
  );
}

export function changeWindowFilter(screen, group, value) {
  if (group === "open") screen.streamFiltersOpen = !screen.streamFiltersOpen;
  else {
    // An add-on picked on the old list must not hide things here unseen.
    const filters = group === "clear" ? {} : { ...screen.streamFilters, addon: "", [group]: value };
    screen.streamFilters = filters;
    saveFilters(filters);
  }
  screen.renderEpisodePanel();
}

export function bindWindowFilters(screen, panel) {
  panel.querySelectorAll("[data-filter-group]").forEach((button) => {
    button.onclick = (event) => {
      event.stopPropagation();
      changeWindowFilter(screen, button.dataset.filterGroup, button.dataset.filterValue);
    };
  });
}

// Picking a source for what is already playing swaps it in place, keeping the
// position.
export async function playWindowStream(screen, source) {
  screen.hideEpisodePanel();
  if (screen.dubAudio || screen.dubAudioLoading) stopDubAudio(screen);
  screen.borrowedAudioKey = "";
  screen.audioIntent = { kind: isDubbedChoice(source) ? "pt" : "original" };
  // Series: the next episodes follow this choice (B91).
  if (screen.params?.season != null) {
    saveSeriesChoice(screen.params.itemId, {
      audio: screen.audioIntent.kind,
      resolution: resolutionId(source),
      addon: source.addonName
    });
  }
  screen.streamCandidates = [...new Set([...(screen.streamCandidates || []), source])];
  screen.rearmSourceFallback?.(source);
  await screen.playStreamCandidate(source, { preservePlaybackState: true });
}
