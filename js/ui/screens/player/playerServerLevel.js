// B383: volume leveling for a source the browser may not listen to (a direct
// file from an add-on). The site's own server converts only the sound, which
// comes from this site and so can go through the leveler; the picture stays on
// its own link, muted.
import { isTvBrowser } from "../../../core/diagnostics/liteMode.js";
import { PlayerController } from "../../../core/player/playerController.js";
import {
  mediaProbeIdentity,
  prepareServerMedia,
  serverMediaEnabled,
  serverSourceUrl
} from "../../../core/player/serverMedia.js";
import { DubAudioSync, routeToOutput } from "./dubAudioSync.js";
import { primeDubMediaElement } from "./playerDubAudio.js";

export async function levelThroughServer(screen) {
  const video = PlayerController.video;
  const url = screen.activePlaybackUrl;
  // B392: a second sound beside the film freezes a TV.
  if (isTvBrowser()) return false;
  if (!serverMediaEnabled() || !video || !url || screen.dubAudio) return false;
  const mount = screen.playerMountToken;
  const same = () => screen.isActiveMountToken(mount) && screen.activePlaybackUrl === url;
  const element = primeDubMediaElement();
  let sync = null;
  try {
    const candidate = screen.getCurrentStreamCandidate?.() || {};
    // A link tied to this device (AIOStreams) is asked for again by the server.
    const context = screen.buildPlaybackContext?.(candidate) || {};
    const source = await serverSourceUrl(url, candidate, context);
    const result = await prepareServerMedia(source, {
      mode: "audio",
      identity: mediaProbeIdentity(candidate, context),
      headers: context.requestHeaders || {}
    });
    const probe = result?.probe;
    // Without the length the sound could not follow a jump in the film.
    if (!same() || screen.dubAudio || !(probe?.duration > 0)) return false;
    const track = probe.selected;
    const offset =
      track?.startTime != null && probe.videoStart != null ? probe.videoStart - track.startTime : 0;
    sync = new DubAudioSync(video);
    screen.dubAudio = sync;
    await sync.start(result.url, {
      remembered: { offset, ratio: 1, manual: true, server: true },
      skipDurationCheck: true,
      onStatus: (state) => {
        if (state === "stuck")
          setTimeout(
            () => void import("./playerDubAudio.js").then((m) => m.dropStuckDub(screen, video)),
            0
          );
      },
      alignedStart: 0,
      allowManualFallback: true,
      mediaElement: element,
      systemMuted: () =>
        Boolean(
          PlayerController.startupPresentationAudioMuted ||
          PlayerController.startupAudioGateActive ||
          PlayerController.dubCoverMuted
        )
    });
    if (!same() || screen.dubAudio !== sync || !(await routeToOutput(sync.dub))) return false;
    screen.serverLevelSync = sync;
    return true;
  } catch (_) {
    return false;
  } finally {
    if (!sync || screen.serverLevelSync !== sync) {
      sync?.stop();
      if (sync && screen.dubAudio === sync) screen.dubAudio = null;
      element?.remove?.();
    }
  }
}
