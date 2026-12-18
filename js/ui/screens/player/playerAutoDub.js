import { AUTO_DUB_ENABLED } from "./autoDubEnabled.js";
// "Dublagem automática" in the gear menu (B69): when the chosen resolution has
// no Portuguese audio, play its original picture and borrow the voice from a
// dubbed source (the same Dub β as the player's button).
import { Environment } from "../../../platform/environment.js";
import { PlayerController } from "../../../core/player/playerController.js";
import { prefersPortugueseAudio } from "../../../core/streams/streamOrdering.js";
import { isDubbedChoice } from "../../../core/streams/playerQualityMenu.js";
import { findDubSource, stopDubAudio, toggleDubAudio } from "./playerDubAudio.js";
import { getDubAudioContext } from "./dubAudioSync.js";

const WAIT_MS = 45000;
const STEP_MS = 500;
// Voices tried one after the other when none of them syncs.
const MAX_SYNC_TRIES = 4;

// Quality filters must never redirect a dub request away from the playing picture.
export function autoDubTarget(choices = [], findSource = () => null, playing = null) {
  const target = playing || choices.find((stream) => !isDubbedChoice(stream)) || choices[0];
  return target && findSource(target) ? target : null;
}

// The chosen resolution has sources, but none with Portuguese audio (B73).
export function lacksPortuguese(choices = [], wantsPortuguese = prefersPortugueseAudio()) {
  return wantsPortuguese && choices.length > 0 && !choices.some(isDubbedChoice);
}

export function autoDubTargetFor(screen, choices) {
  if (!AUTO_DUB_ENABLED || !Environment.isBrowser()) return null;
  return autoDubTarget(
    choices,
    (target) =>
      findDubSource(target, screen?.streamCandidates || [], {
        title: screen?.params?.playerTitle || "",
        rejected: screen?.dubRejected || null
      }),
    screen?.getCurrentStreamCandidate?.()
  );
}

// The button under the languages: on, off or not possible for this title.
export function autoDubButtonMarkup(screen, target, isBrowser = Environment.isBrowser()) {
  if (!AUTO_DUB_ENABLED || !isBrowser) return "";
  const active = Boolean(screen?.dubAudio?.active);
  const possible = active || Boolean(target);
  const label = active
    ? "Desligar dublagem automática"
    : possible
      ? "Dublagem automática (β)"
      : "Dublagem automática: sem fonte dublada";
  return `<button type="button" class="player-auto-dub-btn" data-auto-dub data-native-click${possible ? "" : " disabled"}>${label}</button>`;
}

export async function startAutoDub(screen, target) {
  if (screen.dubAudio?.active) {
    screen.closeSourcesPanel?.();
    stopDubAudio(screen, { notify: true });
    return;
  }
  if (!AUTO_DUB_ENABLED || !target) return;
  // Inside the click, so the browser lets the audio engine start.
  void getDubAudioContext()?.resume?.();
  screen.closeSourcesPanel?.();
  const mount = screen.playerMountToken;
  const choice = screen.audioChoiceToken;
  const source = screen.sourceSwitchToken;
  const stale = () =>
    screen.playerMountToken !== mount ||
    screen.audioChoiceToken !== choice ||
    screen.sourceSwitchToken !== source ||
    Boolean(screen.dubAudio || screen.dubAudioLoading);
  // Wait for the picture to be playing before adding the voice.
  const deadline = Date.now() + WAIT_MS;
  const video = () => PlayerController.video;
  while (Date.now() < deadline && !(video()?.readyState >= 3 && video()?.currentTime > 0)) {
    await new Promise((resolve) => setTimeout(resolve, STEP_MS));
    if (stale()) return;
  }
  if (stale() || !(video()?.readyState >= 3)) return;
  const picture = video();
  let tries = 0;
  const attempt = async () => {
    tries += 1;
    await toggleDubAudio(screen, picture, {
      skipFailed: tries > 1,
      // It never synced: the next dubbed source.
      onGiveUp: () => {
        if (tries < MAX_SYNC_TRIES && !stale()) void attempt();
      }
    });
  };
  await attempt();
}
