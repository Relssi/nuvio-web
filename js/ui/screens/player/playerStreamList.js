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
import {
  SORTS,
  activeCount,
  applyFilters,
  filterGroups,
  loadFilters,
  saveFilters
} from "./playerStreamFilters.js";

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

const chip = (group, value, label, selected) =>
  `<button type="button" class="player-filter-chip${selected ? " selected" : ""}" data-filter-group="${group}" data-filter-value="${escape(value)}" aria-pressed="${selected}" data-native-click>${escape(label)}</button>`;

const filterLine = (label, chips) =>
  `<div class="player-filter-line"><span class="player-filter-label">${label}</span><div class="player-filter-chips">${chips}</div></div>`;

// The whole "Escolher stream" body. `rows` is what is on screen, in order: the
// buttons point into it.
export function streamPanel(screen, allRows) {
  const filters = (screen.streamFilters ||= loadFilters());
  // Short screens (a phone on its side) start with the filters folded.
  const open = (screen.streamFiltersOpen ??=
    !globalThis.matchMedia?.("(max-height: 599px)").matches);
  const rows = applyFilters(allRows, filters);
  const count = activeCount(filters);
  const lines = open
    ? filterGroups(allRows, filters)
        .map((group) =>
          filterLine(
            group.label,
            chip(group.id, "", "Todos", !filters[group.id]) +
              group.options.map((o) => chip(group.id, o.value, o.label, o.selected)).join("")
          )
        )
        .join("") +
      filterLine(
        "Ordem",
        SORTS.map((o) => chip("sort", o.id, o.label, (filters.sort || "") === o.id)).join("")
      )
    : "";
  const bar =
    `<div class="player-filter-bar">` +
    chip("open", "", `Filtros${count ? ` (${count})` : ""} ${open ? "▴" : "▾"}`, false) +
    (count ? chip("clear", "", "Limpar", false) : "") +
    `<span class="player-filter-count">${rows.length} de ${allRows.length}</span></div>`;
  const none =
    allRows.length && !rows.length
      ? `<div class="player-sources-empty">Nenhum stream com esses filtros</div>`
      : "";
  return { rows, markup: `${bar}${lines}${none}${streamListMarkup(rows)}` };
}

export function changeFilter(screen, group, value) {
  if (group === "open") screen.streamFiltersOpen = !screen.streamFiltersOpen;
  else {
    const filters = group === "clear" ? {} : { ...screen.streamFilters, [group]: value };
    screen.streamFilters = filters;
    saveFilters(filters);
  }
  screen.renderSourcesPanel();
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
