// Play automático (B196, em teste): se o que abriu não tem português, liga
// sozinho a dublagem automática que já existe na engrenagem. Não muda o som
// nem a sincronia: só aperta o mesmo botão.
import { PlayerController } from "../../../core/player/playerController.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { getDubProbe } from "../../../core/debrid/torboxDubProbeStore.js";
import { isSmartPlayOn } from "../../../core/streams/smartPlay.js";
import { dubProbeKey } from "../../../core/debrid/torboxDubProbeStore.js";
import { loadSeriesChoice } from "../../../core/streams/seriesPreference.js";
import { dubRank, prefersPortugueseAudio } from "../../../core/streams/streamOrdering.js";
import { Router } from "../../navigation/routerState.js";
import { autoDubTargetFor, startAutoDub } from "./playerAutoDub.js";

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

export function startSmartDub(screen) {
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
  void (async () => {
    for (let tries = 0; tries < TRIES; tries += 1) {
      for (let waited = 0; waited < STEP_MS; waited += SLICE_MS) {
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
      }
      const decision = smartDubDecision(stream);
      if (decision === "leave") return;
      const video = PlayerController.video;
      if (decision !== "dub" || video?.paused) continue;
      // Without a picture startAutoDub would wait, and could then toggle off a
      // dub the person started in the meantime.
      if (!(video?.readyState >= 3 && video?.currentTime > 0)) continue;
      const target = autoDubTargetFor(screen, [stream]);
      if (!target) continue;
      void startAutoDub(screen, target);
      return;
    }
  })();
}
