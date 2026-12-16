// Play automático (B196, em teste): as qualidades embaixo do Assistir, e a
// procura das fontes e do áudio em português enquanto a sinopse é lida.
import {
  automaticQuality,
  chooseQuality,
  chosenQuality,
  isSmartPlayOn,
  summarizeQualities
} from "../../../core/streams/smartPlay.js";
import { LocalDebridAvailabilityService } from "../../../core/debrid/localDebridAvailabilityService.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { dubProbeKey, getDubProbe } from "../../../core/debrid/torboxDubProbeStore.js";
import { streamRepository } from "../../../data/repository/streamRepository.js";
import { dubRank } from "../../../core/streams/streamOrdering.js";
import { flattenStreams } from "../stream/streamScreenHelpers-02-flatten-streams.js";

const START_AFTER_MS = 600;
const MAX_CHECKS = 6;
let state = { id: "", status: "idle", streams: [] };
let timer = null;
let installed = false;

function message(summary, target) {
  if (state.status === "searching" && !state.streams.length) return "Procurando...";
  if (state.status === "empty") return "";
  const here = summary.find((entry) => entry.value === target);
  if (!here?.count) return state.status === "searching" ? "Procurando..." : "";
  if (here.tier === 0) return "Dublado em português";
  if (state.status === "searching") return "Conferindo o áudio...";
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
        `<button type="button" class="smart-play-chip${entry.value === target ? " is-on" : ""}" data-smart-quality="${entry.value}" aria-pressed="${entry.value === target}">${entry.label}</button>`
    )
    .join("");
  return `<div class="smart-play-chips">${chips}</div><div class="smart-play-note">${message(summary, target)}</div>`;
}

function paint() {
  const id = state.id;
  globalThis.document?.querySelectorAll("[data-smart-play]").forEach((node) => {
    if (node.dataset.smartPlay === id) node.innerHTML = inner();
  });
}

function stillLooking(id) {
  return (
    state.id === id &&
    Array.from(document.querySelectorAll("[data-smart-play]")).some(
      (node) => node.dataset.smartPlay === id && node.getClientRects().length
    )
  );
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
    paint();
    const seen = new Set();
    const queue = state.streams
      .filter((stream) => {
        const key = dubProbeKey(stream);
        if (!key || seen.has(key) || getDubProbe(stream) !== null) return false;
        seen.add(key);
        return String(stream.debridCacheStatus?.state || "").toUpperCase() === "CACHED";
      })
      .sort((a, b) => dubRank(a) - dubRank(b))
      .slice(0, MAX_CHECKS);
    for (const stream of queue) {
      if (!stillLooking(id)) break;
      await DirectDebridResolver.probePreferredAudio(stream).catch(() => null);
      paint();
    }
    if (state.id !== id) return;
    state.status = state.streams.length ? "done" : "empty";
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
