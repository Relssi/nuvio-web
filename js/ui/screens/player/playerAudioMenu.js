import { AUTO_DUB_ENABLED } from "./autoDubEnabled.js";
import { prefersPortugueseAudio } from "../../../core/streams/streamOrdering.js";
import {
  getOriginalAudioLanguage,
  pickTorboxAudioIndex
} from "../../../core/debrid/torboxAudioChoice.js";
// The gear menu on the website: picture and sound are chosen separately (B80).
// Left: the resolution (the picture). Right: every sound that can be used —
// the playing file's own tracks, and the voice of other dubbed sources played
// in sync over the picture (the same engine as the automatic dub).
import { Environment } from "../../../platform/environment.js";
import { PlayerController } from "../../../core/player/playerController.js";
import { brokenStreamKey } from "../../../core/streams/brokenStreamStore.js";
import {
  isDubbedChoice,
  languageChoices,
  languageLabel,
  resolutionId
} from "../../../core/streams/playerQualityMenu.js";
import { Router } from "../../navigation/routerState.js";
import {
  checkDubDownload,
  dubDownloads,
  hashOf,
  readySource,
  rescueDubDownload,
  seedsOf,
  sizeOf,
  startDubDownload
} from "../../../core/debrid/torboxDubDownload.js";
import { loadSeriesChoice, saveSeriesChoice } from "../../../core/streams/seriesPreference.js";
import {
  findDubSources,
  primeDubMediaElement,
  stopDubAudio,
  toggleDubAudio
} from "./playerDubAudio.js";
import { autoDubTargetFor, startAutoDub } from "./playerAutoDub.js";
import { canAnalyse, canUseAudioEngine, getDubAudioContext } from "./dubAudioSync.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";

const DOWNLOAD_CHECK_MS = 3000;
const WAIT_MS = 45000;
const STEP_MS = 500;

export function isAudioMenuOn(isBrowser = Environment.isBrowser()) {
  return isBrowser;
}

function releaseHint(stream = {}) {
  const text = [stream.behaviorHints?.filename, stream.title, stream.name]
    .map((value) => String(value || ""))
    .join(" ");
  const parts = [
    /\b(2160p|4k)\b/i.test(text) ? "4K" : (text.match(/\b(1080p|720p|480p)\b/i) || [])[0],
    (text.match(/\b(remux|blu-?ray|web-?dl|webrip|hdtv)\b/i) || [])[0]
  ].filter(Boolean);
  return [stream.addonName, ...parts].filter(Boolean).join(" · ");
}

export function workingSources(sources = [], failed = null) {
  return failed ? sources.filter((source) => !failed.has(brokenStreamKey(source))) : sources;
}

// Portuguese first, always (B88), then the title's original sound, then the
// others. Each keeps its real position, which is what switching the track needs.
function trackSays(track, language) {
  return (
    pickTorboxAudioIndex(
      [
        {
          language: track.track?.language || track.languageText || "",
          title: track.label || ""
        }
      ],
      [language]
    ) >= 0
  );
}

// The Portuguese track to switch to: Brazilian before European.
function portugueseIndex(entries) {
  return pickTorboxAudioIndex(
    entries.map((entry) => ({
      language: entry.track?.language || entry.languageText || "",
      title: entry.label || ""
    })),
    ["pt-br"]
  );
}

function orderTracks(tracks, original) {
  const rank = (track) =>
    trackSays(track, "pt") ? 0 : trackSays(track, String(original || "en").slice(0, 2)) ? 1 : 2;
  return tracks
    .map((track, index) => ({ track, index }))
    .sort((left, right) => rank(left.track) - rank(right.track) || left.index - right.index);
}

const SECTION_FILE = "Português · troca o arquivo (sempre sincronizado)";
const SECTION_DOWNLOAD = "Português · baixar no TorBox";
const SECTION_VOICE = "Português · só o áudio, mantém a imagem (sincroniza)";
const SECTION_OWN = "Faixas deste vídeo";

function downloadTitle(state) {
  if (!state) return "Baixar versão dublada";
  if (state.status === "queued") return "Na fila do TorBox…";
  if (state.status === "failed") return "O download falhou · tentar de novo";
  return `Baixando… ${state.percent || 0}%`;
}

function downloadDetail({ stream, state }) {
  const seeds = seedsOf(stream);
  return [
    releaseHint(stream),
    sizeOf(stream),
    state?.status === "stalled"
      ? "parado: ninguém compartilhando agora"
      : state?.minutes
        ? `~${state.minutes} min`
        : !state && seeds != null
          ? `${seeds} compartilhando`
          : ""
  ]
    .filter(Boolean)
    .join(" · ");
}

// Two add-ons often list the very same file: one row for it, or both light up
// together (B90).
function oncePerFile(sources = []) {
  const seen = new Set();
  return sources.filter((source) => {
    const key = brokenStreamKey(source);
    if (key && seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Pure, for the tests: the rows of the sound column. Every sound there is:
// the file's Portuguese tracks, each dubbed file (played whole, so it is in
// sync), each dubbed voice over this picture, then the file's other tracks.
export function buildAudioRows({
  tracks = [],
  files = [],
  downloads = [],
  sources = [],
  failed = null,
  readyKeys = null,
  borrowedKey = "",
  original = "en"
} = {}) {
  const own = tracks.length
    ? orderTracks(tracks, original).map(({ track, index }) => ({
        kind: "track",
        index,
        title: track.label || `Faixa ${index + 1}`,
        detail: "deste vídeo",
        portuguese: trackSays(track, "pt"),
        selected: !borrowedKey && Boolean(track.selected),
        section: SECTION_OWN
      }))
    : [
        {
          kind: "track",
          index: -1,
          title: "Áudio do vídeo",
          detail: "a única faixa deste arquivo",
          selected: !borrowedKey,
          section: SECTION_OWN
        }
      ];
  const whole = oncePerFile(files).map((source) => ({
    kind: "file",
    key: brokenStreamKey(source),
    title: languageLabel(source),
    detail: releaseHint(source),
    selected: false,
    section: SECTION_FILE,
    source
  }));
  const asked = downloads.map((download) => ({
    kind: "download",
    key: download.hash,
    title: downloadTitle(download.state),
    detail: downloadDetail(download),
    selected: false,
    section: SECTION_DOWNLOAD,
    source: download.stream
  }));
  const borrowed = oncePerFile(sources).map((source) => {
    const key = brokenStreamKey(source);
    const hint = releaseHint(source);
    // Kept in the menu after a failure (B202): picking it tries again.
    const readyTag = failed?.has(key)
      ? "não sincronizou antes · toque para tentar de novo"
      : readyKeys?.has(key)
        ? "pronto · troca rápida"
        : "";
    return {
      kind: "dub",
      key,
      title: languageLabel(source),
      detail: [hint, readyTag].filter(Boolean).join(" · "),
      selected: Boolean(borrowedKey) && key === borrowedKey,
      section: SECTION_VOICE,
      source
    };
  });
  return [
    ...own.filter((row) => row.portuguese),
    ...whole,
    ...asked,
    ...borrowed,
    ...own.filter((row) => !row.portuguese)
  ];
}

function videoIdOf(screen) {
  return String(screen.params?.videoId || screen.params?.itemId || "");
}

// A finished download joins the sources, so it shows as a dubbed file.
function addReadySources(screen) {
  const known = new Set((screen.streamCandidates || []).map(hashOf));
  for (const download of dubDownloads(videoIdOf(screen))) {
    if (download.state?.status !== "ready" || known.has(download.hash)) continue;
    screen.streamCandidates = [...(screen.streamCandidates || []), readySource(download.state)];
  }
}

// While the film is open, follows the downloads asked for (B89).
export function watchDubDownloads(screen) {
  if (!AUTO_DUB_ENABLED) return;
  addReadySources(screen);
  const videoId = videoIdOf(screen);
  const token = screen.playerMountToken;
  if (screen.dubDownloadWatch === token) return;
  const pending = () =>
    dubDownloads(videoId, 50).filter(
      (download) => download.state && !["ready", "failed"].includes(download.state.status)
    );
  if (!pending().length) return;
  screen.dubDownloadWatch = token;
  void (async () => {
    let gaveUp = false;
    let retryAt = 0;
    while (pending().length) {
      await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_CHECK_MS));
      if (screen.playerMountToken !== token || Router.getCurrent() !== "player") break;
      for (const download of pending()) {
        const state = await checkDubDownload(download.hash);
        if (state?.status === "ready") {
          addReadySources(screen);
          const playing = screen.getCurrentStreamCandidate?.() || null;
          if (
            AUTO_DUB_ENABLED &&
            Environment.isBrowser() &&
            !screen.dubAudio?.active &&
            playing &&
            !isDubbedChoice(playing)
          ) {
            const target = autoDubTargetFor(screen, [playing]);
            if (target) {
              screen.showAspectToast?.("Versão dublada pronta! Sincronizando áudio…", 3500);
              void startAutoDub(screen, target);
              continue;
            }
          }
          screen.showAspectToast?.("Versão dublada pronta! Está na engrenagem", 4000);
        }
      }
      if (!gaveUp && Date.now() >= retryAt && screen.playerMountToken === token) {
        const rescue = await rescueDubDownload(videoId);
        if (rescue?.started) {
          screen.showAspectToast?.(
            "Download lento. Tentando uma versão dublada mais rápida junto…",
            4500
          );
        } else if (rescue?.failed) {
          retryAt = Date.now() + 60000;
        } else if (rescue?.exhausted) {
          gaveUp = true;
          screen.showAspectToast?.(
            "Ninguém está compartilhando a versão dublada desse filme agora",
            6000
          );
        }
      }
      screen.scheduleSourcesPanelRender?.();
    }
    if (screen.dubDownloadWatch === token) screen.dubDownloadWatch = null;
  })();
}

// Uncached TorBox torrent downloads are too slow/unreliable for live audio
// switching, so we no longer prompt the user to queue them.
export function announceDubDownload() {}

async function downloadDub(screen, row) {
  screen.showAspectToast?.("Pedindo o download ao TorBox…", 2200);
  const result = await startDubDownload(videoIdOf(screen), row.source);
  screen.showAspectToast?.(
    result.ok ? "Download iniciado. Pode assistir enquanto baixa" : result.message,
    3200
  );
  watchDubDownloads(screen);
  screen.scheduleSourcesPanelRender?.();
}

// Pre-testa em paralelo as fontes dubladas disponíveis (B202):
// quem falha é escondido do menu e quem passa fica pronto em cache.
export function precheckDubSources(screen) {
  if (!AUTO_DUB_ENABLED || !Environment.isBrowser()) return;
  const token = screen?.playerMountToken;
  if (!screen || screen.dubPrecheckToken === token) return;
  const current = screen.getCurrentStreamCandidate?.() || null;
  if (!current || isDubbedChoice(current)) return;
  const candidates = findDubSources(current, screen.streamCandidates || [], {
    title: screen.params?.playerTitle || "",
    rejected: screen.dubRejected || null
  }).slice(0, 4);
  if (!candidates.length) return;
  screen.dubPrecheckToken = token;
  const failed = (screen.dubFailed ||= new Set());
  const readyKeys = (screen.dubReadyKeys ||= new Set());
  const season = screen.params?.season ?? null;
  const episode = screen.params?.episode ?? null;
  void Promise.allSettled(
    candidates.map(async (source) => {
      const key = brokenStreamKey(source);
      if (!key || failed.has(key) || readyKeys.has(key)) return;
      const res = await DirectDebridResolver.resolveDubbedAudioSource(source, {
        season,
        episode
      }).catch(() => null);
      if (screen.playerMountToken !== token) return;
      if (res?.status === "success") {
        readyKeys.add(key);
      } else {
        failed.add(key);
      }
      screen.scheduleSourcesPanelRender?.();
    })
  );
}

export function audioRows(screen) {
  if (!AUTO_DUB_ENABLED) {
    return buildAudioRows({
      tracks: screen.getAudioEntries?.() || [],
      original: getOriginalAudioLanguage() || "en"
    });
  }
  addReadySources(screen);
  const current = screen.getCurrentStreamCandidate?.() || null;
  const playingKey = current ? brokenStreamKey(current) : "";
  const files = (screen.getOrderedStreamCandidates?.() || []).filter(
    (source) =>
      isDubbedChoice(source) &&
      brokenStreamKey(source) !== playingKey &&
      !(current?.url && source.url === current.url)
  );
  const dubSources = findDubSources(current, screen.streamCandidates || [], {
    title: screen.params?.playerTitle || "",
    rejected: screen.dubRejected || null
  });
  return buildAudioRows({
    tracks: screen.getAudioEntries?.() || [],
    files,
    downloads: [],
    sources: dubSources,
    failed: screen.dubFailed || null,
    readyKeys: screen.dubReadyKeys || null,
    original: getOriginalAudioLanguage() || "en",
    borrowedKey: screen.dubAudio || screen.dubAudioLoading ? screen.borrowedAudioKey || "" : ""
  });
}

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function audioColumnMarkup(rows = []) {
  return rows
    .map((row, index) => {
      const heading =
        row.section && row.section !== rows[index - 1]?.section
          ? `<div class="player-audio-section">${escape(row.section)}</div>`
          : "";
      return (
        heading +
        `<button type="button" class="player-audio-row${row.selected ? " selected" : ""}" data-audio-row="${index}" data-native-click>` +
        `<span class="player-audio-title">${escape(row.title)}</span>` +
        `<span class="player-audio-detail">${escape(row.detail)}</span></button>`
      );
    })
    .join("");
}

export async function waitForPicture() {
  const deadline = Date.now() + WAIT_MS;
  const video = () => PlayerController.video;
  while (Date.now() < deadline && !(video()?.readyState >= 3 && video()?.currentTime > 0)) {
    await new Promise((resolve) => setTimeout(resolve, STEP_MS));
  }
  return video()?.readyState >= 3 ? video() : null;
}

// The chosen voice first; when it cannot be loaded, the next ones (B82).
// What the person is listening to, kept when the picture changes (B85):
// "pt" (Portuguese in the file), "original", or "borrowed" (a voice from another
// source). Set by their choices; otherwise read from what is playing.
export function currentAudioIntent(screen) {
  forgetOtherTitle(screen);
  if (screen.audioIntent) return screen.audioIntent;
  if (screen.dubAudio?.active) return { kind: "borrowed", key: screen.borrowedAudioKey || "" };
  const selected = (screen.getAudioEntries?.() || []).find((entry) => entry.selected);
  if (selected && trackSays(selected, "pt")) return { kind: "pt" };
  // A track with no language says nothing: the source's name decides.
  if (selected && hasKnownLanguage(selected)) return { kind: "original" };
  const playing = screen.getCurrentStreamCandidate?.() || null;
  return { kind: playing && isDubbedChoice(playing) ? "pt" : "original" };
}

function hasKnownLanguage(entry) {
  const language = String(entry.track?.language || entry.languageText || "")
    .trim()
    .toLowerCase();
  if (language && !/^(und|unk|unknown|mis|zxx|desconhecido)$/.test(language)) return true;
  return ["en", String(getOriginalAudioLanguage() || "en").slice(0, 2)].some((code) =>
    trackSays(entry, code)
  );
}

// The player screen is reused: what was heard in another title or episode says
// nothing about this one.
function forgetOtherTitle(screen) {
  if (screen.audioIntentMount === screen.playerMountToken) return;
  screen.audioIntentMount = screen.playerMountToken;
  screen.audioIntent = null;
  screen.borrowedAudioKey = "";
}

// Pure, for the tests: which source to play for a resolution so that the sound
// stays as chosen, and which voice to borrow when the file cannot give it.
export function planPicture({ intent, choices = [], borrowed = null, findVoice = () => null }) {
  const dubbed = choices.find(isDubbedChoice) || null;
  const original = choices.find((choice) => !isDubbedChoice(choice)) || null;
  if (intent?.kind === "original") return { target: original || dubbed, voice: null };
  if (intent?.kind === "borrowed") return { target: original || dubbed, voice: borrowed };
  if (dubbed) return { target: dubbed, voice: null };
  // Portuguese wanted, none in this resolution: the picture, with the best
  // dubbed voice over it. The delay is found by itself (B205).
  return { target: original, voice: original ? findVoice(original) : null };
}

// The dub syncs by listening to the picture's sound, which the page may only
// read when it comes through TorBox's converted stream (B87). A direct TorBox
// file is switched to that stream first, at the same moment.
export async function listenablePicture(screen, video, { addIfMissing = false } = {}) {
  if (canAnalyse(video)) return video;
  const candidate = screen.getCurrentStreamCandidate?.() || null;
  const meta = candidate?.torboxStreamMeta || candidate?.raw?.torboxStreamMeta || null;
  if (!candidate || typeof screen.playStreamByUrl !== "function") return video;
  // Without the data of a file Nuvio opened itself, look for it in TorBox (B93).
  const result = await (
    meta
      ? DirectDebridResolver.switchTorboxAudioTrack(meta, Number(meta.selectedAudioIndex) || 0)
      : DirectDebridResolver.adoptTorboxStream(candidate, {
          addIfMissing,
          season: screen.params?.season ?? null,
          episode: screen.params?.episode ?? null
        })
  ).catch(() => null);
  screen.convertFailure = result?.status === "success" ? "" : result?.status || "error";
  if (result?.status !== "success" || !result.url) return video;
  if (result.meta) candidate.torboxStreamMeta = result.meta;
  candidate.url = result.url;
  candidate.mimeType = result.mimeType;
  await screen.playStreamByUrl(result.url, {
    preservePlaybackState: true,
    sourceCandidate: candidate
  });
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline && !canAnalyse(PlayerController.video)) {
    await new Promise((resolve) => setTimeout(resolve, STEP_MS));
  }
  return (await waitForPicture()) || video;
}

// True once the person picked another sound, or another episode opened.
function choiceChanged(screen) {
  const mount = screen.playerMountToken;
  const token = screen.audioChoiceToken;
  return () => screen.playerMountToken !== mount || screen.audioChoiceToken !== token;
}

async function borrow(screen, source, { mediaElement = null } = {}) {
  if (!AUTO_DUB_ENABLED) {
    mediaElement?.remove?.();
    return;
  }
  const stale = choiceChanged(screen);
  const picture = await waitForPicture();
  if (!picture || stale()) {
    mediaElement?.remove?.();
    return;
  }
  // For direct files DubAudioSync can estimate the offset on the server.
  const video = picture;
  if (stale() || screen.dubAudio || screen.dubAudioLoading) {
    mediaElement?.remove?.();
    return;
  }
  const others = audioRows(screen)
    .filter(
      (row) =>
        row.kind === "dub" && row.key !== brokenStreamKey(source) && !screen.dubFailed?.has(row.key)
    )
    .map((row) => row.source);
  for (let i = 0; i < [source, ...others].length; i += 1) {
    const candidate = [source, ...others][i];
    const key = brokenStreamKey(candidate);
    screen.borrowedAudioKey = key;
    await toggleDubAudio(screen, video, {
      source: candidate,
      mediaElement: i === 0 || !canUseAudioEngine() ? mediaElement : null,
      // It never synced: the next voice that still may (B87).
      onGiveUp: () => {
        if (stale()) return;
        const next = audioRows(screen).find(
          (row) => row.kind === "dub" && !screen.dubFailed?.has(row.key)
        );
        if (next)
          void borrow(screen, next.source, {
            mediaElement: canUseAudioEngine() ? null : mediaElement
          });
        else screen.borrowedAudioKey = "";
      }
    });
    // Stop when it works, or when the person cancelled (it did not fail).
    if (stale() || screen.dubAudio || !screen.dubFailed?.has(key)) return;
  }
  screen.borrowedAudioKey = "";
}

// The dubbed file itself, at the same moment: its sound needs no syncing (B88).
async function playDubbedFile(screen, source) {
  if (screen.dubAudio || screen.dubAudioLoading) stopDubAudio(screen);
  screen.borrowedAudioKey = "";
  screen.audioIntent = { kind: "pt" };
  const stale = choiceChanged(screen);
  screen.rearmSourceFallback?.(source);
  await screen.playStreamCandidate(source, { preservePlaybackState: true });
  // A file that starts in another language (anime): switch to its Portuguese.
  if (!(await waitForPicture()) || stale()) return;
  const entries = screen.getAudioEntries?.() || [];
  if (entries.some((entry) => entry.selected && trackSays(entry, "pt"))) return;
  const index = portugueseIndex(entries);
  if (index >= 0) screen.applyAudioTrack?.(index, { rememberSelection: true });
}

// Only series: the choice is repeated on the next episodes (B91).
function rememberChoice(screen, patch) {
  if (screen.params?.season == null) return;
  saveSeriesChoice(screen.params.itemId, patch);
}

// When an episode starts, its sound is set as chosen before.
export async function applySeriesChoice(screen) {
  forgetOtherTitle(screen);
  if (screen.seriesChoiceApplied === screen.playerMountToken || screen.params?.season == null)
    return;
  const audio = loadSeriesChoice(screen.params.itemId)?.audio;
  if (!audio || (!AUTO_DUB_ENABLED && audio === "borrowed")) {
    // Nothing saved when the episode started: what is chosen from now on is
    // already playing and must not be applied again on the next play or seek.
    screen.seriesChoiceApplied = screen.playerMountToken;
    return;
  }
  screen.audioIntent = { kind: audio };
  if (audio !== "borrowed") screen.seriesChoiceApplied = screen.playerMountToken;
  if (audio === "borrowed") {
    const playing = screen.getCurrentStreamCandidate?.() || null;
    if (playing && isDubbedChoice(playing)) {
      screen.seriesChoiceApplied = screen.playerMountToken;
      return;
    }
    const voice = audioRows(screen).find(
      (row) => row.kind === "dub" && !screen.dubFailed?.has(row.key)
    );
    // The dubbed sources may still be arriving: tried again on the next play.
    if (!voice) return;
    screen.seriesChoiceApplied = screen.playerMountToken;
    screen.audioIntent = { kind: "borrowed", key: voice.key };
    await borrow(screen, voice.source);
    return;
  }
  const language = audio === "pt" ? "pt" : String(getOriginalAudioLanguage() || "en").slice(0, 2);
  const entries = screen.getAudioEntries?.() || [];
  if (entries.some((entry) => entry.selected && trackSays(entry, language))) return;
  const index =
    language === "pt"
      ? portugueseIndex(entries)
      : entries.findIndex((entry) => trackSays(entry, language));
  if (index >= 0) screen.applyAudioTrack?.(index, { rememberSelection: true });
}

export async function chooseAudioRow(screen, row) {
  if (!row) return;
  if (!AUTO_DUB_ENABLED && row.kind !== "track") return;
  // The menu stays open to show the progress.
  if (row.kind === "download") {
    await downloadDub(screen, row);
    return;
  }
  screen.closeSourcesPanel?.();
  forgetOtherTitle(screen);
  screen.audioChoiceToken = {};
  screen.seriesChoiceApplied = screen.playerMountToken;
  if (row.kind === "file") {
    rememberChoice(screen, {
      audio: "pt",
      resolution: resolutionId(row.source),
      addon: row.source.addonName
    });
    await playDubbedFile(screen, row.source);
    return;
  }
  if (row.kind === "dub") {
    rememberChoice(screen, { audio: "borrowed" });
    // Picked by hand: tried again even if it failed before.
    screen.dubFailed?.delete(row.key);
    // Inside the click, so the browser lets the audio engine start and iOS
    // unlocks the hidden dub element during the gesture.
    void getDubAudioContext()?.resume?.();
    const mediaElement = primeDubMediaElement();
    if (screen.dubAudio || screen.dubAudioLoading) stopDubAudio(screen);
    screen.audioIntent = { kind: "borrowed", key: row.key };
    await borrow(screen, row.source, { mediaElement });
    return;
  }
  screen.borrowedAudioKey = "";
  screen.borrowedAudioSource = null;
  screen.audioIntent = { kind: row.portuguese ? "pt" : "original" };
  rememberChoice(screen, { audio: screen.audioIntent.kind });
  if (screen.dubAudio || screen.dubAudioLoading)
    stopDubAudio(screen, { notify: true, byPerson: false });
  if (row.index >= 0) screen.applyAudioTrack?.(row.index, { rememberSelection: true });
}

// A new resolution changes the picture only: the sound stays as chosen (B85).
export async function choosePicture(screen, resolution) {
  const playing = screen.getCurrentStreamCandidate?.() || null;
  let intent = currentAudioIntent(screen);
  // English only because the file opened that way is not a choice (B205).
  if (!screen.audioIntent && intent.kind === "original" && prefersPortugueseAudio())
    intent = { kind: "pt" };
  // Only guessed from what is playing: not a choice to repeat on the series.
  if (!screen.audioIntent) screen.inferredAudioIntent = intent;
  const chosen = intent !== screen.inferredAudioIntent;
  const candidates = screen.streamCandidates || [];
  const borrowed =
    intent.kind === "borrowed" && intent.key
      ? candidates.find((source) => brokenStreamKey(source) === intent.key) || null
      : null;
  const { target, voice } = planPicture({
    intent,
    choices: languageChoices(screen.getOrderedStreamCandidates(), resolution, playing),
    borrowed,
    findVoice: (picture) =>
      AUTO_DUB_ENABLED && prefersPortugueseAudio()
        ? findDubSources(picture, candidates, {
            title: screen.params?.playerTitle || "",
            rejected: screen.dubRejected || null
          }).find((source) => !screen.dubFailed?.has(brokenStreamKey(source))) || null
        : null
  });
  if (!target || target === playing || (playing?.url && target.url === playing.url)) return;
  void getDubAudioContext()?.resume?.();
  screen.audioIntent = intent;
  screen.audioChoiceToken = {};
  screen.seriesChoiceApplied = screen.playerMountToken;
  rememberChoice(screen, {
    ...(chosen ? { audio: intent.kind } : {}),
    resolution,
    addon: target.addonName
  });
  screen.closeSourcesPanel?.();
  screen.rearmSourceFallback?.(target);
  await screen.playStreamCandidate(target, { preservePlaybackState: true });
  if (voice) {
    const stale = choiceChanged(screen);
    if (!(await waitForPicture()) || stale()) return;
    // The file may carry Portuguese after all, whatever its name says.
    const entries = screen.getAudioEntries?.() || [];
    const index = intent.kind === "borrowed" ? -1 : portugueseIndex(entries);
    if (index >= 0) {
      if (!entries[index]?.selected) screen.applyAudioTrack?.(index, { rememberSelection: true });
      return;
    }
    await borrow(screen, voice);
  } else if (intent.kind === "pt" && !isDubbedChoice(target)) {
    screen.showAspectToast?.(
      "Sem arquivo dublado nesta qualidade. As vozes em português estão na engrenagem",
      3200
    );
  }
}
