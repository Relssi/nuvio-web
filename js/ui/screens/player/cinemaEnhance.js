// B318: a film recorded in a cinema (CAM, TS, telesync) is treated by itself, like
// the automatic dub: the picture framed on the cinema's screen (the server finds
// it) and a little more contrast and color. A switch in the gear, on until the
// person turns it off. B319: the sound treated by the server (the voice brought
// forward, the highs and lows back) has its own switch, off until the person
// turns it on. Both choices are kept in this browser.
import { isLiteMode } from "../../../core/diagnostics/liteMode.js";
import { qualityFromText } from "../../../core/debrid/debridStreamPresentationHelpers-01-resolution-labels.js";
import { PlayerController } from "../../../core/player/playerController.js";
import { requestCinemaScreen, wakeRemuxServer } from "./remuxDubClient.js";
import { startCinemaSound, stopDubAudio } from "./playerDubAudio.js";
import { isAutoDubOn } from "./autoDubSwitch.js";

const KEY = "nuvioCinemaFixOff";
const SOUND_KEY = "nuvioCinemaSoundOn";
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

export function isCinemaSoundOn() {
  try {
    return globalThis.localStorage?.getItem(SOUND_KEY) === "1";
  } catch (_) {
    return false;
  }
}

export function setCinemaSoundOn(on) {
  try {
    if (on) globalThis.localStorage?.setItem(SOUND_KEY, "1");
    else globalThis.localStorage?.removeItem(SOUND_KEY);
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

function soundWanted() {
  // The automatic dub brings its own voice: the treated sound would fight it.
  return isCinemaSoundOn() && !isAutoDubOn();
}

// Called when the film plays: does nothing unless it is a cinema recording.
export async function startCinemaFix(screen) {
  const stream = screen?.getCurrentStreamCandidate?.();
  const recording = isCinemaRecording(stream);
  if (!recording || !isCinemaFixOn()) clearCinemaPicture(screen);
  if (!recording) return "skip";
  const video = pictureOf(screen);
  if (!video || screen.cinemaFix?.url === screen.activePlaybackUrl) return "skip";
  const picture = isCinemaFixOn();
  const sound = soundWanted();
  if (!picture && !sound) return "skip";
  const run = { url: screen.activePlaybackUrl };
  screen.cinemaFix = run;
  if (picture) {
    video.dataset.cinemaFix = "1";
    video.style.filter = isLiteMode() ? "" : CINEMA_PICTURE_FILTER;
  }
  screen.showAspectToast?.(
    `Gravação de cinema: melhorando ${picture && sound ? "imagem e som" : picture ? "a imagem" : "o som"}`,
    3000
  );
  wakeRemuxServer();
  const [box] = await Promise.all([
    picture ? requestCinemaScreen(screen.activePlaybackUrl, video.duration || 0) : null,
    sound ? startCinemaSound(screen, video).catch(() => "failed") : "skip"
  ]);
  if (screen.cinemaFix !== run || !isCinemaFixOn()) return "cancelled";
  const transform = screenTransform(box);
  if (transform) {
    video.dataset.cinemaTransform = transform;
    video.style.transformOrigin = "50% 50%";
    video.style.transform = transform;
  }
  return "done";
}

function stopCinemaSound(screen) {
  if (screen?.alignedDub?.cinema) stopDubAudio(screen);
}

export function toggleCinemaFix(screen) {
  const on = !isCinemaFixOn();
  setCinemaFixOn(on);
  if (on) {
    if (screen) screen.cinemaFix = null;
    void startCinemaFix(screen);
  } else clearCinemaPicture(screen);
  screen?.renderSourcesPanel?.();
  return on;
}

export function toggleCinemaSound(screen) {
  const on = !isCinemaSoundOn();
  setCinemaSoundOn(on);
  if (on && soundWanted()) {
    const video = pictureOf(screen);
    wakeRemuxServer();
    screen?.showAspectToast?.("Gravação de cinema: melhorando o som", 3000);
    void startCinemaSound(screen, video).catch(() => "failed");
  } else if (!on) stopCinemaSound(screen);
  screen?.renderSourcesPanel?.();
  return on;
}

function switchMarkup(attribute, label, on, note) {
  return (
    `<div class="player-auto-dub-row">` +
    `<button type="button" class="player-auto-dub-switch${on ? " is-on" : ""}" ${attribute} role="switch" aria-checked="${on}" data-native-click>` +
    `<span>${label}</span>` +
    `<i class="auto-dub-pill" aria-hidden="true"><em>${on ? "ON" : "OFF"}</em><u></u></i>` +
    `<b class="auto-dub-sr">${on ? "Ligada" : "Desligada"}</b></button></div>` +
    `<div class="player-level-state">${note}</div>`
  );
}

export function cinemaSwitchMarkup(screen) {
  if (!isCinemaRecording(screen?.getCurrentStreamCandidate?.())) return "";
  const picture = isCinemaFixOn();
  const sound = isCinemaSoundOn();
  return (
    switchMarkup(
      "data-cinema-fix-switch",
      "Melhorar imagem da gravação",
      picture,
      picture ? "Enquadra a tela do cinema e deixa a imagem mais viva." : "A imagem fica como veio."
    ) +
    switchMarkup(
      "data-cinema-sound-switch",
      "Melhorar som da gravação",
      sound,
      sound
        ? isAutoDubOn()
          ? "Fica parado enquanto a dublagem automática estiver ligada."
          : "Voz mais presente e clara, graves e agudos de volta, som mais aberto."
        : "O som fica como veio. Ligue para deixar a voz mais clara."
    )
  );
}
