// "Dublagem automática" is a switch in the gear, off until the person turns it
// on (B214). Off: no voice is borrowed or synchronized by itself and every
// sound track of the file is the person's to choose. The choice is kept in this
// browser.
const ALWAYS_KEY = "nuvioAutoDubAlways";

// Manual by default (B260): the switch only holds for the film being watched.
// The "Sempre" box next to it keeps it on for every movie, in this browser.
let filmOn = false;

export function resetAutoDubForFilm() {
  filmOn = false;
}

export function isAutoDubAlways() {
  try {
    return globalThis.localStorage?.getItem(ALWAYS_KEY) === "1";
  } catch (_) {
    return false;
  }
}

export function setAutoDubAlways(on) {
  try {
    if (on) globalThis.localStorage?.setItem(ALWAYS_KEY, "1");
    else globalThis.localStorage?.removeItem(ALWAYS_KEY);
  } catch (_) {
    // Private mode: the box only lasts until the page closes.
  }
}

export function isAutoDubOn() {
  return filmOn || isAutoDubAlways();
}

// Turning it off also clears "Sempre": off means off.
export function setAutoDubOn(on) {
  filmOn = Boolean(on);
  if (!on) setAutoDubAlways(false);
}

export function autoDubSwitchMarkup(on = isAutoDubOn(), always = isAutoDubAlways()) {
  return (
    `<div class="player-auto-dub-row">` +
    `<button type="button" class="player-auto-dub-switch${on ? " is-on" : ""}" data-auto-dub-switch role="switch" aria-checked="${on}" data-native-click>` +
    `<span>Dublagem automática</span>` +
    `<i class="auto-dub-pill" aria-hidden="true"><em>${on ? "ON" : "OFF"}</em><u></u></i>` +
    `<b class="auto-dub-sr">${on ? "Ligada" : "Desligada"}</b></button>` +
    `<label class="player-auto-dub-always"><input type="checkbox" data-auto-dub-always data-native-click${always ? " checked" : ""}><span>Sempre</span></label>` +
    `</div>` +
    `<div class="player-level-state">${
      on
        ? "O filme ganha a voz em português sozinho. Você ainda pode escolher outra faixa abaixo."
        : "Nada é dublado sozinho. Escolha a faixa de áudio que quiser abaixo."
    }</div>`
  );
}

// Series: the automatic dub is paused there, and the gear says so instead of
// leaving the person to look for a switch that is not there (B217).
export function autoDubSeriesNoteMarkup() {
  return (
    `<div class="player-auto-dub-switch is-off-series" aria-disabled="true">` +
    `<span>Dublagem automática</span><b>só em filmes</b></div>` +
    `<div class="player-level-state">Nas séries ela está pausada por enquanto. Escolha a faixa de áudio que quiser abaixo.</div>`
  );
}
