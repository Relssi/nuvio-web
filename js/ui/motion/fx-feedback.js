// Vibracao e som de toque (B163). Cada tipo de acao tem a sua "sensacao":
//   tap     botao comum, aba, item de menu       tique leve
//   select  capa de filme/serie/episodio         tique medio, som de duas notas
//   play    Assistir / Reproduzir                batida forte + varredura subindo
//   back    voltar                               dois toques curtos, som grave
//   toggle  chave liga/desliga                   tique seco
// Android/Chrome: navigator.vibrate com padroes diferentes.
// iPhone/iPad (Safari 17.4+): nao existe vibrate; usa a chave "switch" escondida,
// que faz o iOS dar um tique. Um tique so, entao os padroes viram 1 a 3 tiques.
// Sons: WebAudio, sem arquivos. Desliga na TV, em modo leitor e com a aba escondida.

export const FEEDBACK_KEY = "nuvioFeedback";

export const HAPTIC_PATTERNS = Object.freeze({
  tap: [8],
  select: [14],
  play: [20, 45, 34],
  back: [10, 40, 10],
  toggle: [6]
});

// iOS: quantos tiques e o intervalo entre eles.
export const IOS_TICKS = Object.freeze({
  tap: [0],
  select: [0],
  play: [0, 70, 150],
  back: [0, 90],
  toggle: [0]
});

export const SOUND_NOTES = Object.freeze({
  tap: [{ f: 1900, d: 0.022, g: 0.05 }],
  select: [
    { f: 1500, d: 0.03, g: 0.06 },
    { f: 2100, d: 0.04, g: 0.05, at: 0.035 }
  ],
  play: [
    { f: 520, to: 1040, d: 0.14, g: 0.07, type: "triangle" },
    { f: 1560, d: 0.09, g: 0.05, at: 0.1 }
  ],
  back: [
    { f: 900, d: 0.03, g: 0.05 },
    { f: 620, d: 0.045, g: 0.05, at: 0.04 }
  ],
  toggle: [{ f: 1200, d: 0.025, g: 0.05 }]
});

const SELECTORS = {
  play: [
    ".home-phone-play",
    '[data-hero-action="play"]',
    '[data-action="playDefault"]',
    '[data-action="playFromBeginning"]'
  ],
  back: [
    ".nuvio-web-back-btn",
    '[data-action="navigateBack"]',
    '[data-player-pointer-action="back"]'
  ],
  select: [
    ".home-content-card",
    ".home-poster-card",
    ".library-grid-card",
    ".discover-card",
    ".search-result-card",
    ".detail-morelike-card",
    ".movie-cast-card",
    ".series-episode-card"
  ],
  toggle: ['input[type="checkbox"]', '[role="switch"]', ".settings-toggle"],
  tap: ["button", '[role="button"]', "a[href]", ".focusable", ".home-nav-item", ".profile-card"]
};

// Pure: decides the feel of a tap from the element that was hit.
export function classifyTarget(node) {
  if (!node || typeof node.closest !== "function") return null;
  for (const kind of ["play", "back", "select", "toggle", "tap"]) {
    if (node.closest(SELECTORS[kind].join(","))) return kind;
  }
  return null;
}

export function readSettings(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage?.getItem(FEEDBACK_KEY) || "null");
    return { haptics: saved?.haptics !== false, sound: saved?.sound !== false };
  } catch (_) {
    return { haptics: true, sound: true };
  }
}

export function writeSettings(next, storage = globalThis.localStorage) {
  try {
    storage?.setItem(FEEDBACK_KEY, JSON.stringify({ ...readSettings(storage), ...next }));
  } catch (_) {
    /* modo privado: vale so ate fechar */
  }
}

export function feedbackAllowed(root = globalThis.document?.documentElement) {
  const cl = root?.classList;
  return Boolean(root) && !cl?.contains("tizen-tv") && !cl?.contains("webos-tv");
}

export function installFeedback() {
  const doc = globalThis.document;
  const root = doc?.documentElement;
  if (!root || !feedbackAllowed(root)) return () => {};
  if (root.classList.contains("nv-feedback")) return () => {};
  root.classList.add("nv-feedback");

  let audio = null;
  let lastAt = 0;
  let iosLabel = null;

  const getAudio = () => {
    if (audio) return audio;
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audio = new Ctx();
    } catch (_) {
      audio = null;
    }
    return audio;
  };

  const playSound = (kind) => {
    const ctx = getAudio();
    if (!ctx || doc.hidden) return;
    if (ctx.state === "suspended") void ctx.resume?.().catch?.(() => {});
    const start = ctx.currentTime + 0.001;
    for (const note of SOUND_NOTES[kind] || []) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = start + (note.at || 0);
      osc.type = note.type || "sine";
      osc.frequency.setValueAtTime(note.f, t0);
      if (note.to) osc.frequency.exponentialRampToValueAtTime(note.to, t0 + note.d);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(note.g, t0 + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.d);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + note.d + 0.02);
    }
  };

  const iosTick = () => {
    if (!iosLabel) {
      iosLabel = doc.createElement("label");
      iosLabel.setAttribute("aria-hidden", "true");
      iosLabel.style.cssText =
        "position:fixed;left:-100px;top:-100px;width:1px;height:1px;opacity:0;pointer-events:none;";
      const input = doc.createElement("input");
      input.type = "checkbox";
      input.setAttribute("switch", "");
      input.tabIndex = -1;
      iosLabel.appendChild(input);
      doc.body.appendChild(iosLabel);
    }
    iosLabel.click();
  };

  const vibrate = (kind) => {
    if (typeof globalThis.navigator?.vibrate === "function") {
      globalThis.navigator.vibrate(HAPTIC_PATTERNS[kind] || HAPTIC_PATTERNS.tap);
      return;
    }
    if (!doc.body) return;
    for (const delay of IOS_TICKS[kind] || [0]) {
      if (delay === 0) iosTick();
      else setTimeout(iosTick, delay);
    }
  };

  const fire = (kind) => {
    if (!kind) return;
    const now = Date.now();
    if (now - lastAt < 40) return; // um toque so dispara uma vez
    lastAt = now;
    const settings = readSettings();
    if (settings.haptics) {
      try {
        vibrate(kind);
      } catch (_) {
        /* aparelho sem vibracao: segue so com som */
      }
    }
    // Dentro do filme nao toca som por cima do audio do video; a vibracao fica.
    const player = doc.getElementById("player");
    const playerOpen = Boolean(player) && globalThis.getComputedStyle?.(player).display !== "none";
    if (settings.sound && !playerOpen) {
      try {
        playSound(kind);
      } catch (_) {
        /* sem audio: segue sem som */
      }
    }
  };

  const onClick = (event) => {
    if (event.isTrusted === false) return;
    fire(classifyTarget(event.target));
  };
  // O navegador so libera o som depois do primeiro toque.
  const unlock = () => {
    const ctx = getAudio();
    if (ctx?.state === "suspended") void ctx.resume?.().catch?.(() => {});
  };

  doc.addEventListener("click", onClick, { capture: true, passive: true });
  doc.addEventListener("pointerdown", unlock, { capture: true, passive: true, once: true });
  globalThis.__nuvioFeedback = { fire, readSettings, writeSettings };

  return () => {
    doc.removeEventListener("click", onClick, { capture: true });
    root.classList.remove("nv-feedback");
    iosLabel?.remove();
  };
}
