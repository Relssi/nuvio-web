// The film opens behind its artwork until the Portuguese voice is really on
// (B211): no watching in the original first, no waiting on a black screen.
// The picture runs muted underneath (the voice is loaded against it) and goes
// back to where it started when the artwork comes off.
import { PlayerController } from "../../../core/player/playerController.js";
import { logProblem } from "../../../core/diagnostics/problemLog.js";

const POLL_MS = 300;
export const COVER_MAX_MS = 45000;
const NO_COVER = { settle() {} };

// Is what the person would get now final? "tap" is: it needs their finger.
export function dubIsOn(sync) {
  if (!sync?.active || !sync.dub) return false;
  if (sync.autoStatus === "tap") return true;
  if (sync.autoStatus === "finding" || sync.autoStatus === "unsure") return false;
  return Boolean(sync.heard && !sync.dub.paused && sync.dub.readyState >= 3);
}

export function startDubCover(
  screen,
  { controller = PlayerController, isHere = () => true, now = Date.now } = {}
) {
  if (typeof screen?.updateLoadingVisibility !== "function") return NO_COVER;
  screen.dubCover?.release?.();
  const began = now();
  let settled = false;
  let startAt = null;
  let timer = null;
  const cover = {
    settle() {
      settled = true;
    },
    check() {
      if (screen.dubCover !== cover) return clearInterval(timer);
      const video = controller.video;
      if (
        startAt == null &&
        video &&
        !screen.pendingPlaybackRestore &&
        !video.paused &&
        video.readyState >= 3 &&
        video.currentTime > 0
      )
        startAt = video.currentTime;
      const sync = screen.dubAudio;
      if (!isHere() || screen.isStartupErrorVisible?.()) return cover.release();
      if (dubIsOn(sync)) return cover.release();
      if (settled && !sync && !screen.dubAudioLoading) return cover.release();
      if (now() - began > COVER_MAX_MS) {
        logProblem("O português não ficou pronto em 45s, o filme abriu mesmo assim");
        return cover.release();
      }
    },
    release() {
      clearInterval(timer);
      if (screen.dubCover !== cover) return;
      screen.dubCover = null;
      controller.dubCoverMuted = false;
      const video = controller.video;
      if (video && isHere()) {
        if (startAt != null && video.currentTime - startAt > 3) video.currentTime = startAt;
        controller.applyStartupAudioGateToVideo?.();
        const sync = screen.dubAudio;
        if (sync?.active) {
          if (sync.graph) sync.applyMutes?.();
          else if (!sync.dubBlocked) video.muted = true;
        }
      }
      screen.updateLoadingVisibility();
    }
  };
  screen.dubCover = cover;
  controller.dubCoverMuted = true;
  controller.applyStartupAudioGateToVideo?.();
  screen.updateLoadingVisibility();
  timer = setInterval(cover.check, POLL_MS);
  return cover;
}
