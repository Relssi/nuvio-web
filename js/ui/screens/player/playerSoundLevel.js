// The leveling choice in the gear, applied to whatever film is playing.
import { Environment } from "../../../platform/environment.js";
import { PlayerController } from "../../../core/player/playerController.js";
import {
  canAnalyse,
  canUseAudioEngine,
  getDubAudioContext,
  isRouted,
  routeToOutput
} from "./dubAudioSync.js";
import { getSoundLevel, setSoundLevel, SOUND_LEVELS } from "./soundLeveler.js";
import { listenablePicture, waitForPicture } from "./playerAudioMenu.js";

export function soundLevelMarkup(level = getSoundLevel(), available = canUseAudioEngine()) {
  if (!available) return "";
  const buttons = SOUND_LEVELS.map(
    ({ id, label }) =>
      `<button type="button" class="player-level-btn${id === level ? " selected" : ""}" data-sound-level="${id}" data-native-click>${label}</button>`
  ).join("");
  return (
    `<div class="player-audio-section">Volume das cenas · fala alta, explosão baixa</div>` +
    `<div class="player-level-row">${buttons}</div>`
  );
}

// Why the leveling could not be turned on, so it can be reported.
export function refusalMessage(screen) {
  const reasons = {
    not_found: "este arquivo não está no seu TorBox",
    missing_api_key: "o TorBox não está conectado nas configurações do app",
    error: "o TorBox não converteu este arquivo, tente outra qualidade"
  };
  const reason = reasons[screen.convertFailure] || "o navegador não deixa mexer neste som";
  return `Volume não ajustado: ${reason}`;
}

// Also needed with "Normal" once the video element went through the engine:
// a direct file would then be silent, so it is switched to the converted one.
export async function applySoundLevel(screen) {
  if (!Environment.isBrowser() || !canUseAudioEngine()) return;
  if (getSoundLevel() === "off" && !isRouted(PlayerController.video)) return;
  if (screen.soundLevelBusy || screen.dubAudioLoading) return;
  screen.soundLevelBusy = true;
  try {
    let video = await waitForPicture();
    if (!video) return;
    const source = String(video.currentSrc || video.src || "");
    if (!canAnalyse(video)) {
      if (screen.soundLevelRefused === source) return;
      video = await listenablePicture(screen, video);
    }
    if (!canAnalyse(video)) {
      screen.soundLevelRefused = source;
      screen.showAspectToast?.(
        isRouted(video) ? "Sem som neste vídeo? Recarregue a página" : refusalMessage(screen),
        5000
      );
      return;
    }
    if (!(await routeToOutput(video))) {
      screen.showAspectToast?.("Escolha o volume de novo na engrenagem para ligar", 3500);
    }
  } finally {
    screen.soundLevelBusy = false;
  }
}

export async function chooseSoundLevel(screen, level) {
  // Inside the click, so the browser lets the audio engine start.
  void getDubAudioContext()?.resume?.();
  setSoundLevel(level);
  screen.soundLevelRefused = "";
  screen.scheduleSourcesPanelRender?.();
  await applySoundLevel(screen);
}
