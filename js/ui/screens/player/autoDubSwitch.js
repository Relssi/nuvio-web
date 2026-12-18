// "Dublagem automática" is a switch in the gear, off until the person turns it
// on (B214). Off: no voice is borrowed or synchronized by itself and every
// sound track of the file is the person's to choose. The choice is kept in this
// browser.
const STORAGE_KEY = "nuvioAutoDubMovies";

export function isAutoDubOn() {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) === "1";
  } catch (_) {
    return false;
  }
}

export function setAutoDubOn(on) {
  try {
    if (on) globalThis.localStorage?.setItem(STORAGE_KEY, "1");
    else globalThis.localStorage?.removeItem(STORAGE_KEY);
  } catch (_) {
    // Private mode: the switch only lasts until the page closes.
  }
}

export function autoDubSwitchMarkup(on = isAutoDubOn()) {
  return (
    `<button type="button" class="player-auto-dub-switch${on ? " is-on" : ""}" data-auto-dub-switch role="switch" aria-checked="${on}" data-native-click>` +
    `<span>Dublagem automática</span><b>${on ? "Ligada" : "Desligada"}</b></button>` +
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
