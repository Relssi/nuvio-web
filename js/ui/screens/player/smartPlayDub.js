// Play automático (B196, em teste): se o que abriu não tem português, liga
// sozinho a dublagem automática que já existe na engrenagem. Não muda o som
// nem a sincronia: só aperta o mesmo botão.
import { PlayerController } from "../../../core/player/playerController.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { getDubProbe } from "../../../core/debrid/torboxDubProbeStore.js";
import { isSmartPlayOn } from "../../../core/streams/smartPlay.js";
import { dubRank, prefersPortugueseAudio } from "../../../core/streams/streamOrdering.js";
import { Router } from "../../navigation/routerState.js";
import { autoDubTargetFor, startAutoDub } from "./playerAutoDub.js";

const STEP_MS = 2000;
const TRIES = 10;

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
  const open = () => screen.playerMountToken === token && Router.getCurrent() === "player";
  void (async () => {
    for (let tries = 0; tries < TRIES; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, STEP_MS));
      if (!open() || screen.dubAudio) return;
      const stream = screen.getCurrentStreamCandidate?.();
      if (stream && getDubProbe(stream) === null) {
        await DirectDebridResolver.probePreferredAudio(stream, {
          season: screen.params?.season ?? null,
          episode: screen.params?.episode ?? null
        }).catch(() => null);
        if (!open() || screen.dubAudio) return;
      }
      const decision = smartDubDecision(stream);
      if (decision === "leave") return;
      if (decision !== "dub" || PlayerController.video?.paused) continue;
      const target = autoDubTargetFor(screen, [stream]);
      if (!target) continue;
      void startAutoDub(screen, target);
      return;
    }
  })();
}
