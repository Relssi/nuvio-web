import { AUTO_DUB_ENABLED } from "../player/autoDubEnabled.js";
import { logProblem, setProblemTitle } from "../../../core/diagnostics/problemLog.js";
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
import { prefersPortugueseAudio } from "../../../core/streams/streamOrdering.js";
import { streamRepository } from "../../../data/repository/streamRepository.js";
import { findDubSources } from "../player/playerDubAudio.js";
import { installDubWarmup, prepareTitle } from "../player/dubWarmup.js";
import { Environment } from "../../../platform/environment.js";
import { flattenStreams } from "../stream/streamScreenHelpers-02-flatten-streams.js";

const START_AFTER_MS = 600;
if (AUTO_DUB_ENABLED) installDubWarmup();
let state = { id: "", status: "idle", streams: [] };
let timer = null;
let installed = false;

// Play waits until the Portuguese is ready, for a while at most (B207).
// Long enough to skip a dead dubbed source or two here, not after Play (B212).
const MAX_WAIT_MS = 120000;
const USUAL_WAIT_S = 40;
const PLAY_BUTTONS = "[data-action='playDefault'], [data-action='playFromBeginning']";
let gate = { run: null, since: 0, timer: null };
// Play pressed while it was still getting ready: opened once it is (B208).
let queued = null;

// True when the press has to wait; it is kept and run when the gate opens.
export function holdPlay(id, play) {
  if (!isPlayGated(id)) return false;
  queued = { id: state.id, play };
  paint();
  return true;
}

export function isPlayGated(id) {
  return Boolean(gate.run) && state.id === String(id || "");
}

function waitMarkup() {
  if (!gate.run) return "";
  const left = USUAL_WAIT_S - Math.round((Date.now() - gate.since) / 1000);
  const doing = queued
    ? "Vai abrir sozinho"
    : state.status === "searching"
      ? "Procurando a melhor versão"
      : "Preparando em português";
  const text =
    state.status === "searching"
      ? `${doing}…`
      : left > 3
        ? `${doing}… cerca de ${left}s`
        : `${doing}… quase pronto`;
  return `<div class="smart-play-wait" role="status"><span class="smart-play-spin" aria-hidden="true"></span>${text}</div>`;
}

// Not aria-disabled: the focus engine drops presses on those, and a press here is kept (B208).
function markButtons() {
  globalThis.document?.querySelectorAll?.(PLAY_BUTTONS).forEach((button) => {
    const waiting = Boolean(gate.run);
    button.classList?.toggle("is-smart-waiting", waiting);
    if (waiting) button.setAttribute?.("aria-busy", "true");
    else button.removeAttribute?.("aria-busy");
  });
}

function openGate() {
  clearInterval(gate.timer);
  gate = { run: null, since: 0, timer: null };
  markButtons();
  paint();
  const next = queued;
  queued = null;
  // Only for someone still looking at this movie's page.
  if (next && next.id === state.id && pageOpen(next.id)) next.play();
}

function pageOpen(id) {
  const nodes = globalThis.document?.querySelectorAll?.("[data-smart-play]") || [];
  return [...nodes].some(
    (node) => node.dataset?.smartPlay === id && node.getClientRects?.().length > 0
  );
}

function closeGate() {
  clearInterval(gate.timer);
  const run = {};
  gate = { run, since: Date.now(), timer: null };
  gate.timer = setInterval(() => {
    const here = globalThis.document?.querySelector?.("[data-smart-play]");
    if (!here) return openGate();
    if (Date.now() - gate.since > MAX_WAIT_MS) {
      logProblem(
        "O Play liberou por tempo (2 min)",
        state.status === "searching" ? "ainda procurando fontes" : "dublagem não ficou pronta"
      );
      return openGate();
    }
    markButtons();
    const node = here.querySelector(".smart-play-wait");
    if (node) node.outerHTML = waitMarkup();
  }, 1000);
  setTimeout(markButtons, 0);
}

function prepare(id) {
  if (!AUTO_DUB_ENABLED || !prefersPortugueseAudio() || !Environment.isBrowser()) return openGate();
  closeGate();
  const run = gate.run;
  if (!state.streams.length) return;
  void prepareTitle(state.streams, {
    titleId: id,
    startAt: state.startAt || 0,
    runtimeS: state.runtimeS || 0
  })
    .catch((error) => {
      logProblem("Erro ao preparar o português", error);
      return "error";
    })
    .then((outcome) => {
      if (outcome === "no-match") logProblem("Nenhuma dublagem ficou pronta antes do Play");
      if (outcome === "no-picture") logProblem("O vídeo não abriu no TorBox ao preparar");
      if (gate.run === run && state.id === id) openGate();
    });
}

function searchingNote() {
  const count = state.streams.length;
  const text = count ? `Procurando mais fontes… ${count} já encontradas` : "Procurando fontes…";
  return `<span class="smart-play-spin" aria-hidden="true"></span>${text}`;
}

function message(summary, target) {
  if (state.status === "searching" && !state.streams.length) return searchingNote();
  if (state.status === "empty") return "";
  const here = summary.find((entry) => entry.value === target);
  if (!here?.count) return state.status === "searching" ? searchingNote() : "";
  if (here.tier === 0) return "Dublado em português";
  if (here.tier === 1) return "Dublado, segundo o nome do arquivo";
  return "Sem português confirmado nessa qualidade";
}

function inner() {
  const summary = summarizeQualities(state.streams);
  const target = chosenQuality() || (state.streams.length ? automaticQuality(state.streams) : 0);
  const known = state.status === "done" || state.status === "empty";
  const chips = summary
    .filter((entry) => !known || entry.count)
    .map(
      (entry) =>
        `<button type="button" class="smart-play-chip focusable${entry.value === target ? " is-on" : ""}" data-smart-quality="${entry.value}" aria-pressed="${entry.value === target}">${entry.label}</button>`
    )
    .join("");
  return `${waitMarkup()}<div class="smart-play-chips">${chips}</div><div class="smart-play-note">${message(summary, target)}</div>`;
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
  if (!AUTO_DUB_ENABLED || !prefersPortugueseAudio()) return;
  const cachedDubs = findDubSources(null, streams).slice(0, 2);
  for (const dubSource of cachedDubs) {
    if (state.id !== id) return;
    void DirectDebridResolver.resolveDubbedAudioSource(dubSource, {
      season: null,
      episode: null
    }).catch(() => null);
  }
  // Only warms up what TorBox already has. Downloads are started by the person,
  // never by opening a page: they fill the TorBox queue (B199).
}

async function search(id) {
  try {
    // Same request the Play will make, so its answer is reused.
    // Each add-on's answer shows up as it arrives; one slow add-on no longer
    // holds the others back (B219).
    const arrived = [];
    const result = await streamRepository.getStreamsFromAllAddons("movie", id, {
      itemId: id,
      season: null,
      episode: null,
      onChunk: (chunk) => {
        if (state.id !== id || chunk?.status !== "success" || !Array.isArray(chunk.data)) return;
        arrived.push(...chunk.data);
        state.streams = flattenStreams({ status: "success", data: arrived });
        paint();
      }
    });
    if (state.id !== id) return;
    let groups = result?.status === "success" ? result.data || [] : [];
    groups = await LocalDebridAvailabilityService.annotateCachedAvailability(groups);
    if (state.id !== id) return;
    state.streams = flattenStreams({ status: "success", data: groups });
    state.status = state.streams.length ? "done" : "empty";
    if (state.streams.length) {
      void prefetchDubAudioForSynopsis(id, state.streams);
      prepare(id);
    } else {
      logProblem("Nenhuma fonte encontrada para o filme");
      openGate();
    }
  } catch (error) {
    if (state.id !== id) return;
    logProblem("A procura de fontes falhou", error);
    state.status = "empty";
    openGate();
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
      chooseQuality(Number(chip.dataset.smartQuality), state.id);
      if (state.streams.length) prepare(state.id);
      paint();
    },
    true
  );
}

// "135 min", "2h 15min" or "2h15" as seconds; 0 when not given.
export function runtimeSeconds(value) {
  const text = String(value || "").toLowerCase();
  const hours = /(\d+)\s*h/.exec(text);
  const rest = hours ? text.slice(hours.index + hours[0].length) : text;
  const minutes = /(\d+)/.exec(rest);
  return ((hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0)) * 60;
}

export function smartPlayMarkup({ id, isSeries, startAt = 0, name = "", runtime = "" }) {
  if (name && typeof document !== "undefined") setProblemTitle(name);
  if (!isSmartPlayOn() || isSeries || !id || typeof document === "undefined") return "";
  install();
  const key = String(id);
  if (state.id !== key) {
    clearTimeout(timer);
    state = {
      id: key,
      status: "searching",
      streams: [],
      startAt: Number(startAt) || 0,
      runtimeS: runtimeSeconds(runtime)
    };
    queued = null;
    if (AUTO_DUB_ENABLED && prefersPortugueseAudio() && Environment.isBrowser()) closeGate();
    timer = setTimeout(() => void search(key), START_AFTER_MS);
  } else if (gate.run) {
    state.runtimeS ||= runtimeSeconds(runtime);
    // The page was drawn again: its new buttons wait too.
    setTimeout(markButtons, 0);
  }
  return `<div class="smart-play" data-smart-play="${key.replace(/[&"<>]/g, "")}">${inner()}</div>`;
}
