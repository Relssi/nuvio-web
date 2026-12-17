// Play automático (B196, em teste): se o que abriu não tem português, liga
// sozinho a dublagem automática que já existe na engrenagem. Não muda o som
// nem a sincronia: só aperta o mesmo botão.
import { PlayerController } from "../../../core/player/playerController.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { getDubProbe } from "../../../core/debrid/torboxDubProbeStore.js";
import { pickTorboxAudioIndex } from "../../../core/debrid/torboxAudioChoice.js";
import { isSmartPlayOn } from "../../../core/streams/smartPlay.js";
import { dubProbeKey } from "../../../core/debrid/torboxDubProbeStore.js";
import { loadSeriesChoice } from "../../../core/streams/seriesPreference.js";
import { dubRank, prefersPortugueseAudio } from "../../../core/streams/streamOrdering.js";
import { Router } from "../../navigation/routerState.js";
import { autoDubTargetFor, startAutoDub } from "./playerAutoDub.js";
import { hasPreparedDub } from "./dubPrepared.js";
import { startDubCover } from "./dubStartCover.js";

const STEP_MS = 2000;
const SLICE_MS = 250;
const TRIES = 10;
// Each check is a createtorrent on TorBox: a couple per play, and a source
// whose check failed is not asked again.
const MAX_PROBES = 2;
const failedProbes = new Set();

const keepsOtherSound = (kind) => kind === "original" || kind === "borrowed";

// "wait": not known yet; "dub": no Portuguese in this file; "leave": it has it.
export function smartDubDecision(stream, probe = getDubProbe(stream), rank = dubRank(stream)) {
  if (!stream) return "wait";
  if (probe === true) return "leave";
  if (probe === false) return "dub";
  return rank <= 2 ? "leave" : "dub";
}

// The file's real tracks, whatever its name or the probe say. -1: none.
function portugueseTrack(screen) {
  const tracks = (screen.getAudioEntries?.() || []).map((entry) => ({
    language: entry.track?.language || entry.languageText || "",
    title: entry.label || ""
  }));
  return tracks.length > 0 ? pickTorboxAudioIndex(tracks, ["pt"]) : -1;
}

export function startSmartDub(screen) {
  // Also on iPhone: there the delay comes from the server (B205).
  if (!isSmartPlayOn() || !prefersPortugueseAudio()) return;
  if (screen.smartDubToken === screen.playerMountToken) return;
  const token = (screen.smartDubToken = screen.playerMountToken);
  // The intent left by an earlier title does not count, only a new one.
  const intentBefore = screen.audioIntent;
  const series = screen.params?.season != null;
  let dubSeen = false;
  const stop = () => {
    // A dub that is loading or was on, even for a moment, belongs to the person:
    // the button is a toggle, and turning it off is an answer.
    dubSeen ||= Boolean(screen.dubAudio || screen.dubAudioLoading);
    return (
      dubSeen ||
      screen.playerMountToken !== token ||
      Router.getCurrent() !== "player" ||
      (screen.audioIntent !== intentBefore && keepsOtherSound(screen.audioIntent?.kind)) ||
      (series && keepsOtherSound(loadSeriesChoice(screen.params?.itemId)?.audio))
    );
  };
  let probes = 0;
  const cover =
    smartDubDecision(screen.getCurrentStreamCandidate?.()) === "leave" || stop()
      ? null
      : startDubCover(screen, {
          isHere: () => screen.playerMountToken === token && Router.getCurrent() === "player"
        });
  const run = async () => {
    for (let tries = 0; tries < TRIES; tries += 1) {
      // A voice already loaded does not wait for the first pause (B207).
      const pause = tries === 0 && hasPreparedDub() ? SLICE_MS : STEP_MS;
      for (let waited = 0; waited < pause; waited += SLICE_MS) {
        await new Promise((resolve) => setTimeout(resolve, SLICE_MS));
        if (stop()) return;
      }
      const stream = screen.getCurrentStreamCandidate?.();
      const key = stream ? dubProbeKey(stream) : "";
      if (key && getDubProbe(stream) === null && probes < MAX_PROBES && !failedProbes.has(key)) {
        probes += 1;
        // Marked before asking: only an answer takes it off the list.
        failedProbes.add(key);
        const result = await DirectDebridResolver.probePreferredAudio(stream, {
          season: screen.params?.season ?? null,
          episode: screen.params?.episode ?? null
        }).catch(() => null);
        if (result && result.status !== "failed") failedProbes.delete(key);
        if (stop()) return;
        // The person changed the source while TorBox answered.
        if (screen.getCurrentStreamCandidate?.() !== stream) continue;
      }
      const decision = smartDubDecision(stream);
      if (decision === "leave") return;
      const video = PlayerController.video;
      if (decision !== "dub") continue;
      // Paused or still buffering: wait without spending a try.
      if (video?.paused || !(video?.readyState >= 3 && video?.currentTime > 0)) {
        tries -= 1;
        continue;
      }
      const portuguese = portugueseTrack(screen);
      if (portuguese >= 0) {
        // It is in the file but another track opened: just select it (B205).
        if (!screen.getAudioEntries()[portuguese]?.selected)
          screen.applyAudioTrack?.(portuguese, { rememberSelection: true });
        return;
      }
      const target = autoDubTargetFor(screen, [stream]);
      if (!target) continue;
      await startAutoDub(screen, target);
      return;
    }
  };
  void run().finally(() => cover?.settle());
}
