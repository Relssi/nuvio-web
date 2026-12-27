import { logProblem, setProblemTitle } from "../../../core/diagnostics/problemLog.js";
import { AUTO_DUB_ENABLED, movieDubEnabledFor } from "./autoDubEnabled.js";
import { MovieDubSync, canSyncMovieDub } from "./movieDubSync.js";
import {
  playTicketFor,
  ticketVoiceLink,
  ticketVoiceScore
} from "../../../core/streams/playTicket.js";
import { dubElementTag, isDubPrepared } from "./dubPrepared.js";
import { isTvBrowser } from "../../../core/diagnostics/liteMode.js";
import { dubPairKey, recallDubOffset, rememberDubOffset } from "./dubOffsetMemory.js";
// Player side of "dubbed audio from another source" (B37, beta, browser).
// The "Dub β" button shows when the playing source is not known to be dubbed
// and the source list has a dubbed one. Pressing it plays the dubbed sound
// (dubAudioSync.js) next to the current picture and opens a small panel with
// -0.5 s / +0.5 s and "Desligar".
import { Environment } from "../../../platform/environment.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import {
  dubRank,
  preferDubbedStreams,
  streamResolutionScore,
  prefersPortugueseAudio
} from "../../../core/streams/streamOrdering.js";
import {
  DubAudioSync,
  canAutoSyncDub,
  canUseAudioEngine,
  getDubAudioContext
} from "./dubAudioSync.js";
import { PlayerController } from "../../../core/player/playerController.js";
import { Router } from "../../navigation/routerState.js";
import {
  requestDubCheck,
  requestDubOffset,
  requestRemuxStatus,
  newMeasureJob,
  requestDubProgress,
  requestRemuxStream,
  cleanDubPieces,
  stopDubMeasures,
  stopRemuxSession,
  wakeRemuxServer
} from "./remuxDubClient.js";
import { endRemuxDub, remuxExperimentApplies, tryServerRemuxDub } from "./remuxDubExperiment.js";
import { resolutionId } from "../../../core/streams/playerQualityMenu.js";
import { ALIGNED_DUB_STEPS, DubStageTracker, NO_DUB_STAGE, PLAIN_DUB_STEPS } from "./dubStages.js";
import { closeDubCutNotice, showDubCutNotice } from "./dubCutNotice.js";
import { brokenStreamKey } from "../../../core/streams/brokenStreamStore.js";
import { saveSeriesChoice } from "../../../core/streams/seriesPreference.js";

const MAX_DUB_TRIES = 4;
// B305: the server's dub stops looking for a voice after this long.
const ALIGNED_SEARCH_LIMIT_MS = 180000;

// Sources already found to be another film or cut (B43), per stream key.
function streamKey(stream = {}) {
  const hash = String(stream.infoHash || stream.clientResolve?.infoHash || "").toLowerCase();
  return hash
    ? `${hash}:${stream.fileIdx ?? ""}`
    : String(stream.id || stream.url || stream.title || "");
}

// The voice the movie's page left open for this title, itself: the player's own
// list can name the same source differently, and would load another one (B212).
export function preparedVoiceFirst(screen, sources, ready = isDubPrepared) {
  const ticket = playTicketFor(screen?.params?.itemId);
  if (!ticket || !ready(ticket.link)) return sources;
  return [
    ticket.voice,
    ...sources.filter((source) => !ticket.voiceKey || brokenStreamKey(source) !== ticket.voiceKey)
  ];
}

function rejectedSet(screen) {
  if (!screen) return new Set();
  if (!(screen.dubRejected instanceof Set)) screen.dubRejected = new Set();
  return screen.dubRejected;
}

const PANEL_ID = "nuvio-dub-audio-panel";

function releaseFamily(stream = {}) {
  const text = [stream?.title, stream?.name, stream?.description, stream?.behaviorHints?.filename]
    .map((value) => String(value || "").toLowerCase())
    .join(" ");
  if (/remux/.test(text)) return "remux";
  if (/blu-?ray|bdrip|brrip/.test(text)) return "bluray";
  if (/web-?dl|webrip|\bweb\b/.test(text)) return "web";
  return "";
}

function sameStream(left, right) {
  if (!left || !right) return false;
  if (left === right) return true;
  if (left.id && right.id && left.id === right.id) return true;
  const leftHash = String(left.infoHash || left.clientResolve?.infoHash || "").toLowerCase();
  const rightHash = String(right.infoHash || right.clientResolve?.infoHash || "").toLowerCase();
  return (
    Boolean(leftHash) &&
    leftHash === rightHash &&
    (left.fileIdx ?? null) === (right.fileIdx ?? null)
  );
}

// Best dubbed source to borrow the sound from: dubbed first, and among those
// the same kind of release as the movie playing (WEB-DL with WEB-DL...), which
// usually means the same cut and speed.
function streamText(stream = {}) {
  return [
    stream.title,
    stream.name,
    stream.description,
    stream.behaviorHints?.filename,
    stream.raw?.title
  ]
    .map((value) => String(value || ""))
    .join(" ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function titleWords(title = "") {
  return String(title || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !["the", "and", "for", "dos", "das"].includes(word));
}

// Best dubbed source to borrow the sound from (B42): sources whose name has
// the same title as the movie playing first (an addon can list another film
// or edition), then the same kind of release (WEB-DL with WEB-DL...), then
// the usual dubbed-first order.
export function findDubSource(current = null, candidates = [], options = {}) {
  return findDubSources(current, candidates, options)[0] || null;
}

// All usable dubbed sources, best first (B43: tried in order until one has
// the same duration as the movie).
// The dub is looked for in this add-on order; any other add-on comes after (B280).
export const DUB_ADDON_ORDER = ["fenixflix", "froststream", "meteor", "torrentio"];

export function dubAddonRank(stream = {}) {
  const name = String(stream?.addonName || stream?.addon || "").toLowerCase();
  const index = DUB_ADDON_ORDER.findIndex((addon) => name.includes(addon));
  return index === -1 ? DUB_ADDON_ORDER.length : index;
}

export function findDubSources(
  current = null,
  candidates = [],
  { title = "", rejected = null, season = null, episode = null } = {}
) {
  const dubbed = preferDubbedStreams(candidates, { enabled: true }).filter(
    (stream) =>
      dubRank(stream) <= 2 &&
      !sameStream(stream, current) &&
      (/^https?:\/\//i.test(String(stream?.url || "").trim()) ||
        DirectDebridResolver.canResolveStream(stream)) &&
      !(rejected && rejected.has(streamKey(stream)))
  );
  if (!dubbed.length) return [];
  const words = titleWords(title);
  const family = releaseFamily(current);
  const score = (stream) => {
    const text = streamText(stream);
    const sameTitle = words.length > 0 && words.every((word) => text.includes(word));
    // A voice whose delay was already found for this picture goes first (B205).
    const prepared =
      current && recallDubOffset(dubPairKey(current, stream, { season, episode }))?.server;
    return (
      ticketVoiceScore(stream) +
      (prepared ? 4 : 0) +
      (sameTitle ? 2 : 0) +
      (family && releaseFamily(stream) === family ? 1 : 0)
    );
  };
  return dubbed
    .map((stream, index) => ({ stream, index, score: score(stream) }))
    .sort(
      (left, right) =>
        dubAddonRank(left.stream) - dubAddonRank(right.stream) ||
        right.score - left.score ||
        left.index - right.index
    )
    .map((entry) => entry.stream);
}

// Only confirmed/declared Portuguese direct links, or cached torrents whose
// Portuguese track can be verified by the resolver. Do not start downloads.
export function findMovieDubSources(screen, current = screen?.getCurrentStreamCandidate?.()) {
  const candidates = findDubSources(current, screen?.streamCandidates || [], {
    title: screen?.params?.playerTitle || "",
    rejected: screen?.dubRejected || null
  }).filter((stream) => {
    if (screen?.dubFailed?.has(brokenStreamKey(stream))) return false;
    const direct = /^https?:\/\//i.test(String(stream.url || ""));
    const languages = [
      ...(Array.isArray(stream.languages) ? stream.languages : []),
      ...(Array.isArray(stream.parsed?.languages) ? stream.parsed.languages : []),
      stream.language,
      stream.lang
    ];
    const portuguese =
      dubRank(stream) <= 1 ||
      languages.some((language) =>
        /^(pt|pt-br|pt_br|pob|por|portuguese|português)$/i.test(String(language || ""))
      ) ||
      /\b(?:jp|en|eng|es)\s*\/\s*pt\b|\bpt\s*\/\s*(?:jp|en|eng|es)\b/i.test(streamText(stream));
    return direct
      ? portuguese && dubRank(stream) !== 4 && streamResolutionScore(stream) <= 1080
      : String(stream.debridCacheStatus?.state || "").toUpperCase() === "CACHED";
  });
  // Torrent donors are resolved at 144p; direct donors are limited to Full HD
  // or below, so the second video does not compete with the 4K picture.
  return candidates;
}

export function canOfferDubAudio(screen) {
  if (!AUTO_DUB_ENABLED || !Environment.isBrowser() || !prefersPortugueseAudio()) return false;
  if (screen?.dubAudio?.active || screen?.dubAudioLoading) return true;
  const current = screen?.getCurrentStreamCandidate?.() || null;
  if (!current || dubRank(current) <= 1) return false;
  return Boolean(
    findDubSource(current, screen?.streamCandidates || [], {
      title: screen?.params?.playerTitle || "",
      rejected: rejectedSet(screen)
    })
  );
}

export function isDubAudioActive(screen) {
  return Boolean(screen?.dubAudio?.active || screen?.dubAudioLoading);
}

function formatLength(seconds) {
  const minutes = Math.round(Number(seconds) / 60);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h${String(minutes % 60).padStart(2, "0")}` : `${minutes}min`;
}

// Why no dub fit (B202): the two lengths tell the person it is another film.
// B308: what the person reads when the automatic dub of a movie did not work.
export const AUTO_DUB_UNAVAILABLE =
  "Dublagem automática indisponível. Confira se há uma fonte com dublagem nativa";

export function mismatchMessage(error) {
  const main = Number(error?.mainDuration);
  const dub = Number(error?.dubDuration);
  if (!(main > 0) || !(dub > 0)) {
    return "As fontes dubladas da lista são de outra versão do filme (duração diferente)";
  }
  return `Este vídeo tem ${formatLength(main)} e o dublado tem ${formatLength(dub)}. Parece ser outro filme ou outra versão.`;
}

// An addon lists the same file on several servers under one name, and the menu
// shows them as one voice (B202). When a server is down the next one is tried.
const MAX_MIRRORS = 6;
export function withMirrors(sources = [], candidates = []) {
  const list = [];
  for (const source of sources) {
    list.push(source);
    const key = brokenStreamKey(source);
    if (!key || !source?.url) continue;
    const urls = new Set([source.url]);
    for (const other of candidates) {
      if (urls.size >= MAX_MIRRORS) break;
      if (!other?.url || urls.has(other.url) || brokenStreamKey(other) !== key) continue;
      urls.add(other.url);
      list.push(other);
    }
  }
  return list;
}

function removePanel() {
  const panel = globalThis.document?.getElementById?.(PANEL_ID);
  panel?.__cleanup?.();
  panel?.remove();
}

export function toggleDubPanel(screen) {
  const panel = globalThis.document?.getElementById?.(PANEL_ID);
  if (!panel) return;
  panel.__open = !panel.__open;
  screen?.uiRefs?.controlButtons
    ?.querySelector('[data-action="dubSettings"]')
    ?.setAttribute("aria-expanded", String(panel.__open));
  if (panel.__open) screen?.resetControlsAutoHide?.();
  if (panel.__open) panel.__position?.();
  panel.__sync?.();
  if (panel.__open) panel.__focusFirst?.();
  else screen?.uiRefs?.controlButtons?.querySelector('[data-action="dubSettings"]')?.focus?.();
}

export function isDubPanelOpen() {
  return Boolean(globalThis.document?.getElementById?.(PANEL_ID)?.__open);
}

export function handleDubPanelKey(screen, event, keyCode, isBack, isSelect) {
  const panel = globalThis.document?.getElementById?.(PANEL_ID);
  if (!panel?.__open) return false;
  if (![37, 38, 39, 40].includes(keyCode) && !isBack && !isSelect) return false;
  event?.preventDefault?.();
  event?.stopImmediatePropagation?.();
  if (isBack) {
    toggleDubPanel(screen);
    return true;
  }
  const buttons = panel.__buttons?.() || [];
  if (!buttons.length) return true;
  if (isSelect) {
    (buttons.includes(document.activeElement) ? document.activeElement : buttons[0]).click();
    return true;
  }
  const index = buttons.indexOf(document.activeElement);
  const delta = keyCode === 37 || keyCode === 38 ? -1 : 1;
  buttons[Math.max(0, Math.min(buttons.length - 1, index + delta))].focus();
  return true;
}

function formatOffset(value) {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1).replace(".", ",")}s`;
}

function showPanel(screen) {
  removePanel();
  const panel = document.createElement("div");
  panel.id = PANEL_ID;
  panel.className = "nuvio-dub-panel";
  // Its buttons handle their own clicks (FocusEngine leaves them alone, B47).
  panel.setAttribute("data-native-click", "");
  panel.style.cssText = [
    "position:fixed",
    "bottom:calc(100px + env(safe-area-inset-bottom, 0px))",
    "right:16px",
    "z-index:2147483000",
    "display:none",
    "align-items:center",
    "gap:6px",
    "flex-wrap:wrap",
    "max-width:min(760px, calc(100vw - 32px))",
    "padding:8px 10px",
    "border-radius:12px",
    "background:rgba(10,10,13,0.85)",
    "color:#fff",
    "font:600 13px/1.2 system-ui,sans-serif",
    "box-shadow:0 8px 24px rgba(0,0,0,0.5)"
  ].join(";");
  const heading = document.createElement("div");
  heading.className = "nuvio-dub-panel-heading";
  heading.textContent = "Sincronização de áudio";
  const status = document.createElement("span");
  status.className = "nuvio-dub-panel-status";
  const offset = document.createElement("span");
  offset.className = "nuvio-dub-panel-offset";
  offset.textContent = formatOffset(screen.dubAudio?.offset ?? 0);
  const makeButton = (text, onClick, title) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.title = title;
    button.style.cssText =
      "appearance:none;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.08);color:#fff;border-radius:8px;min-width:40px;min-height:36px;padding:0 10px;font:inherit;cursor:pointer";
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      onClick();
      // A tap on the panel counts as activity: the controls (and the panel
      // with them) stay up while the offset is being tuned (B47).
      screen.resetControlsAutoHide?.();
      // ...and the panel itself stays for 8 s after each tap even if the
      // player hides its controls, so a series of taps is not cut short.
      const host = button.closest?.(`#${PANEL_ID}`);
      if (host) {
        host.__pinnedUntil = Date.now() + 8000;
        host.__sync?.();
        clearTimeout(host.__pinTimer);
        host.__pinTimer = setTimeout(() => host.__sync?.(), 8100);
      }
    });
    return button;
  };
  const autoButton = makeButton(
    "Auto",
    () => {
      screen.dubAudio?.enableAutoOffset();
    },
    "Voltar ao ajuste automático do atraso"
  );
  autoButton.style.display = "none";
  const nudge = (seconds) => {
    screen.dubAudio?.nudgeOffset(seconds);
  };
  // Automatic offset status (B39), updated by DubAudioSync.
  const STATUS_TEXT = {
    loading: "carregando…",
    listening: "sincronizando… (áudio original até acertar)",
    synced: "auto ✓",
    manual: "manual",
    "manual-only": "ajuste manual",
    finding: "procurando o atraso… (uns 15s)",
    found: "auto ✓",
    tap: "o aparelho segurou o som",
    unsure: "não achei o atraso: versões diferentes? Ajuste ou troque a fonte"
  };
  const minus = makeButton("−0,5s", () => nudge(-0.5), "Atrasar a dublagem");
  const plus = makeButton("+0,5s", () => nudge(0.5), "Adiantar a dublagem");
  // The browser refused to start the dubbed sound (B203): this tap allows it.
  const hearButton = makeButton(
    "Ouvir em português",
    () => {
      void getDubAudioContext()?.resume?.();
      screen.dubAudio?.playDub?.();
    },
    "Ligar o som da dublagem"
  );
  hearButton.style.background = "#e50914";
  hearButton.style.display = "none";
  const setLoading = (loading) => {
    panel.__loading = loading;
    if (loading) hearButton.style.display = "none";
    for (const node of [minus, offset, plus]) node.style.display = loading ? "none" : "";
    panel.__sync?.();
  };
  panel.__update = (state, value) => {
    setLoading(false);
    panel.__tapNeeded = state === "tap";
    hearButton.style.display = state === "tap" ? "" : "none";
    status.textContent = STATUS_TEXT[state] || "";
    offset.textContent = formatOffset(Number(value) || 0);
    autoButton.style.display = state === "manual" || state === "manual-only" ? "" : "none";
    panel.__sync?.();
  };
  // Loading (B41). B312: the step being done, as the message in the middle of
  // the screen lists it ("Encaixando a voz no filme · conferindo pontos (2 de 4)").
  panel.__stage = (view) => {
    setLoading(true);
    panel.__tapNeeded = false;
    autoButton.style.display = "none";
    status.textContent = view?.line || STATUS_TEXT.loading;
  };
  const intro = document.createElement("div");
  intro.className = "nuvio-dub-panel-intro";
  intro.append(heading, status, hearButton);
  const adjustment = document.createElement("div");
  adjustment.className = "nuvio-dub-panel-adjustment";
  adjustment.append(minus, offset, plus, autoButton);
  const actions = document.createElement("div");
  actions.className = "nuvio-dub-panel-actions";
  actions.append(
    makeButton(
      "Desligar",
      () => stopDubAudio(screen, { notify: true }),
      "Voltar ao áudio original"
    ),
    makeButton("Fechar", () => toggleDubPanel(screen), "Fechar ajustes da dublagem")
  );
  panel.append(intro, adjustment, actions);
  panel.__stage(null);
  for (const type of ["click", "pointerdown", "mousedown", "pointermove", "mousemove"]) {
    panel.addEventListener(type, (event) => {
      event.stopPropagation();
      if (type === "click" && screen?.dubAudio?.dub?.paused && !screen?.dubAudio?.main?.paused) {
        void Promise.resolve(screen.dubAudio.dub.play?.()).catch(() => {});
      }
    });
  }
  document.body.appendChild(panel);
  const sync = () => {
    panel.classList.toggle("is-open", Boolean(panel.__open));
    panel.style.display = panel.__open ? "flex" : "none";
  };
  panel.__sync = sync;
  panel.__position = () => {
    const top = screen?.uiRefs?.controlsBottom?.getBoundingClientRect?.().top;
    if (Number.isFinite(top) && Number.isFinite(globalThis.innerHeight))
      panel.style.bottom = `${Math.max(16, Math.ceil(globalThis.innerHeight - top + 12))}px`;
  };
  globalThis.addEventListener?.("resize", panel.__position);
  panel.__cleanup = () => globalThis.removeEventListener?.("resize", panel.__position);
  panel.__buttons = () =>
    Array.from(panel.querySelectorAll("button")).filter(
      (button) => button.style.display !== "none" && button.style.visibility !== "hidden"
    );
  panel.__focusFirst = () =>
    (panel.__buttons().find((button) => button === minus) || panel.__buttons().at(-1))?.focus();
  sync();
}

// B312: the loading's stages, in the message in the middle of the screen and the panel.
function showDubStages(view) {
  const doc = globalThis.document;
  doc?.getElementById?.("nuvio-dub-start-notice")?.__stages?.(view);
  doc?.getElementById?.(PANEL_ID)?.__stage?.(view);
}

// B309: the measurings of a search that is over stop on the server.
function dropDubMeasures(screen, jobs = screen?.dubMeasureJobs) {
  if (!jobs?.length) return;
  stopDubMeasures(jobs.splice(0));
}

// B390: the TV froze with the voice on: drop it, keep the original sound, play.
export function dropStuckDub(screen, video) {
  stopDubAudio(screen);
  screen?.showAspectToast?.("A TV travou com a dublagem. Voltei o áudio original.", 4000);
  void Promise.resolve(video?.play?.()).catch(() => {});
}

export function stopDubAudio(screen, { notify = false, byPerson = notify } = {}) {
  screen?.serverAudioRequest?.abort();
  if (screen) {
    screen.serverAudioRequest = null;
    screen.serverAudioSync = null;
  }
  closeDubCutNotice();
  endAlignedDub(screen);
  if (screen?.dubAudioLoading) dropDubMeasures(screen);
  if (byPerson && screen) {
    // Turning the voice off is a choice: a quality change or the next episode
    // must not bring it back.
    screen.audioIntent = { kind: "original" };
    screen.audioIntentMount = screen.playerMountToken;
    screen.audioChoiceToken = {};
    screen.borrowedAudioKey = "";
    screen.seriesChoiceApplied = screen.playerMountToken;
    if (screen.params?.season != null)
      saveSeriesChoice(screen.params.itemId, { audio: "original" });
  }
  const panel = globalThis.document?.getElementById?.(PANEL_ID);
  // B355: stopped by the person: no "did not get in" message afterwards.
  if (screen && (notify || byPerson)) screen.dubStartRun = null;
  panel?.__observer?.disconnect?.();
  if (panel) clearTimeout(panel.__pinTimer);
  removePanel();
  if (screen?.dubAudioLoading) {
    // "Desligar" while loading cancels it (B41).
    screen.dubAudioLoading = null;
    screen.renderControlButtons?.();
    if (notify) screen.showAspectToast?.("Dublagem cancelada", 1800);
  }
  if (screen?.dubAudio) {
    screen.dubAudio.stop();
    screen.dubAudio = null;
    if (notify) screen.showAspectToast?.("Áudio original de volta", 1800);
    screen.renderControlButtons?.();
  }
}

export function primeDubMediaElement() {
  const doc = globalThis.document;
  if (!doc?.createElement || !doc?.body) return null;
  const dub = doc.createElement(dubElementTag());
  dub.playsInline = true;
  dub.preload = "auto";
  dub.muted = true;
  dub.setAttribute("muted", "");
  dub.setAttribute("playsinline", "");
  dub.setAttribute("webkit-playsinline", "");
  dub.disableRemotePlayback = true;
  dub.setAttribute("aria-hidden", "true");
  dub.style.cssText =
    "position:fixed;width:1px;height:1px;left:-10px;top:-10px;opacity:0;pointer-events:none;";
  doc.body.appendChild(dub);
  try {
    void Promise.resolve(dub.play?.()).catch(() => {});
  } catch (_) {
    // Expected on empty src; element is still created during the user gesture.
  }
  return dub;
}

// What this device's browser offers for hearing the sound (B290). One line per
// start, so a TV's or an iPhone's log tells which way it really went.
function logDubCapabilities(video, way) {
  try {
    const agent = String(globalThis.navigator?.userAgent || "");
    const engine =
      (agent.match(/(Tizen|Web0S|WebOS)[ /]?[\d.]*/i) || [])[0] ||
      (agent.match(/(Chrome|Version)\/[\d.]+/) || [])[0] ||
      "?";
    const context = globalThis.AudioContext || globalThis.webkitAudioContext;
    logProblem(
      "Dublagem: recursos do aparelho",
      `caminho ${way} · captureStream ${typeof video?.captureStream === "function" ? "sim" : "não"} · AudioContext ${context ? "sim" : "não"} · motor ${engine}`
    );
  } catch (_) {
    // A log line must never stop the dub.
  }
}

// B392: this TV cannot play a second sound beside the film (it freezes), so
// the dub there is the dubbed version of the film, played in its place.
export async function switchToDubbedSource(screen, sources, { auto = false } = {}) {
  const current = screen.getCurrentStreamCandidate?.() || null;
  const chosen = screen.tvDub;
  if (chosen && current && brokenStreamKey(current) === chosen.key) {
    // Asked again: back to the version that was playing before.
    if (auto) return;
    screen.tvDub = null;
    screen.showAspectToast?.("Voltando para a versão anterior", 3000);
    await screen.playStreamCandidate(chosen.original, { preservePlaybackState: true });
    return;
  }
  if (auto && current && dubRank(current) <= 1) return;
  const source = sources.find(
    (entry) => !current || brokenStreamKey(entry) !== brokenStreamKey(current)
  );
  if (!source) return;
  screen.tvDub = { key: brokenStreamKey(source), original: current };
  logProblem("Dublagem na TV: troquei para a versão dublada");
  screen.showAspectToast?.("Abrindo a versão em português…", 4000);
  await screen.playStreamCandidate(source, { preservePlaybackState: true });
}

// B394: the server joins the picture and the Portuguese voice into one stream, so
// the TV plays a single file, at the picture's own quality: never a smaller one
// (B395). False: play the dubbed version instead (B392).
async function joinDubForTv(screen, sources) {
  let current = screen.getCurrentStreamCandidate?.() || null;
  let video = PlayerController.video;
  // The film is shown in 4K: a smaller picture gives way to a 4K one first.
  const sharp =
    Number(video?.videoWidth || 0) > 2000 || (current && resolutionId(current) === "res-2160")
      ? null
      : (screen.streamCandidates || []).find(
          (entry) =>
            resolutionId(entry) === "res-2160" &&
            !sources.some((source) => brokenStreamKey(source) === brokenStreamKey(entry))
        );
  if (sharp) {
    screen.showAspectToast?.("Abrindo o filme em 4K…", 4000);
    await screen.playStreamCandidate(sharp, { preservePlaybackState: true });
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline && !(PlayerController.video?.readyState >= 1)) {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    current = screen.getCurrentStreamCandidate?.() || sharp;
    video = PlayerController.video;
  }
  if (!video) return false;
  const token = {};
  screen.dubAudioLoading = token;
  const stillLoading = () => screen.dubAudioLoading === token;
  screen.showAspectToast?.("Juntando o áudio em português… pode levar 1 a 2 minutos", 8000);
  wakeRemuxServer();
  try {
    const joined = await tryServerRemuxDub(screen, video, current, sources, { stillLoading });
    // Cancelled by the person: nothing else starts.
    return joined || !stillLoading();
  } catch (error) {
    logProblem("Dublagem na TV: a junção falhou", String(error?.message || error));
    return false;
  } finally {
    if (stillLoading()) screen.dubAudioLoading = null;
  }
}

export async function toggleDubAudio(
  screen,
  video,
  {
    source: chosen = null,
    onGiveUp = null,
    skipFailed = false,
    mediaElement = null,
    movieAuto = false
  } = {}
) {
  if (screen?.dubAudio?.active || screen?.dubAudioLoading) {
    mediaElement?.remove?.();
    stopDubAudio(screen, { notify: true });
    return;
  }
  // B394: asked again while the joined stream plays: back to the original.
  if (screen?.remuxDub) {
    mediaElement?.remove?.();
    if (!movieAuto) {
      screen.borrowedAudioKey = null;
      screen.showAspectToast?.("Voltando para o áudio original", 3000);
      await endRemuxDub(screen, { restore: true });
    }
    return;
  }
  const testedMovieMode = movieAuto && movieDubEnabledFor(screen) && canSyncMovieDub(video);
  // iPhone / iPad (and any browser that cannot listen to the sound): the movie
  // dub still opens, and the delay comes from the sync server (B215).
  const serverMovieMode = movieAuto && movieDubEnabledFor(screen) && !canSyncMovieDub(video);
  if (movieAuto) logDubCapabilities(video, testedMovieMode ? "escuta do som" : "servidor");
  const movieMode = testedMovieMode || serverMovieMode;
  if (!AUTO_DUB_ENABLED && !movieMode) {
    mediaElement?.remove?.();
    return;
  }
  if (screen?.params?.playerTitle) setProblemTitle(screen.params.playerTitle);
  const current = screen?.getCurrentStreamCandidate?.() || null;
  const rejected = rejectedSet(screen);
  // A source picked in the menu is the only one tried (B80).
  const sources = withMirrors(
    movieMode
      ? findMovieDubSources(screen, current).slice(0, MAX_DUB_TRIES)
      : chosen
        ? [chosen]
        : (skipFailed ? (list) => list : (list) => preparedVoiceFirst(screen, list))(
            findDubSources(current, screen?.streamCandidates || [], {
              title: screen?.params?.playerTitle || "",
              season: screen?.params?.season ?? null,
              episode: screen?.params?.episode ?? null,
              rejected
            })
          )
            .filter((source) => !skipFailed || !screen?.dubFailed?.has(brokenStreamKey(source)))
            .filter(
              (source, index, list) =>
                list.findIndex((other) => brokenStreamKey(other) === brokenStreamKey(source)) ===
                index
            )
            .slice(0, MAX_DUB_TRIES),
    screen?.streamCandidates || []
  );
  if (!sources.length || !video) {
    mediaElement?.remove?.();
    logProblem("Nenhuma fonte dublada na lista");
    screen?.showAspectToast?.(
      movieMode ? AUTO_DUB_UNAVAILABLE : "Nenhuma fonte dublada na lista",
      movieMode ? 5000 : 2200
    );
    return;
  }
  if (isTvBrowser()) {
    mediaElement?.remove?.();
    if (movieAuto && current && dubRank(current) <= 1) return;
    // Already on the dubbed version: asking again goes back (B392).
    const onDubbed = current && screen.tvDub?.key === brokenStreamKey(current);
    if (!onDubbed && (await joinDubForTv(screen, sources))) return;
    // A 4K film never gives way to a smaller dubbed version (B395).
    const is4k =
      Number(PlayerController.video?.videoWidth || 0) > 2000 ||
      (current && resolutionId(current) === "res-2160");
    const versions =
      is4k && !onDubbed ? sources.filter((entry) => resolutionId(entry) === "res-2160") : sources;
    if (!versions.length) {
      screen.showAspectToast?.("Não deu para dublar em 4K. O filme segue como está.", 5000);
      return;
    }
    await switchToDubbedSource(screen, versions, { auto: movieAuto });
    return;
  }
  const allowManualFallback = !testedMovieMode && !canAutoSyncDub(video);
  // The free server sleeps when unused: it wakes while the dub loads.
  if (allowManualFallback || movieMode) wakeRemuxServer();
  // B294: where the sound cannot be listened to (iPhone, iPad, some TVs) the
  // server measures the delay and hands the dub back already on the movie's time.
  const alignedMode = serverMovieMode && remuxExperimentApplies();
  const primedElement = mediaElement || primeDubMediaElement();
  // The tap on "Dub β" is what lets the browser start the audio engine.
  void getDubAudioContext()?.resume?.();
  // The panel shows up at once with the loading progress (B41).
  const token = {};
  screen.dubAudioLoading = token;
  const stillLoading = () => screen.dubAudioLoading === token;
  showPanel(screen);
  // B312: the stages really happening, the server's own among them, in the
  // message in the middle of the screen and in the panel.
  const stages = new DubStageTracker({
    steps: alignedMode ? ALIGNED_DUB_STEPS : PLAIN_DUB_STEPS,
    voices: sources.length,
    render: showDubStages,
    poll: alignedMode ? requestDubProgress : null
  }).start();
  const voiceStages = sources.map((_, index) => stages.voice(index));
  screen.renderControlButtons?.();
  let mismatches = 0;
  let lastMismatch = null;
  let lastError = "";
  // Up to four voices in flight, with their header and sound checks (B306).
  const prepared = [];
  const seenVoices = new Set();
  const measureJobs = [];
  screen.dubMeasureJobs = measureJobs;
  const searchBegan = Date.now();
  try {
    for (let i = 0; i < sources.length; i += 1) {
      if (!stillLoading()) return;
      if (alignedMode && i > 0 && Date.now() - searchBegan > ALIGNED_SEARCH_LIMIT_MS) {
        // B305: no loading without end; the person gets the original sound.
        lastError = "demorou demais";
        logProblem(
          "Dublagem: parei de procurar",
          `${Math.round((Date.now() - searchBegan) / 1000)}s e ${i} de ${sources.length} vozes tentadas`
        );
        break;
      }
      if (alignedMode) {
        const to = Math.min(sources.length, i + PARALLEL_MEASURES);
        for (let j = i; j < to; j += 1) {
          prepared[j] ??= prepareAlignedSource(
            screen,
            video,
            sources[j],
            stillLoading,
            seenVoices,
            measureJobs,
            voiceStages[j]
          );
        }
        const ready = await firstMeasured(prepared, i, to);
        if (!stillLoading()) return;
        if (ready !== i) {
          [sources[i], sources[ready]] = [sources[ready], sources[i]];
          [prepared[i], prepared[ready]] = [prepared[ready], prepared[i]];
          [voiceStages[i], voiceStages[ready]] = [voiceStages[ready], voiceStages[i]];
        }
      }
      const source = sources[i];
      const outcome = await tryDubSource(screen, video, source, {
        stillLoading,
        stage: voiceStages[i],
        onGiveUp,
        testedMovieMode,
        movieAuto,
        allowManualFallback,
        alignedMode,
        prepared: prepared[i] || null,
        // iPhone only lets the element touched by the tap play with sound, so
        // the next source reuses it (B202). Elsewhere each try gets a new one:
        // an element stays tied to the audio engine.
        mediaElement: i === 0 || !canUseAudioEngine() ? primedElement : null,
        onError: (msg) => {
          if (msg) lastError = msg;
        },
        onMismatch: (error) => {
          lastMismatch = error;
        }
      });
      if (outcome === "done") screen.dubFailed?.delete(brokenStreamKey(source));
      if (outcome === "done" || outcome === "cancelled") return;
      voiceStages[i].fail();
      // Never offered again while the player is open (B82). Kept apart from the
      // "other cut" list, which a change of picture clears.
      (screen.dubFailed ||= new Set()).add(brokenStreamKey(source));
      if (outcome === "mismatch") {
        // Another film or cut (B43): never offer it again, try the next one.
        rejected.add(streamKey(source));
        // It may fit the next picture: forgotten when the source changes (B202).
        (screen.dubMismatched ||= new Set()).add(brokenStreamKey(source));
        mismatches += 1;
        if (stillLoading()) {
          screen.showAspectToast?.(
            "Essa dublagem é de outra versão do filme. Tentando outra fonte…",
            2200
          );
        }
      }
    }
  } finally {
    // A voice is playing, or the search is over: the other measurings stop (B309).
    dropDubMeasures(screen, measureJobs);
    stages.stop();
    if (screen.dubMeasureJobs === measureJobs) screen.dubMeasureJobs = null;
  }
  if (!stillLoading()) return;
  screen.dubAudioLoading = null;
  removePanel();
  screen.renderControlButtons?.();
  if (movieMode && findMovieDubSources(screen, current).length && onGiveUp) {
    onGiveUp();
    return;
  }
  logProblem(
    "Nenhuma dublagem funcionou, ficou no áudio original",
    mismatches ? mismatchMessage(lastMismatch) : lastError
  );
  if (movieMode) {
    screen.showAspectToast?.(AUTO_DUB_UNAVAILABLE, 5000);
    return;
  }
  screen.showAspectToast?.(
    mismatches
      ? mismatchMessage(lastMismatch)
      : lastError
        ? `Não deu para carregar a dublagem (${lastError})`
        : "Não deu para carregar a dublagem",
    3800
  );
}

// One dubbed source: "done", "cancelled", "mismatch" (another film or cut) or "failed".
async function tryDubSource(
  screen,
  video,
  source,
  {
    stillLoading,
    stage = NO_DUB_STAGE,
    onGiveUp = null,
    testedMovieMode = false,
    movieAuto = false,
    allowManualFallback = false,
    alignedMode = false,
    prepared = null,
    mediaElement = null,
    onError = null,
    onMismatch = null
  }
) {
  // B312: a voice opened alongside the others (aligned mode) is past this step.
  if (!prepared) stage.set("torbox");
  // Already open from the movie's page: that link, not a new one (B212).
  const ticket = playTicketFor(screen?.params?.itemId);
  const openLink = ticket?.voice === source ? ticket.link : ticketVoiceLink(source);
  const preparedEntry = prepared ? await prepared : null;
  const resolved = await (
    preparedEntry
      ? Promise.resolve(preparedEntry.resolved)
      : !testedMovieMode && isDubPrepared(openLink)
        ? Promise.resolve({ status: "success", url: openLink })
        : DirectDebridResolver.resolveDubbedAudioSource(source, {
            season: screen?.params?.season ?? null,
            episode: screen?.params?.episode ?? null
          })
  ).catch(() => null);
  if (!stillLoading()) return "cancelled";
  if (resolved?.status !== "success" || (testedMovieMode && !resolved.confident)) {
    logProblem("Uma dublagem não abriu", resolved?.reason || resolved?.status || "resolve-failed");
    onError?.(resolved?.reason || resolved?.status || "resolve-failed");
    return "failed";
  }
  if (alignedMode) {
    const check = preparedEntry?.check;
    if (check && check.ok === false) {
      logProblem(
        "Dublagem descartada na checagem",
        `${check.detail}${check.why ? ` · ${check.why}` : ""}${check.duration ? ` · dublagem ${check.duration}s, filme ${check.main || Math.round(video.duration || 0)}s` : ""} · voz ${preparedEntry?.dub?.kind || "?"}${trackText(preparedEntry?.dub)}${check.reads ? ` · leituras: ${check.reads}` : ""}`
      );
      if (!preparedEntry?.repeated) forgetVoiceFile(screen, preparedEntry?.dub);
      onError?.(check.detail);
      return "failed";
    }
    return alignedDubSource(screen, video, source, resolved.url, {
      measure: preparedEntry?.measure || null,
      dub: preparedEntry?.dub || null,
      main: preparedEntry?.main || null,
      dubDuration: check?.duration || 0,
      pairKey: dubPairKey(screen?.getCurrentStreamCandidate?.(), source, {
        season: screen?.params?.season,
        episode: screen?.params?.episode
      }),
      stillLoading,
      stage,
      onGiveUp,
      allowManualFallback,
      mediaElement,
      onError
    });
  }
  stage.set("load");
  const sync = testedMovieMode ? new MovieDubSync(video) : new DubAudioSync(video);
  screen.dubAudio = sync;
  const pairKey = dubPairKey(screen?.getCurrentStreamCandidate?.(), source, {
    season: screen?.params?.season,
    episode: screen?.params?.episode
  });
  const remembered = recallDubOffset(pairKey);
  try {
    const info = await sync.start(resolved.url, {
      remembered:
        testedMovieMode && remembered?.server ? { ...remembered, manual: false } : remembered,
      ...(movieAuto
        ? {
            findOffset: (args) => requestDubOffset(args, { timeoutMs: 100000 }),
            requireServer: true
          }
        : {}),
      waitForMainPlayback: testedMovieMode,
      allowManualFallback,
      mediaElement,
      mainUrl: () => PlayerController.currentPlaybackUrl || video.currentSrc,
      systemMuted: () =>
        Boolean(
          PlayerController.startupPresentationAudioMuted ||
          PlayerController.startupAudioGateActive ||
          PlayerController.dubCoverMuted
        ),
      onStatus: (state, value) => {
        document.getElementById(PANEL_ID)?.__update?.(state, value);
        if (state === "stuck") {
          setTimeout(() => dropStuckDub(screen, video), 0);
          return;
        }
        if (state === "unsure") {
          // Never matched (B87): drop it, keep the original sound, try the next one.
          setTimeout(() => giveUpDub(screen, sync, source, onGiveUp), 0);
          return;
        }
        if (state === "synced" || state === "manual" || state === "found") {
          // The server's answer is kept as it is, like a delay set by hand.
          const manual = state !== "synced";
          const device = /iPhone|iPad|iPod/i.test(String(globalThis.navigator?.userAgent || ""))
            ? "iPhone/iPad"
            : /Tizen|Web0S|WebOS|SMART-?TV|BRAVIA|AFT[A-Z]|Android TV/i.test(
                  String(globalThis.navigator?.userAgent || "")
                )
              ? "TV"
              : "computador/Android";
          logProblem(
            "Dublagem: atraso definido",
            `${state === "found" ? "servidor" : state === "synced" ? "escuta do som" : "manual"} · atraso ${Number(sync.offset).toFixed(2)}s · velocidade ${Number(sync.ratio).toFixed(4)} · ${device}`
          );
          rememberDubOffset(pairKey, {
            offset: sync.offset,
            ratio: sync.ratio,
            manual,
            server: state === "found" || Boolean(remembered?.server)
          });
        }
      },
      onProgress: ({ percent, waitingForPlay }) => {
        if (stillLoading()) stage.loading({ percent, waitingForPlay });
      }
    });
    if (!stillLoading()) {
      sync.stop();
      if (screen.dubAudio === sync) screen.dubAudio = null;
      return "cancelled";
    }
    screen.dubAudioLoading = null;
    document.getElementById(PANEL_ID)?.__update?.(sync.autoStatus, sync.offset);
    screen.showAspectToast?.(
      info.auto
        ? "Sincronizando a dublagem… o áudio original continua até acertar"
        : "Dublagem ligada (β). Ajuste o atraso se precisar",
      3200
    );
    screen.renderControlButtons?.();
    return "done";
  } catch (error) {
    sync.stop();
    if (screen.dubAudio === sync) screen.dubAudio = null;
    if (!stillLoading()) return "cancelled";
    logProblem(
      error?.code === "duration-mismatch"
        ? "Uma dublagem era de outra versão do filme"
        : "Uma dublagem não carregou",
      error?.code === "duration-mismatch" ? mismatchMessage(error) : error?.message || error?.code
    );
    onError?.(error?.message || error?.code || "sync-failed");
    if (error?.code !== "duration-mismatch") return "failed";
    onMismatch?.(error);
    return "mismatch";
  }
}

const ALIGNED_BACK_S = 8;
const ALIGNED_WATCH_MS = 2000;
const ALIGNED_AHEAD_LIMIT_S = 15;

// B294: measure the delay on the server, have it make the dub's sound on the
// movie's own time (AAC, from a bit before where the person is), and play that
// in the second element. The element's sound is never off by the delay and the
// phone only has to follow the clock, which DubAudioSync already does well.
// Opens the voice and looks at it, without waiting for any other.
// What kind of link the server reads to measure: an HLS list or a plain file (B299).
function linkKind(url) {
  const text = String(url || "");
  if (/\.m3u8(\?|#|$)/i.test(text)) return "HLS";
  if (/^blob:/i.test(text)) return "blob";
  return "arquivo";
}

function alignedMainUrl(screen, video) {
  return screen?.activePlaybackUrl || PlayerController.currentPlaybackUrl || video.currentSrc;
}

// How many voices are measured at the same time (the server takes four, B306).
const PARALLEL_MEASURES = 4;

// The voice's track as the server read it (B306): "faixa 2 de 2 (eng, por)".
function trackText(voice) {
  const languages = Array.isArray(voice?.languages) ? voice.languages : null;
  if (!languages?.length) return "";
  return ` · faixa ${Number(voice.track || 0) + 1} de ${languages.length} (${languages.join(", ")})`;
}

// A track tagged with another language is no dub (B306): it is the one taken
// only when the file says nothing of Portuguese (TorBox's guess). Untagged is kept.
export function foreignTrack(check) {
  const tag = Array.isArray(check?.languages) ? check.languages[Number(check.track) || 0] : "";
  const base = String(tag || "")
    .trim()
    .toLowerCase()
    .split(/[-_ (]/)[0];
  if (["", "?", "und", "unk"].includes(base)) return false;
  return !["pt", "por", "pob", "ptb", "portuguese", "portugues", "português", "brazilian"].includes(
    base
  );
}

// B306: of the voices measured at the same time, the first that is ready is
// played, not the first of the list (a voice of another cut took 1.5 min to be
// turned down while a good one waited behind it). All failed: in order.
export function firstMeasured(prepared, from, to) {
  return new Promise((resolve) => {
    let left = to - from;
    if (left <= 0) {
      resolve(from);
      return;
    }
    for (let j = from; j < to; j += 1) {
      Promise.resolve(prepared[j])
        .then(async (entry) => {
          if (entry?.resolved?.status !== "success" || entry.check?.ok === false) return false;
          if (entry.known) return true;
          return Boolean(entry.measure && (await entry.measure));
        })
        .catch(() => false)
        .then((ok) => {
          if (ok) resolve(j);
          left -= 1;
          if (!left) resolve(from);
        });
    }
  });
}

// What the server reads of the movie (B304): the file itself when TorBox gives
// it (read at the server's speed), else the link that plays. The track is the
// one the movie's HLS plays (it holds only that one).
async function alignedMainSource(screen, video) {
  const url = alignedMainUrl(screen, video);
  const candidate = screen?.getCurrentStreamCandidate?.();
  const meta = candidate?.torboxStreamMeta || candidate?.raw?.torboxStreamMeta || null;
  const track = Number.isInteger(meta?.selectedAudioIndex) ? meta.selectedAudioIndex : 0;
  if (linkKind(url) !== "HLS" || meta?.torrentId == null || meta?.fileId == null) {
    return { url, fileUrl: "", track: 0 };
  }
  const fileUrl = await DirectDebridResolver.torboxFileLink(meta).catch(() => "");
  return { url, fileUrl: fileUrl || "", track };
}

// B307: the same voice comes from several add-ons (the same TorBox file). It is
// measured once; one that failed with this movie is not measured again.
export function sameVoice(screen, seen, dub) {
  const key = String(dub?.key || dub?.url || "");
  if (!key) return "";
  if (screen?.dubFailedFiles?.has(`${dub.movie || ""}|${key}`)) return "já descartada antes";
  if (seen?.has(key)) return "a mesma voz de outra fonte";
  seen?.add(key);
  return "";
}

export function forgetVoiceFile(screen, dub) {
  const key = String(dub?.key || dub?.url || "");
  if (screen && key) (screen.dubFailedFiles ||= new Set()).add(`${dub.movie || ""}|${key}`);
}

async function prepareAlignedSource(
  screen,
  video,
  source,
  stillLoading,
  seen = null,
  jobs = null,
  stage = NO_DUB_STAGE
) {
  stage.set("torbox");
  const resolved = await DirectDebridResolver.resolveDubbedAudioSource(source, {
    season: screen?.params?.season ?? null,
    episode: screen?.params?.episode ?? null,
    withFile: true
  }).catch(() => null);
  if (!stillLoading() || resolved?.status !== "success" || !resolved.url) {
    if (stillLoading()) stage.fail();
    return { resolved, check: null };
  }
  stage.set("check");
  const movie = await alignedMainSource(screen, video);
  // B304: the server reads the dub's file itself. TorBox's 144p HLS is made on
  // the fly at about the speed of playback: 112 s of it took about as long, so
  // the measuring ran out of time and the dub fell behind the picture.
  let dub = resolved.fileUrl
    ? {
        url: resolved.fileUrl,
        track: Number(resolved.track) || 0,
        // Without TorBox's tag the server looks for the file's Portuguese track (B306).
        language: resolved.language || "pt",
        kind: "arquivo"
      }
    : { url: resolved.url, track: 0, language: "", kind: linkKind(resolved.url) };
  // The voice is its TorBox file, whichever link reads it (B307).
  const voiceId = {
    key: resolved.torrentId != null ? `torbox:${resolved.torrentId}:${resolved.fileId}` : dub.url,
    movie: movie.url || ""
  };
  Object.assign(dub, voiceId);
  const repeated = sameVoice(screen, seen, dub);
  if (repeated) {
    stage.fail();
    return { resolved, check: { ok: false, detail: repeated }, dub, repeated: true };
  }
  const askCheck = () =>
    requestDubCheck({
      dubUrl: dub.url,
      dubTrack: dub.track,
      dubLanguage: dub.language,
      mainDuration: video?.duration || 0,
      mainUrl: movie.fileUrl,
      mainTrack: movie.track
    }).catch(() => null);
  let check = await askCheck();
  if (resolved.fileUrl && check?.ok === false && check.detail === "unreadable" && stillLoading()) {
    // The file did not open on the server: TorBox's HLS of the dub, as before.
    dub = { url: resolved.url, track: 0, language: "", kind: "HLS", ...voiceId };
    check = await askCheck();
  }
  if (check?.ok && Number.isInteger(check.track)) dub.track = check.track;
  if (Array.isArray(check?.languages)) dub.languages = check.languages;
  if (check?.ok && foreignTrack(check) && !resolved.confident) {
    check = { ...check, ok: false, detail: "voz em outra língua", why: "" };
  }
  const main =
    movie.fileUrl && check?.main_ok !== false
      ? { url: movie.fileUrl, track: movie.track, kind: "arquivo" }
      : { url: movie.url, track: 0, kind: linkKind(movie.url) };
  // B296: the first voices that pass the look are measured at the same time, so
  // when one fails the next one is already measured (or nearly).
  let measure = null;
  const known = recallDubOffset(
    dubPairKey(screen?.getCurrentStreamCandidate?.(), source, {
      season: screen?.params?.season,
      episode: screen?.params?.episode
    })
  );
  if (check?.ok === false) stage.fail();
  else if (known?.server) stage.set("sync", "já medida antes");
  if (stillLoading() && check?.ok !== false && !known?.server) {
    const job = newMeasureJob();
    jobs?.push(job);
    // B312: the server tells this name what it is doing; the window shows it.
    stage.job(job);
    stage.set("sync");
    measure = requestDubOffset(
      {
        mainUrl: main.url,
        mainTrack: main.track,
        dubUrl: dub.url,
        dubTrack: dub.track,
        mainDuration: video.duration || 0,
        dubDuration: check?.duration || 0
      },
      // A dub of another cut is mapped after the measuring: more time (B310).
      { timeoutMs: 210000, stillWanted: stillLoading, job }
    )
      .catch(() => null)
      .then((measured) => {
        if (!measured && stillLoading()) stage.fail();
        return measured;
      });
  }
  return { resolved, check, measure, dub, main, known: Boolean(known?.server) };
}

async function alignedDubSource(
  screen,
  video,
  source,
  dubUrl,
  {
    pairKey = "",
    measure = null,
    dub = null,
    main = null,
    dubDuration = 0,
    stillLoading,
    stage = NO_DUB_STAGE,
    onGiveUp,
    allowManualFallback,
    mediaElement,
    onError
  }
) {
  // The same movie and voice were measured before: no need to listen again.
  const remembered = recallDubOffset(pairKey);
  let measured = remembered?.server
    ? {
        offset: remembered.offset,
        ratio: remembered.ratio,
        pieces: cleanDubPieces(remembered.pieces),
        end: Number(remembered.end) || 0
      }
    : null;
  // What the server reads (B304): the files themselves when TorBox gave them.
  const voice = dub || { url: dubUrl, track: 0, kind: linkKind(dubUrl) };
  const movie = main || {
    url: alignedMainUrl(screen, video),
    track: 0,
    kind: linkKind(alignedMainUrl(screen, video))
  };
  const measuringSince = Date.now();
  if (!measured) {
    // B312: what the server is doing shows under this step while it measures.
    stage.set("sync");
    measured = await (measure ||
      requestDubOffset(
        {
          mainUrl: movie.url,
          mainTrack: movie.track,
          dubUrl: voice.url,
          dubTrack: voice.track,
          mainDuration: video.duration || 0,
          dubDuration
        },
        { timeoutMs: 210000 }
      ).catch(() => null));
  }
  if (!stillLoading()) return "cancelled";
  if (!measured) {
    // A delay of 0 would be out of step: try the next voice (B293).
    forgetVoiceFile(screen, voice);
    logProblem("Dublagem pelo servidor: sem medida de atraso", "voz descartada");
    onError?.("sem medida de atraso");
    return "failed";
  }
  const pieces = cleanDubPieces(measured.pieces);
  if (!remembered?.server)
    rememberDubOffset(pairKey, {
      offset: measured.offset,
      ratio: measured.ratio,
      manual: false,
      server: true,
      pieces,
      end: measured.end
    });
  const measuredSeconds = ((Date.now() - measuringSince) / 1000).toFixed(0);
  stage.set("make");
  const info = {
    source,
    dubUrl: voice.url,
    dubTrack: voice.track,
    dubKind: voice.kind,
    offset: measured.offset,
    ratio: measured.ratio,
    // Another cut (B310): the voice piece by piece, the movie's own sound between.
    pieces,
    end: Number(measured.end) || 0,
    fillUrl: pieces.length ? movie.url : "",
    fillTrack: pieces.length ? movie.track || 0 : 0,
    start: 0,
    sessionId: "",
    timer: null,
    busy: false
  };
  const outcome = await openAlignedStream(screen, video, info, {
    stillLoading,
    stage,
    onGiveUp,
    allowManualFallback,
    mediaElement,
    onError
  });
  if (outcome !== "done") return outcome;
  screen.alignedDub = info;
  logProblem(
    "Dublagem pelo servidor: atraso medido",
    `${pieces.length ? `outra montagem: ${measured.map || `${pieces.length} trechos`} · ` : ""}atraso ${info.offset.toFixed(2)}s · velocidade ${info.ratio.toFixed(4)} · começa em ${info.start}s · ${remembered?.server ? "já medido antes" : `medido em ${measuredSeconds}s (servidor ${measured.seconds ?? "?"}s)`} · filme ${movie.kind} · voz ${voice.kind}${trackText(voice)}${measured.reads ? ` · leituras: ${measured.reads}` : ""}`
  );
  info.timer = setInterval(() => watchAlignedDub(screen, video, info, onGiveUp), ALIGNED_WATCH_MS);
  screen.dubAudioLoading = null;
  document
    .getElementById(PANEL_ID)
    ?.__update?.(screen.dubAudio?.autoStatus, screen.dubAudio?.offset);
  // B315: another cut of the film: a moment of it may be heard in the original.
  if (pieces.length) showDubCutNotice();
  else screen.showAspectToast?.("Dublagem ligada", 2200);
  screen.renderControlButtons?.();
  return "done";
}

// B318: a film recorded in a cinema plays its own sound cleaned by the server
// (the room's hum and echo out, the voices up), the same way as a dub.
export async function startCinemaSound(screen, video = PlayerController.video) {
  if (!screen || !video || screen.dubAudio || screen.dubAudioLoading || screen.alignedDub)
    return "busy";
  const url = alignedMainUrl(screen, video);
  if (!/^https?:\/\//i.test(String(url || ""))) return "failed";
  const token = {};
  screen.dubAudioLoading = token;
  const stillLoading = () => screen.dubAudioLoading === token && Router.getCurrent() === "player";
  const info = {
    source: screen.getCurrentStreamCandidate?.() || null,
    dubUrl: url,
    dubTrack: 0,
    dubKind: linkKind(url),
    offset: 0,
    ratio: 1,
    pieces: [],
    end: 0,
    fillUrl: "",
    fillTrack: 0,
    clean: true,
    cinema: true,
    start: 0,
    sessionId: "",
    timer: null,
    busy: false
  };
  const outcome = await openAlignedStream(screen, video, info, {
    stillLoading,
    allowManualFallback: true,
    onError: () => {}
  });
  if (screen.dubAudioLoading === token) screen.dubAudioLoading = null;
  if (outcome !== "done") return outcome;
  screen.alignedDub = info;
  info.timer = setInterval(() => watchAlignedDub(screen, video, info, null), ALIGNED_WATCH_MS);
  logProblem("Gravação de cinema: som tratado pelo servidor", `começa em ${info.start}s`);
  return "done";
}

// Asks for the dub's sound from where the picture is and plays it.
async function openAlignedStream(
  screen,
  video,
  info,
  { stillLoading, stage = NO_DUB_STAGE, onGiveUp, allowManualFallback, mediaElement, onError }
) {
  const start = Math.max(0, Math.floor(Number(video.currentTime || 0)) - ALIGNED_BACK_S);
  const made = await requestRemuxStream({
    audioUrl: info.dubUrl,
    audioTrack: info.dubTrack || 0,
    offset: info.offset,
    ratio: info.ratio,
    start,
    pieces: info.pieces || [],
    fillUrl: info.fillUrl || "",
    fillTrack: info.fillTrack || 0,
    end: info.end || 0,
    clean: Boolean(info.clean)
  }).catch((error) => ({ ok: false, error: String(error?.message || error) }));
  if (!stillLoading()) {
    stopRemuxSession(made?.sessionId);
    return "cancelled";
  }
  if (!made?.ok || !made.hlsUrl) {
    logProblem("Dublagem pelo servidor não abriu", made?.error || "sem resposta");
    onError?.(made?.error || "sem resposta");
    return "failed";
  }
  info.start = Number.isFinite(made.videoStart) ? made.videoStart : start;
  info.sessionId = made.sessionId;
  stage.set("load");
  const sync = new DubAudioSync(video);
  screen.dubAudio = sync;
  try {
    await sync.start(made.hlsUrl, {
      remembered: { offset: -info.start, ratio: 1, manual: false, server: true },
      skipDurationCheck: true,
      alignedStart: info.start,
      serverStatus: () => requestRemuxStatus(info.sessionId),
      allowManualFallback,
      mediaElement,
      mainUrl: () => screen?.activePlaybackUrl || PlayerController.currentPlaybackUrl,
      systemMuted: () =>
        Boolean(
          PlayerController.startupPresentationAudioMuted ||
          PlayerController.startupAudioGateActive ||
          PlayerController.dubCoverMuted
        ),
      onStatus: (state) => {
        document.getElementById(PANEL_ID)?.__update?.(state, sync.offset);
        if (state === "unsure") setTimeout(() => giveUpDub(screen, sync, info.source, onGiveUp), 0);
      },
      onProgress: ({ percent, waitingForPlay }) => {
        if (stillLoading()) stage.loading({ percent, waitingForPlay });
      }
    });
  } catch (error) {
    sync.stop();
    if (screen.dubAudio === sync) screen.dubAudio = null;
    stopRemuxSession(info.sessionId);
    if (!stillLoading()) return "cancelled";
    logProblem("Dublagem pelo servidor não carregou", error?.message || error?.code);
    onError?.(error?.message || error?.code || "sync-failed");
    return "failed";
  }
  if (!stillLoading()) {
    sync.stop();
    if (screen.dubAudio === sync) screen.dubAudio = null;
    stopRemuxSession(info.sessionId);
    return "cancelled";
  }
  return "done";
}

// The sound only exists from where it was asked for to what the server made so
// far: a jump outside that asks for a new one from the new place.
function watchAlignedDub(screen, video, info, onGiveUp) {
  if (screen.alignedDub !== info || info.busy || !screen.dubAudio) return;
  const picture = PlayerController.video || video;
  const local = Number(picture?.currentTime || 0) - info.start;
  const ranges = screen.dubAudio.dub?.seekable;
  const made = ranges?.length ? ranges.end(ranges.length - 1) : Infinity;
  if (!(local < -0.5 || (Number.isFinite(made) && local > made + ALIGNED_AHEAD_LIMIT_S))) return;
  info.busy = true;
  const old = screen.dubAudio;
  const oldSession = info.sessionId;
  // iPhone only lets the element touched by the tap play with sound: reuse it.
  const element = old.dub || null;
  old.stop();
  stopRemuxSession(oldSession);
  const token = {};
  screen.dubAudioLoading = token;
  void openAlignedStream(screen, picture, info, {
    stillLoading: () => screen.alignedDub === info && screen.dubAudioLoading === token,
    stage: NO_DUB_STAGE,
    onGiveUp,
    allowManualFallback: true,
    mediaElement: element,
    onError: () => {}
  }).then((outcome) => {
    if (screen.dubAudioLoading === token) screen.dubAudioLoading = null;
    info.busy = false;
    if (outcome === "failed" && screen.alignedDub === info) {
      stopDubAudio(screen);
      screen.showAspectToast?.(
        "A dublagem automática parou. Confira se há uma fonte com dublagem nativa",
        5000
      );
    }
  });
}

function endAlignedDub(screen) {
  const info = screen?.alignedDub;
  if (!info) return;
  screen.alignedDub = null;
  clearInterval(info.timer);
  stopRemuxSession(info.sessionId);
}

function giveUpDub(screen, sync, source, onGiveUp) {
  if (screen?.dubAudio !== sync) return;
  logProblem("Uma dublagem não sincronizou ou parou de carregar");
  stopDubAudio(screen);
  (screen.dubFailed ||= new Set()).add(brokenStreamKey(source));
  screen.showAspectToast?.("Essa dublagem não sincronizou. Mantive o áudio original", 2800);
  try {
    onGiveUp?.();
  } catch (_) {
    // Nothing else to try.
  }
}
