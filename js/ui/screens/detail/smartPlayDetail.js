// Play automático (B196, em teste): as qualidades embaixo do Assistir, e a
// procura das fontes enquanto a sinopse é lida. Só leitura: conferir o áudio no
// TorBox cria um torrent, e isso fica para depois do Assistir (smartPlayDub).
import {
  automaticQuality,
  chooseQuality,
  chosenQuality,
  isSmartPlayOn,
  summarizeQualities
} from "../../../core/streams/smartPlay.js";
import { LocalDebridAvailabilityService } from "../../../core/debrid/localDebridAvailabilityService.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { dubDownloads, seedsOf, startDubDownload } from "../../../core/debrid/torboxDubDownload.js";
import { prefersPortugueseAudio } from "../../../core/streams/streamOrdering.js";
import { streamRepository } from "../../../data/repository/streamRepository.js";
import { findDubSources } from "../player/playerDubAudio.js";
import { flattenStreams } from "../stream/streamScreenHelpers-02-flatten-streams.js";

const START_AFTER_MS = 600;
let state = { id: "", status: "idle", streams: [] };
let timer = null;
let installed = false;

function message(summary, target) {
  if (state.status === "searching" && !state.streams.length) return "Procurando...";
  if (state.status === "empty") return "";
  const here = summary.find((entry) => entry.value === target);
  if (!here?.count) return state.status === "searching" ? "Procurando..." : "";
  if (here.tier === 0) return "Dublado em português";
  if (here.tier === 1) return "Dublado, segundo o nome do arquivo";
  return "Sem português confirmado nessa qualidade";
}

function inner() {
  const summary = summarizeQualities(state.streams);
  const target = chosenQuality() || (state.streams.length ? automaticQuality(state.streams) : 0);
  const known = state.status === "done";
  const chips = summary
    .filter((entry) => !known || entry.count)
    .map(
      (entry) =>
        `<button type="button" class="smart-play-chip focusable${entry.value === target ? " is-on" : ""}" data-smart-quality="${entry.value}" aria-pressed="${entry.value === target}">${entry.label}</button>`
    )
    .join("");
  return `<div class="smart-play-chips">${chips}</div><div class="smart-play-note">${message(summary, target)}</div>`;
}

function paint() {
  const id = state.id;
  globalThis.document?.querySelectorAll("[data-smart-play]").forEach((node) => {
    if (node.dataset.smartPlay !== id) return;
    const focusedVal =
      node.querySelector?.(".smart-play-chip.focused")?.dataset?.smartQuality || "";
    node.innerHTML = inner();
    if (focusedVal) {
      const nextFocused = node.querySelector?.(`[data-smart-quality="${focusedVal}"]`);
      if (nextFocused) {
        nextFocused.classList.add("focused");
        nextFocused.focus?.({ preventScroll: true });
      }
    }
  });
}

async function prefetchDubAudioForSynopsis(id, streams) {
  if (!prefersPortugueseAudio()) return;
  const cachedDubs = findDubSources(null, streams).slice(0, 2);
  for (const dubSource of cachedDubs) {
    if (state.id !== id) return;
    void DirectDebridResolver.resolveStream(dubSource, {
      itemId: id,
      season: null,
      episode: null
    }).catch(() => null);
  }
  const summary = summarizeQualities(streams);
  const target = chosenQuality() || (streams.length ? automaticQuality(streams) : 0);
  const here = summary.find((entry) => entry.value === target);
  if (here && here.tier <= 1) return;
  const candidates = dubDownloads(id, 4).filter(
    (entry) => !entry.state || entry.state.status === "failed"
  );
  const withSeeds = candidates.filter((entry) => {
    const seeds = seedsOf(entry.stream);
    return seeds == null || seeds > 0;
  });
  const toStart = (withSeeds.length ? withSeeds : candidates).slice(0, 2);
  for (const entry of toStart) {
    if (state.id !== id) return;
    void startDubDownload(id, entry.stream).catch(() => null);
  }
}

async function search(id) {
  try {
    // Same request the Play will make, so its answer is reused.
    const result = await streamRepository.getStreamsFromAllAddons("movie", id, {
      itemId: id,
      season: null,
      episode: null
    });
    if (state.id !== id) return;
    let groups = result?.status === "success" ? result.data || [] : [];
    groups = await LocalDebridAvailabilityService.annotateCachedAvailability(groups);
    if (state.id !== id) return;
    state.streams = flattenStreams({ status: "success", data: groups });
    state.status = state.streams.length ? "done" : "empty";
    if (state.streams.length) {
      void prefetchDubAudioForSynopsis(id, state.streams);
    }
  } catch (_) {
    if (state.id !== id) return;
    state.status = "empty";
  }
  paint();
}

function install() {
  if (installed) return;
  installed = true;
  document.addEventListener(
    "click",
    (event) => {
      const chip = event.target?.closest?.("[data-smart-quality]");
      if (!chip) return;
      event.preventDefault();
      event.stopPropagation();
      chooseQuality(Number(chip.dataset.smartQuality));
      paint();
    },
    true
  );
}

export function smartPlayMarkup({ id, isSeries }) {
  if (!isSmartPlayOn() || isSeries || !id || typeof document === "undefined") return "";
  install();
  const key = String(id);
  if (state.id !== key) {
    clearTimeout(timer);
    state = { id: key, status: "searching", streams: [] };
    timer = setTimeout(() => void search(key), START_AFTER_MS);
  }
  return `<div class="smart-play" data-smart-play="${key.replace(/[&"<>]/g, "")}">${inner()}</div>`;
}
