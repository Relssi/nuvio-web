// B318: a film recorded in a cinema (CAM, TS, telesync) is treated by itself, like
// the automatic dub: the picture framed on the cinema's screen (the server finds
// it), a little more contrast, color and sharpness, and its own sound cleaned by
// the server. A switch in the gear, on until the person turns it off; the choice
// is kept in this browser.
import { qualityFromText } from "../../../core/debrid/debridStreamPresentationHelpers-01-resolution-labels.js";
import { PlayerController } from "../../../core/player/playerController.js";
import { requestCinemaScreen, wakeRemuxServer } from "./remuxDubClient.js";
import { startCinemaSound, stopDubAudio } from "./playerDubAudio.js";
import { isAutoDubOn } from "./autoDubSwitch.js";

const KEY = "nuvioCinemaFixOff";
export const CINEMA_PICTURE_FILTER = "contrast(1.12) saturate(1.15) brightness(1.04)";
const MAX_ZOOM = 1.8;

export function isCinemaFixOn() {
  try {
    return globalThis.localStorage?.getItem(KEY) !== "1";
  } catch (_) {
    return true;
  }
}

export function setCinemaFixOn(on) {
  try {
    if (on) globalThis.localStorage?.removeItem(KEY);
    else globalThis.localStorage?.setItem(KEY, "1");
  } catch (_) {
    // Private mode: the choice lasts until the page closes.
  }
}

export function isCinemaRecording(stream = null) {
  if (!stream) return false;
  const text = [stream.name, stream.title, stream.description, stream.behaviorHints?.filename]
    .filter(Boolean)
    .join(" ")
    .replace(/[._-]+/g, " ");
  if (/\b(hd ?cam|camrip|telesync|hdts|hd ts|tele sync|cam ?rip)\b/i.test(text)) return true;
  const kind = qualityFromText(text);
  return kind === "CAM" || kind === "TS";
}

// How far and where to zoom so the screen fills the picture (contain, never past MAX_ZOOM).
export function screenTransform(box) {
  if (!box?.width || !box?.height || !box.w || !box.h) return "";
  const zoom = Math.min(MAX_ZOOM, box.width / box.w, box.height / box.h);
  if (zoom < 1.04) return "";
  const dx = ((box.width / 2 - (box.x + box.w / 2)) / box.width) * 100;
  const dy = ((box.height / 2 - (box.y + box.h / 2)) / box.height) * 100;
  return `scale(${zoom.toFixed(3)}) translate(${dx.toFixed(2)}%, ${dy.toFixed(2)}%)`;
}

function pictureOf(screen) {
  return PlayerController.video || screen?.videoElement || null;
}

export function clearCinemaPicture(screen) {
  const video = pictureOf(screen);
  if (video?.dataset?.cinemaFix) {
    video.style.filter = "";
    video.style.transform = "";
    video.style.transformOrigin = "";
    delete video.dataset.cinemaFix;
    delete video.dataset.cinemaTransform;
  }
  if (screen) screen.cinemaFix = null;
}

// Called when the film plays: does nothing unless it is a cinema recording and the switch is on.
export async function startCinemaFix(screen) {
  const stream = screen?.getCurrentStreamCandidate?.();
  if (!isCinemaFixOn() || !isCinemaRecording(stream)) {
    // Another source that is not a recording: the picture goes back to normal.
    clearCinemaPicture(screen);
    return "skip";
  }
  const video = pictureOf(screen);
  if (!video || screen.cinemaFix?.url === screen.activePlaybackUrl) return "skip";
  const run = { url: screen.activePlaybackUrl };
  screen.cinemaFix = run;
  video.dataset.cinemaFix = "1";
  video.style.filter = CINEMA_PICTURE_FILTER;
  screen.showAspectToast?.("Gravação de cinema: melhorando imagem e som", 3000);
  wakeRemuxServer();
  const [box] = await Promise.all([
    requestCinemaScreen(screen.activePlaybackUrl, video.duration || 0),
    // The automatic dub brings its own voice: the cleaned sound would fight it.
    isAutoDubOn() ? "skip" : startCinemaSound(screen, video).catch(() => "failed")
  ]);
  if (screen.cinemaFix !== run) return "cancelled";
  const transform = screenTransform(box);
  if (transform) {
    video.dataset.cinemaTransform = transform;
    video.style.transformOrigin = "50% 50%";
    video.style.transform = transform;
  }
  return "done";
}

export function stopCinemaFix(screen) {
  const sound = screen?.alignedDub?.cinema;
  clearCinemaPicture(screen);
  if (sound) stopDubAudio(screen);
}

export function toggleCinemaFix(screen) {
  const on = !isCinemaFixOn();
  setCinemaFixOn(on);
  if (on) void startCinemaFix(screen);
  else stopCinemaFix(screen);
  screen?.renderSourcesPanel?.();
  return on;
}

export function cinemaSwitchMarkup(screen) {
  if (!isCinemaRecording(screen?.getCurrentStreamCandidate?.())) return "";
  const on = isCinemaFixOn();
  return (
    `<div class="player-auto-dub-row">` +
    `<button type="button" class="player-auto-dub-switch${on ? " is-on" : ""}" data-cinema-fix-switch role="switch" aria-checked="${on}" data-native-click>` +
    `<span>Melhorar gravação de cinema</span>` +
    `<i class="auto-dub-pill" aria-hidden="true"><em>${on ? "ON" : "OFF"}</em><u></u></i>` +
    `<b class="auto-dub-sr">${on ? "Ligada" : "Desligada"}</b></button></div>` +
    `<div class="player-level-state">${
      on
        ? "Enquadra a tela do cinema, melhora a imagem e limpa o som da sala."
        : "O filme toca como veio."
    }</div>`
  );
}
