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
import { languageLabel, languageChoices } from "../../../core/streams/playerQualityMenu.js";
import { findDubSources, stopDubAudio, toggleDubAudio } from "./playerDubAudio.js";
import { getDubAudioContext } from "./dubAudioSync.js";

const MAX_BORROWED = 4;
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

// The title's original sound first, then Portuguese, then the others (B83).
// Each keeps its real position, which is what switching the track needs.
function orderTracks(tracks, original) {
  const says = (track, language) =>
    pickTorboxAudioIndex(
      [
        {
          language: track.track?.language || track.languageText || "",
          title: track.label || ""
        }
      ],
      [language]
    ) >= 0;
  const rank = (track) =>
    says(track, String(original || "en").slice(0, 2)) ? 0 : says(track, "pt") ? 1 : 2;
  return tracks
    .map((track, index) => ({ track, index }))
    .sort((left, right) => rank(left.track) - rank(right.track) || left.index - right.index);
}

// Pure, for the tests: the rows of the sound column.
export function buildAudioRows({
  tracks = [],
  sources = [],
  borrowedKey = "",
  original = "en"
} = {}) {
  const own = tracks.length
    ? orderTracks(tracks, original).map(({ track, index }) => ({
        kind: "track",
        index,
        title: track.label || `Faixa ${index + 1}`,
        detail: "deste vídeo",
        selected: !borrowedKey && Boolean(track.selected)
      }))
    : [
        {
          kind: "track",
          index: -1,
          title: "Áudio do vídeo",
          detail: "a única faixa deste arquivo",
          selected: !borrowedKey
        }
      ];
  const borrowed = sources.map((source) => ({
    kind: "dub",
    key: brokenStreamKey(source),
    title: languageLabel(source),
    detail: `de outra fonte · ${releaseHint(source)}`,
    selected: Boolean(borrowedKey) && brokenStreamKey(source) === borrowedKey,
    source
  }));
  return [...own, ...borrowed];
}

export function audioRows(screen) {
  const current = screen.getCurrentStreamCandidate?.() || null;
  const sources = workingSources(
    findDubSources(current, screen.streamCandidates || [], {
      title: screen.params?.playerTitle || "",
      rejected: screen.dubRejected || null
    }),
    screen.dubFailed
  ).slice(0, MAX_BORROWED);
  return buildAudioRows({
    tracks: screen.getAudioEntries?.() || [],
    sources,
    original: getOriginalAudioLanguage() || "en",
    borrowedKey: screen.dubAudio || screen.dubAudioLoading ? screen.borrowedAudioKey || "" : ""
  });
}

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function audioColumnMarkup(rows = []) {
  return rows
    .map(
      (row, index) =>
        `<button type="button" class="player-audio-row${row.selected ? " selected" : ""}" data-audio-row="${index}" data-native-click>` +
        `<span class="player-audio-title">${escape(row.title)}</span>` +
        `<span class="player-audio-detail">${escape(row.detail)}</span></button>`
    )
    .join("");
}

async function waitForPicture() {
  const deadline = Date.now() + WAIT_MS;
  const video = () => PlayerController.video;
  while (Date.now() < deadline && !(video()?.readyState >= 3 && video()?.currentTime > 0)) {
    await new Promise((resolve) => setTimeout(resolve, STEP_MS));
  }
  return video()?.readyState >= 3 ? video() : null;
}

// The chosen voice first; when it cannot be loaded, the next ones (B82).
async function borrow(screen, source) {
  const video = await waitForPicture();
  if (!video) return;
  const others = audioRows(screen)
    .filter((row) => row.kind === "dub" && row.key !== brokenStreamKey(source))
    .map((row) => row.source);
  for (const candidate of [source, ...others]) {
    const key = brokenStreamKey(candidate);
    screen.borrowedAudioKey = key;
    await toggleDubAudio(screen, video, { source: candidate });
    // Stop when it works, or when the person cancelled (it did not fail).
    if (screen.dubAudio || !screen.dubFailed?.has(key)) return;
  }
  screen.borrowedAudioKey = "";
}

export async function chooseAudioRow(screen, row) {
  if (!row) return;
  screen.closeSourcesPanel?.();
  if (row.kind === "dub") {
    // Inside the click, so the browser lets the audio engine start.
    void getDubAudioContext()?.resume?.();
    if (screen.dubAudio || screen.dubAudioLoading) stopDubAudio(screen);
    await borrow(screen, row.source);
    return;
  }
  screen.borrowedAudioKey = "";
  screen.borrowedAudioSource = null;
  if (screen.dubAudio || screen.dubAudioLoading) stopDubAudio(screen, { notify: true });
  if (row.index >= 0) screen.applyAudioTrack?.(row.index, { rememberSelection: true });
}

// A new resolution changes the picture only: a borrowed voice is put back.
export async function choosePicture(screen, resolution) {
  const playing = screen.getCurrentStreamCandidate?.() || null;
  const target = languageChoices(screen.getOrderedStreamCandidates(), resolution, playing)[0];
  if (!target || target === playing || (playing?.url && target.url === playing.url)) return;
  void getDubAudioContext()?.resume?.();
  const borrowedKey = screen.dubAudio ? screen.borrowedAudioKey : "";
  const borrowed = borrowedKey
    ? (screen.streamCandidates || []).find((s) => brokenStreamKey(s) === borrowedKey)
    : null;
  screen.closeSourcesPanel?.();
  screen.rearmSourceFallback?.(target);
  await screen.playStreamCandidate(target, { preservePlaybackState: true });
  if (borrowed) await borrow(screen, borrowed);
}
