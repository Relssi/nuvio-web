import { PlayerController } from "../../../core/player/playerController.js";
import {
  mediaProbeIdentity,
  prepareServerMedia,
  serverMediaEnabled,
  serverSourceUrl
} from "../../../core/player/serverMedia.js";
import { DubAudioSync } from "./dubAudioSync.js";
import { primeDubMediaElement, stopDubAudio } from "./playerDubAudio.js";
import { setDubProbe } from "../../../core/debrid/torboxDubProbeStore.js";
import { PlayerSettingsStore } from "../../../data/local/playerSettingsStore.js";

export async function refreshServerAudio(
  screen,
  url,
  context,
  candidate,
  { playbackReady, audioIndex, force = false } = {}
) {
  if (
    !serverMediaEnabled() ||
    !globalThis.__NUVIO_HF_MEDIA__ ||
    !PlayerSettingsStore.get().serverAacEnabled
  )
    return;
  screen.serverAudioRequest?.abort();
  if (screen.serverAudioSync && screen.dubAudio === screen.serverAudioSync) stopDubAudio(screen);
  if (context?.clearKeys || ["channel", "live"].includes(context?.itemType)) return;
  const controller = new AbortController();
  screen.serverAudioRequest = controller;
  const mount = screen.playerMountToken;
  const current = () =>
    !controller.signal.aborted &&
    screen.serverAudioRequest === controller &&
    screen.isActiveMountToken(mount) &&
    screen.activePlaybackUrl === url;
  const element = primeDubMediaElement();
  let sync = null;
  try {
    const source = await serverSourceUrl(url, candidate, context, controller.signal);
    const result = await prepareServerMedia(source, {
      mode: "audio",
      identity: mediaProbeIdentity(candidate, context),
      headers: context.requestHeaders || {},
      audioIndex,
      signal: controller.signal
    });
    if (!current() || !result) return;
    const probe = result.probe;
    const selected =
      probe?.tracks?.find((track) => track.audioIndex === audioIndex) || probe?.selected;
    screen.serverMediaAudio = {
      url,
      context,
      candidate,
      ...probe,
      selectedIndex: selected?.audioIndex ?? 0
    };
    if (
      candidate &&
      (candidate.fileIdx ?? candidate.raw?.fileIdx ?? candidate.clientResolve?.fileIdx) != null &&
      ["tagged_brazilian", "tagged_portuguese", "no_portuguese_tag"].includes(probe?.status)
    ) {
      setDubProbe(candidate, probe.status !== "no_portuguese_tag", {
        tracks: probe.tracks.length,
        source: "ffprobe-tags"
      });
    }
    screen.invalidateTrackDialogCaches?.();
    if (probe?.status === "probe_failed" || probe?.status === "unverified")
      screen.showAspectToast?.("Idioma do áudio não confirmado", 3000);
    else if (probe?.status === "no_portuguese_tag")
      screen.showAspectToast?.("Nenhuma faixa etiquetada em português", 3000);
    if (!selected) return;
    if (
      !force &&
      audioIndex == null &&
      /^(?:ac3|eac3|ac-3|e-ac-3|truehd)$/i.test(selected.codec || "")
    )
      return;
    // The browser already plays the first AAC-LC stereo track; no conversion needed.
    const nativeIndex = /\.m3u8(?:[?#]|$)/i.test(url)
      ? (candidate?.torboxStreamMeta?.selectedAudioIndex ??
        candidate?.raw?.torboxStreamMeta?.selectedAudioIndex ??
        0)
      : 0;
    if (
      selected.audioIndex === nativeIndex &&
      selected.codec === "aac" &&
      selected.profile === "LC" &&
      selected.channels > 0 &&
      selected.channels <= 2
    )
      return;
    await playbackReady;
    if (
      !current() ||
      !PlayerController.video ||
      (screen.dubAudio && screen.dubAudio !== screen.serverAudioSync)
    )
      return;
    sync = new DubAudioSync(PlayerController.video);
    screen.serverAudioSync = sync;
    screen.dubAudio = sync;
    const offset =
      selected.startTime != null && probe.videoStart != null
        ? probe.videoStart - selected.startTime
        : 0;
    await sync.start(result.url, {
      remembered: { offset, ratio: 1, manual: true, server: true },
      skipDurationCheck: true,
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
    if (!current()) {
      sync.stop();
      return;
    }
    screen.renderControlButtons?.();
  } catch (_) {
    sync?.stop();
    if (screen.dubAudio === sync) screen.dubAudio = null;
    if (screen.serverAudioSync === sync) screen.serverAudioSync = null;
    if (current())
      screen.showAspectToast?.("Não foi possível preparar o áudio pelo servidor", 3000);
  } finally {
    if (!sync || screen.serverAudioSync !== sync) element?.remove();
  }
}
