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

// Pure, for the tests: the rows of the sound column.
export function buildAudioRows({ tracks = [], sources = [], borrowedKey = "" } = {}) {
  const own = tracks.length
    ? tracks.map((track, index) => ({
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
  const sources = findDubSources(current, screen.streamCandidates || [], {
    title: screen.params?.playerTitle || "",
    rejected: screen.dubRejected || null
  }).slice(0, MAX_BORROWED);
  return buildAudioRows({
    tracks: screen.getAudioEntries?.() || [],
    sources,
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

async function borrow(screen, source) {
  const video = await waitForPicture();
  if (!video) return;
  screen.borrowedAudioKey = brokenStreamKey(source);
  await toggleDubAudio(screen, video, { source });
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
