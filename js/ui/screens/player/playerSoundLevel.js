// The leveling choice in the gear, applied to whatever film is playing.
import { isTvBrowser } from "../../../core/diagnostics/liteMode.js";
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

// The sound of this film is coming converted by the server, leveled (B383).
function serverLevelOn(screen) {
  return Boolean(screen?.serverLevelSync && screen.dubAudio === screen.serverLevelSync);
}

// What really happened with this film, not just what was picked.
export function soundLevelState(screen, level = getSoundLevel(), video = PlayerController.video) {
  if (level === "off") return "";
  if ((isRouted(video) && canAnalyse(video)) || serverLevelOn(screen))
    return "✓ Ligado neste vídeo";
  if (screen?.soundLevelBusy) return "Ligando…";
  const source = String(video?.currentSrc || video?.src || "");
  if (screen?.soundLevelRefused && screen.soundLevelRefused === source) {
    return refusalMessage(screen);
  }
  // B376: nothing is running, so never say "Ligando" here.
  return "Desligado neste vídeo. Escolha o nível de novo para tentar.";
}

// Small print under a refusal: enough for a screenshot to tell the cause.
export function soundLevelDetail(screen, video = PlayerController.video) {
  const url = String(video?.currentSrc || "");
  let host = url.startsWith("blob:") ? "blob" : "";
  try {
    host ||= new URL(url).host;
  } catch (_) {
    host = "sem vídeo";
  }
  const agent = String(globalThis.navigator?.userAgent || "");
  const browser = globalThis.navigator?.brave
    ? "Brave"
    : /Edg\//.test(agent)
      ? "Edge"
      : /Firefox/.test(agent)
        ? "Firefox"
        : /Chrome/.test(agent)
          ? "Chrome"
          : "outro";
  const phone = /Android|Mobile/.test(agent) ? " celular" : "";
  return [
    PlayerController.playbackEngine || "?",
    host,
    screen?.convertFailure || (screen?.convertFailure === "" ? "convertido" : "sem tentativa"),
    browser + phone
  ].join(" · ");
}

export function soundLevelMarkup(screen, level = getSoundLevel(), available = canUseAudioEngine()) {
  if (!available) return "";
  const buttons = SOUND_LEVELS.map(
    ({ id, label }) =>
      `<button type="button" class="player-level-btn${id === level ? " selected" : ""}" data-sound-level="${id}" data-native-click>${label}</button>`
  ).join("");
  return (
    `<div class="player-audio-section">Volume das cenas · fala alta, explosão baixa</div>` +
    `<div class="player-level-row">${buttons}</div>` +
    (level === "off"
      ? ""
      : `<div class="player-level-state">${soundLevelState(screen, level)}${
          screen?.soundLevelRefused ? `<br><small>detalhe: ${soundLevelDetail(screen)}</small>` : ""
        }</div>`)
  );
}

// Why the leveling could not be turned on, so it can be reported.
export function refusalMessage(screen) {
  const reasons = {
    not_found: "este arquivo não está no seu TorBox",
    no_torrent:
      "esta fonte não diz qual é o torrent, escolha uma fonte de torrent ou do seu TorBox",
    not_cached: "o TorBox não tem este arquivo pronto, escolha outra fonte",
    missing_api_key: "o TorBox não está conectado nas configurações do app",
    error: "o TorBox não converteu este arquivo, tente outra qualidade",
    server: "o servidor não conseguiu ler esta fonte, escolha outra",
    tv: "nesta TV só dá com fonte do TorBox; ou ligue o volume automático da própria TV"
  };
  const reason = reasons[screen.convertFailure] || "o navegador não deixa mexer neste som";
  return `Volume não ajustado: ${reason}`;
}

// Said once per film and level, not after every pause or jump.
function confirmLevel(screen) {
  const level = getSoundLevel();
  const said = `${screen.playerMountToken}:${level}`;
  if (level === "off" || screen.soundLevelSaid === said) return;
  screen.soundLevelSaid = said;
  const label = SOUND_LEVELS.find((entry) => entry.id === level)?.label;
  screen.showAspectToast?.(`Volume "${label}" ligado ✓`, 3000);
}

// Also needed with "Normal" once the video element went through the engine:
// a direct file would then be silent, so it is switched to the converted one.
export async function applySoundLevel(screen, { allowReload = false } = {}) {
  if (!Environment.isBrowser() || !canUseAudioEngine()) return;
  if (getSoundLevel() === "off" && !isRouted(PlayerController.video)) return;
  if (screen.soundLevelBusy || screen.dubAudioLoading) return;
  if (serverLevelOn(screen)) return;
  screen.soundLevelBusy = true;
  try {
    let video = await waitForPicture();
    if (!video) return;
    const source = String(video.currentSrc || video.src || "");
    if (!canAnalyse(video)) {
      if (!allowReload) return;
      if (screen.soundLevelRefused === source) return;
      // Only after a click on a level: then a file missing from TorBox is added.
      screen.showAspectToast?.("Preparando o volume…", 4000);
      video = await listenablePicture(screen, video, { addIfMissing: true });
    }
    if (!canAnalyse(video)) {
      // TorBox could not: the site's server converts only the sound (B383).
      if (allowReload) {
        const { levelThroughServer } = await import("./playerServerLevel.js");
        if (await levelThroughServer(screen)) {
          screen.soundLevelRefused = "";
          confirmLevel(screen);
          return;
        }
        screen.convertFailure = isTvBrowser() ? "tv" : "server";
      }
      screen.soundLevelRefused = source;
      if (allowReload) {
        screen.showAspectToast?.(
          isRouted(video) ? "Sem som neste vídeo? Recarregue a página" : refusalMessage(screen),
          5000
        );
      }
      return;
    }
    const ctx = getDubAudioContext();
    if (!isRouted(video) && ctx && ctx.state !== "running") {
      return;
    }
    if (!(await routeToOutput(video))) {
      if (allowReload) {
        screen.showAspectToast?.("Escolha o volume de novo na engrenagem para ligar", 3500);
      }
      return;
    }
    screen.soundLevelRefused = "";
    confirmLevel(screen);
  } finally {
    screen.soundLevelBusy = false;
    screen.scheduleSourcesPanelRender?.();
  }
}

export async function chooseSoundLevel(screen, level) {
  // Inside the click, so the browser lets the audio engine start.
  void getDubAudioContext()?.resume?.();
  setSoundLevel(level);
  screen.soundLevelRefused = "";
  screen.soundLevelSaid = "";
  screen.scheduleSourcesPanelRender?.();
  await applySoundLevel(screen, { allowReload: true });
}
