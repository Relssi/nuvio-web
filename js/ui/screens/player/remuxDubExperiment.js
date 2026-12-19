// EXPERIMENT (B287), iPhone/iPad only: instead of playing the dub in a second
// hidden video and chasing its drift, the VipsClub server joins the picture and
// the dubbed audio into ONE stream already in sync (the delay comes from the
// EternalDub measure). Anything that fails here returns false and the normal
// dub (B213/B215) carries on, untouched.
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { brokenStreamKey } from "../../../core/streams/brokenStreamStore.js";
import { logProblem } from "../../../core/diagnostics/problemLog.js";
import { PlayerController } from "../../../core/player/playerController.js";
import { requestDubOffset, requestRemuxStream, stopRemuxSession } from "./remuxDubClient.js";

// On again (B292) after the stream format and start were fixed (B291). Turn it
// off to go back to the second-video dub everywhere.
export const REMUX_DUB_EXPERIMENT = true;
const MAX_SOURCES = 3;
const SEEK_WAIT_MS = 15000;
const SEEK_PREPARE_MS = 120000;

export function isAppleMobileDevice() {
  const agent = String(globalThis.navigator?.userAgent || "");
  return (
    /iPhone|iPad|iPod/i.test(agent) ||
    (/Macintosh/i.test(agent) && Number(globalThis.navigator?.maxTouchPoints || 0) > 1)
  );
}

// Only reached by devices that cannot listen to the sound (the caller checks).
export function remuxExperimentApplies() {
  return REMUX_DUB_EXPERIMENT;
}

function notice(text, percent) {
  const node = globalThis.document?.getElementById("nuvio-dub-start-notice");
  if (!node) return;
  if (percent != null) node.__percent?.(percent);
  const label = node.querySelector("p");
  if (label && text) label.textContent = text;
}

// True when the stream with the dub is playing. False: use the normal dub.
export async function tryServerRemuxDub(screen, video, current, sources, { stillLoading }) {
  const videoUrl = String(screen?.activePlaybackUrl || current?.url || "").trim();
  if (!/^https?:\/\//i.test(videoUrl) || typeof screen?.playStreamByUrl !== "function")
    return false;
  const startAt = Math.max(0, Math.floor(Number(video?.currentTime || 0)));
  let percent = 3;
  const creep = setInterval(() => {
    percent = Math.min(90, percent + 2);
    notice("", percent);
  }, 1500);
  try {
    for (const source of sources.slice(0, MAX_SOURCES)) {
      if (!stillLoading()) return false;
      notice("Configurando sua dublagem, aguarde…", percent);
      const resolved = await DirectDebridResolver.resolveDubbedAudioSource(source, {
        season: screen?.params?.season ?? null,
        episode: screen?.params?.episode ?? null
      }).catch(() => null);
      if (resolved?.status !== "success" || !resolved.url) continue;
      if (!stillLoading()) return false;
      notice("Configurando sua dublagem, aguarde…", percent);
      const measured = await requestDubOffset(
        {
          mainUrl: videoUrl,
          dubUrl: resolved.url,
          mainDuration: video?.duration || 0,
          dubDuration: 0
        },
        { timeoutMs: 100000 }
      ).catch(() => null);
      if (!measured) {
        // Joining with a delay of 0 would be out of step: try the next voice.
        logProblem("Dublagem pelo servidor: sem medida de atraso", "voz descartada");
        continue;
      }
      if (!stillLoading()) return false;
      notice("Configurando sua dublagem, aguarde…", percent);
      const remux = await requestRemuxStream({
        videoUrl,
        audioUrl: resolved.url,
        offset: measured?.offset || 0,
        ratio: measured?.ratio || 1,
        start: 0
      }).catch((error) => ({ ok: false, error: String(error?.message || error) }));
      if (!remux?.ok || !remux.hlsUrl) {
        logProblem("Dublagem pelo servidor não abriu", remux?.error || "sem resposta");
        continue;
      }
      if (!stillLoading()) {
        stopRemuxSession(remux.sessionId);
        return false;
      }
      // The stream always starts at the movie's own 0, so the clock, the
      // subtitles and the saved position stay the movie's (B292).
      screen.remuxDub = {
        sessionId: remux.sessionId,
        originalUrl: videoUrl,
        originalCandidate: current,
        startAt: 0,
        duration: Number.isFinite(Number(video?.duration)) ? Number(video.duration) : 0
      };
      screen.borrowedAudioKey = brokenStreamKey(source);
      logProblem(
        "Dublagem pelo servidor: ligada",
        `atraso ${Number(measured?.offset || 0).toFixed(2)}s · velocidade ${Number(measured?.ratio || 1).toFixed(4)} · retoma em ${startAt}s`
      );
      notice("Configurando sua dublagem, aguarde…", 95);
      await screen.playStreamByUrl(remux.hlsUrl, {
        preservePlaybackState: false,
        sourceCandidate: current
          ? { ...current, url: remux.hlsUrl, mimeType: "application/vnd.apple.mpegurl" }
          : null
      });
      await seekJoinedStream(startAt);
      return true;
    }
    return false;
  } finally {
    clearInterval(creep);
  }
}

// Back to where the person was, once the server has made that part (it makes
// the stream faster than it plays, a long wait is only for a late point).
async function seekJoinedStream(seconds) {
  if (!(seconds > 1)) return;
  const deadline = Date.now() + SEEK_PREPARE_MS;
  while (Date.now() < deadline) {
    const picture = PlayerController.video;
    const ranges = picture?.seekable;
    if (picture && picture.readyState >= 1 && ranges?.length) {
      if (ranges.end(ranges.length - 1) >= seconds + 1) {
        try {
          picture.currentTime = seconds;
        } catch (_) {
          // The person can seek by hand.
        }
        return;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
}

// Off again: forget the joined stream and, when the person turned it off, go back
// to the original file at the same moment.
export async function endRemuxDub(screen, { restore = false } = {}) {
  const info = screen?.remuxDub;
  if (!info) return;
  screen.remuxDub = null;
  stopRemuxSession(info.sessionId);
  if (!restore || typeof screen.playStreamByUrl !== "function") return;
  const position = info.startAt + Number(PlayerController.video?.currentTime || 0);
  await screen.playStreamByUrl(info.originalUrl, {
    preservePlaybackState: false,
    sourceCandidate: info.originalCandidate
  });
  const deadline = Date.now() + SEEK_WAIT_MS;
  while (Date.now() < deadline) {
    const picture = PlayerController.video;
    if (picture && picture.readyState >= 1) {
      try {
        picture.currentTime = position;
      } catch (_) {
        // The original file may not be seekable yet; the person can seek by hand.
      }
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}
