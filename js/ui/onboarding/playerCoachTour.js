// Tutorial do player (B150): um passeio "de videogame" pelos botões de verdade.
//
// - Tela cheia: tudo escurece e só o botão da vez fica aceso, com um anel que
//   pulsa. O foco "viaja" de um botão para o outro e um aviso explica o que o
//   botão faz e como usar.
// - Roda uma vez, na primeira vez que o player abre (e só depois que o vídeo
//   saiu da tela de carregamento). O botão "?" no topo do player mostra de novo.
// - O vídeo fica pausado durante o tutorial e volta sozinho no fim.
// - Celular, tablet e computador. Na TV (controle remoto) não aparece.

export const PLAYER_COACH_KEY = "nuvioPlayerCoachSeen";

const WAIT_STEP_MS = 700;
const WAIT_MAX_MS = 90000;
const KEEP_ALIVE_MS = 500;
const SPOT_PAD = 8;

// Cada parada aponta para um pedaço real do player. Se o pedaço não existe
// neste vídeo (ex.: "Próximo episódio" num filme), a parada é pulada.
export const COACH_STEPS = [
  {
    id: "welcome",
    icon: "🎮",
    title: "Bem-vindo ao player",
    text: "Vou te levar por cada botão, um por um, como num jogo. Em cada parada eu mostro o que ele faz e como usar. É só tocar em Próximo.",
    fullscreenButton: true
  },
  {
    id: "back",
    sel: ['[data-player-pointer-action="back"]'],
    icon: "←",
    title: "Voltar",
    text: "Sai do filme e volta para a lista de versões. O ponto onde você parou fica salvo para continuar depois.",
    tip: "Toque para sair a qualquer hora."
  },
  {
    id: "home",
    sel: ['[data-player-pointer-action="home"]'],
    icon: "⌂",
    title: "Início",
    text: "Vai direto para a tela inicial, onde estão todos os filmes e séries.",
    tip: "Atalho para escolher outra coisa."
  },
  {
    id: "progress",
    sel: ["#playerProgressShell"],
    icon: "⇄",
    title: "Barra do tempo",
    text: "A parte clara é o que você já viu. Para pular no filme, toque em qualquer ponto da barra ou arraste o dedo. Enquanto arrasta, aparece o minuto de destino.",
    tip: "Solte para o filme ir até lá."
  },
  {
    id: "time",
    sel: ["#playerTimeLabel"],
    icon: "⏱",
    title: "Relógio do filme",
    text: "Mostra quanto tempo já passou e quanto o filme tem no total.",
    tip: "Só para você se situar."
  },
  {
    id: "playPause",
    sel: ['[data-action="playPause"]'],
    icon: "⏯",
    title: "Pausar e continuar",
    text: "Um toque pausa o filme. Outro toque continua de onde parou.",
    tip: "É o botão grande do canto."
  },
  {
    id: "next",
    sel: ['[data-action="playNextEpisode"]'],
    icon: "⏭",
    title: "Próximo episódio",
    text: "Nas séries, pula direto para o episódio seguinte. Ele só aparece quando existe um próximo.",
    tip: "Maratona sem voltar para a lista."
  },
  {
    id: "volume",
    sel: [".player-volume-control", '[data-action="muteToggle"]'],
    icon: "🔊",
    title: "Volume",
    text: "Toque no alto-falante para silenciar e tocar de novo para voltar o som. Arraste a barrinha ao lado para aumentar ou baixar.",
    tip: "Sem som? Veja também o idioma do áudio."
  },
  {
    id: "subtitles",
    sel: ['[data-action="subtitleDialog"]'],
    icon: "💬",
    title: "Legendas",
    text: "Escolha a legenda ou desligue. Lá dentro também dá para mudar o tamanho e acertar o tempo se ela estiver fora de hora.",
    tip: "Toque para abrir a lista."
  },
  {
    id: "audio",
    sel: ['[data-action="audioTrack"]'],
    icon: "🌐",
    title: "Idioma do áudio",
    text: "Troque entre inglês, português e outros. Se o filme veio só em inglês, o Dub β coloca uma dublagem por cima. Se ficar fora de hora, ajuste com −0,5s e +0,5s.",
    tip: "Aqui você escolhe o dublado."
  },
  {
    id: "chapters",
    sel: ['[data-action="chapters"]'],
    icon: "📑",
    title: "Capítulos",
    text: "Pule direto para uma parte do filme pelo nome dela.",
    tip: "Só aparece quando o filme tem capítulos."
  },
  {
    id: "source",
    sel: ['[data-action="source"]'],
    icon: "⚙",
    title: "Qualidade e versão",
    text: "Troca a versão que está tocando. Se o vídeo travar, escolha uma mais leve, como 1080p ou 720p. A 2160p (4K) pede internet muito boa.",
    tip: "Travando? Comece por aqui."
  },
  {
    id: "streamList",
    sel: ['[data-action="streamList"]'],
    icon: "☰",
    title: "Escolher fonte",
    text: "Abre a lista completa de fontes para você escolher uma por uma, com idioma e qualidade de cada.",
    tip: "As dubladas ficam no topo."
  },
  {
    id: "episodes",
    sel: ['[data-action="episodes"]'],
    icon: "📺",
    title: "Episódios",
    text: "Veja a temporada inteira e pule para qualquer episódio sem sair do player.",
    tip: "Toque no episódio que quiser."
  },
  {
    id: "party",
    sel: ['[data-action="party"]'],
    icon: "👥",
    title: "Assistir junto",
    text: "Chame amigos para ver o mesmo filme ao mesmo tempo, cada um na sua casa.",
    tip: "Todo mundo pausa e continua junto."
  },
  {
    id: "download",
    sel: ['[data-action="download"]'],
    icon: "⬇",
    title: "Baixar",
    text: "Baixa este arquivo para o aparelho, para ver depois.",
    tip: "Pode demorar em arquivos grandes."
  },
  {
    id: "more",
    sel: ['[data-action="more"]'],
    icon: "⋯",
    title: "Mais opções",
    text: "Abre a velocidade do vídeo, o formato da imagem e as informações técnicas do arquivo. Toque de novo para fechar.",
    tip: "Escondido para não poluir a tela."
  },
  {
    id: "fullscreen",
    sel: ['[data-action="fullscreen"]'],
    icon: "⛶",
    title: "Tela cheia",
    text: "O filme ocupa a tela toda. No celular ele deita sozinho para ficar do tamanho certo. Toque de novo para sair.",
    tip: "Melhor jeito de assistir."
  },
  {
    id: "done",
    icon: "🏆",
    title: "Tutorial completo!",
    text: "Agora você conhece o player. Nas séries, “Pular abertura” e “Próximo episódio” aparecem sozinhos na hora certa. Para rever tudo, toque no ? no canto de cima.",
    done: true
  }
];

let activeCoach = null;

function readSeen(key = PLAYER_COACH_KEY) {
  try {
    return globalThis.localStorage?.getItem(key) === "1";
  } catch (_) {
    return false;
  }
}

function writeSeen(key = PLAYER_COACH_KEY) {
  try {
    globalThis.localStorage?.setItem(key, "1");
  } catch (_) {
    /* modo privado: pode aparecer de novo; nada quebra */
  }
}

function isTvPlatform() {
  const cl = globalThis.document?.documentElement?.classList;
  return Boolean(cl?.contains("tizen-tv") || cl?.contains("webos-tv"));
}

// Pure rules, unit tested.
export function resolveCoachTarget(doc, selectors = []) {
  for (const selector of selectors) {
    let node = null;
    try {
      node = doc.querySelector(selector);
    } catch (_) {
      node = null;
    }
    if (!node || node.closest?.(".hidden")) continue;
    const rect = node.getBoundingClientRect?.();
    if (rect && rect.width > 0 && rect.height > 0) return { node, rect };
  }
  return null;
}

export function placeCoachCard({ rect, card, viewport, gap = 18, margin = 12 }) {
  if (!rect) {
    return {
      left: Math.max(margin, (viewport.width - card.width) / 2),
      top: Math.max(margin, (viewport.height - card.height) / 2),
      side: "center",
      arrowX: 0
    };
  }
  const below = rect.top + rect.height + gap;
  const above = rect.top - gap - card.height;
  let side = "below";
  let top = below;
  if (rect.top + rect.height / 2 > viewport.height / 2 && above >= margin) {
    side = "above";
    top = above;
  } else if (below + card.height > viewport.height - margin) {
    side = above >= margin ? "above" : "below";
    top = above >= margin ? above : Math.max(margin, viewport.height - card.height - margin);
  }
  const centerX = rect.left + rect.width / 2;
  const left = Math.min(
    Math.max(margin, centerX - card.width / 2),
    Math.max(margin, viewport.width - card.width - margin)
  );
  const arrowX = Math.min(Math.max(22, centerX - left), Math.max(22, card.width - 22));
  return { left, top, side, arrowX };
}

export function nextVisibleStep(steps, from, direction, resolve) {
  let i = from + direction;
  while (i >= 0 && i < steps.length) {
    const step = steps[i];
    if (!step.sel || resolve(step)) return i;
    i += direction;
  }
  return -1;
}

export function startPlayerCoach(screen, { force = false } = {}) {
  const doc = globalThis.document;
  if (activeCoach || !doc?.body) return false;
  if (!force && (readSeen() || isTvPlatform())) return false;
  if (!screen?.uiRefs?.controlsOverlay) return false;

  const steps = COACH_STEPS;
  let index = -1;
  let timers = [];
  let pausedByCoach = false;
  let welcomeFullscreenAsked = false;

  const root = doc.createElement("div");
  root.className = "pc-root";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Tutorial do player");
  root.setAttribute("data-native-click", "");
  root.innerHTML = `
    <div class="pc-spot" aria-hidden="true"><i class="pc-ring"></i></div>
    <div class="pc-card" data-side="center">
      <i class="pc-arrow" aria-hidden="true"></i>
      <div class="pc-head">
        <span class="pc-icon" aria-hidden="true"></span>
        <span class="pc-count"></span>
        <button type="button" class="pc-skip">Pular</button>
      </div>
      <h2 class="pc-title"></h2>
      <p class="pc-text"></p>
      <p class="pc-tip"></p>
      <button type="button" class="pc-full" hidden>Abrir em tela cheia</button>
      <div class="pc-foot">
        <div class="pc-dots" aria-hidden="true"></div>
        <div class="pc-nav">
          <button type="button" class="pc-back">Voltar</button>
          <button type="button" class="pc-next">Próximo</button>
        </div>
      </div>
    </div>`;

  const spot = root.querySelector(".pc-spot");
  const card = root.querySelector(".pc-card");
  const arrow = root.querySelector(".pc-arrow");
  const iconNode = root.querySelector(".pc-icon");
  const countNode = root.querySelector(".pc-count");
  const titleNode = root.querySelector(".pc-title");
  const textNode = root.querySelector(".pc-text");
  const tipNode = root.querySelector(".pc-tip");
  const fullBtn = root.querySelector(".pc-full");
  const dots = root.querySelector(".pc-dots");
  const skipBtn = root.querySelector(".pc-skip");
  const backBtn = root.querySelector(".pc-back");
  const nextBtn = root.querySelector(".pc-next");

  const resolve = (step) => resolveCoachTarget(doc, step.sel);

  const revealControls = () => {
    try {
      screen.clearControlsAutoHide?.();
      if (!screen.controlsVisible) screen.setControlsVisible?.(true, { focus: false });
    } catch (_) {
      /* o tutorial segue mesmo se o player recusar */
    }
  };

  const place = () => {
    const step = steps[index];
    if (!step) return;
    const target = step.sel ? resolve(step) : null;
    const viewport = { width: globalThis.innerWidth || 0, height: globalThis.innerHeight || 0 };
    if (target) {
      const r = target.rect;
      spot.style.left = `${r.left - SPOT_PAD}px`;
      spot.style.top = `${r.top - SPOT_PAD}px`;
      spot.style.width = `${r.width + SPOT_PAD * 2}px`;
      spot.style.height = `${r.height + SPOT_PAD * 2}px`;
      spot.classList.remove("is-none");
    } else {
      spot.style.left = `${viewport.width / 2}px`;
      spot.style.top = `${viewport.height / 2}px`;
      spot.style.width = "0px";
      spot.style.height = "0px";
      spot.classList.add("is-none");
    }
    const spotRect = target
      ? {
          left: target.rect.left - SPOT_PAD,
          top: target.rect.top - SPOT_PAD,
          width: target.rect.width + SPOT_PAD * 2,
          height: target.rect.height + SPOT_PAD * 2
        }
      : null;
    const pos = placeCoachCard({
      rect: spotRect,
      card: { width: card.offsetWidth, height: card.offsetHeight },
      viewport
    });
    card.style.left = `${pos.left}px`;
    card.style.top = `${pos.top}px`;
    card.dataset.side = pos.side;
    arrow.style.left = `${pos.arrowX}px`;
  };

  const show = (next) => {
    index = next;
    const step = steps[index];
    revealControls();
    const total = steps.filter((s) => !s.sel || resolve(s)).length;
    const position = steps.slice(0, index + 1).filter((s) => !s.sel || resolve(s)).length;
    iconNode.textContent = step.icon || "";
    countNode.textContent = step.done ? "Completo" : `Dica ${position} de ${total}`;
    titleNode.textContent = step.title;
    textNode.textContent = step.text;
    tipNode.textContent = step.tip ? `Dica: ${step.tip}` : "";
    tipNode.hidden = !step.tip;
    fullBtn.hidden = !(step.fullscreenButton && !welcomeFullscreenAsked);
    dots.innerHTML = Array.from(
      { length: total },
      (_, i) => `<i class="${i < position ? "on" : ""}"></i>`
    ).join("");
    const hasPrev = nextVisibleStep(steps, index, -1, resolve) >= 0;
    backBtn.hidden = !hasPrev;
    skipBtn.hidden = Boolean(step.done);
    nextBtn.textContent = step.done ? "Começar a assistir" : "Próximo";
    root.dataset.step = step.id;
    card.classList.remove("is-pop");
    // reinicia a animação de entrada do aviso
    void card.offsetWidth;
    card.classList.add("is-pop");
    place();
    // o player ainda pode estar animando os controles: acerta de novo
    timers.push(setTimeout(place, 260));
  };

  const go = (direction) => {
    const target = nextVisibleStep(steps, index, direction, resolve);
    if (target < 0) {
      if (direction > 0) close(true);
      return;
    }
    show(target);
  };

  function close(finished = true) {
    if (activeCoach?.close !== close) return;
    writeSeen();
    timers.forEach((t) => clearTimeout(t));
    timers = [];
    globalThis.clearInterval?.(keepAlive);
    globalThis.removeEventListener?.("resize", place);
    globalThis.removeEventListener?.("keydown", onKey, true);
    doc.removeEventListener?.("fullscreenchange", onResize);
    root.classList.add("is-leaving");
    setTimeout(() => root.remove(), 260);
    activeCoach = null;
    if (pausedByCoach) {
      try {
        if (screen.paused) screen.togglePause?.();
      } catch (_) {
        /* o filme continua pausado; o usuário toca em play */
      }
    }
    if (finished) {
      try {
        screen.setControlsVisible?.(true, { focus: false });
      } catch (_) {
        /* ok */
      }
    }
  }

  function onResize() {
    timers.push(setTimeout(place, 120));
    place();
  }

  function onKey(event) {
    if (!root.isConnected) return;
    if (event.key === "Tab") return;
    event.stopImmediatePropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      close(false);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      go(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(-1);
    }
  }

  nextBtn.addEventListener("click", () => go(1));
  backBtn.addEventListener("click", () => go(-1));
  skipBtn.addEventListener("click", () => close(false));
  fullBtn.addEventListener("click", async () => {
    welcomeFullscreenAsked = true;
    fullBtn.hidden = true;
    try {
      const { toggleBrowserFullscreen, isBrowserFullscreen } =
        await import("../screens/player/browserFullscreen.js");
      if (!isBrowserFullscreen())
        await toggleBrowserFullscreen(globalThis.document?.querySelector("video") || null);
    } catch (_) {
      /* o navegador pode recusar; o tutorial continua */
    }
    onResize();
  });

  globalThis.addEventListener("keydown", onKey, true);
  globalThis.addEventListener("resize", place);
  doc.addEventListener("fullscreenchange", onResize);

  // O vídeo pausa (e os controles ficam na tela) até o fim do tutorial.
  try {
    if (!screen.paused) {
      screen.togglePause?.();
      pausedByCoach = Boolean(screen.paused);
    }
  } catch (_) {
    pausedByCoach = false;
  }
  const keepAlive = setInterval(revealControls, KEEP_ALIVE_MS);

  doc.body.appendChild(root);
  activeCoach = { close };
  revealControls();
  show(0);
  requestAnimationFrame(() => {
    root.classList.add("is-in");
    place();
    nextBtn.focus({ preventScroll: true });
  });
  return true;
}

// Primeira vez: espera o vídeo sair da tela de carregamento e então começa.
export function maybeStartPlayerCoach(screen) {
  if (readSeen() || isTvPlatform() || activeCoach) return false;
  const startedAt = Date.now();
  const tick = () => {
    if (readSeen() || activeCoach) return;
    if (!screen?.playerRouteActive || Date.now() - startedAt > WAIT_MAX_MS) return;
    const ready =
      !screen.loadingVisible &&
      !screen.isDialogOpen?.() &&
      !screen.isStartupErrorVisible?.() &&
      Boolean(screen.uiRefs?.controlsOverlay) &&
      Boolean(resolveCoachTarget(globalThis.document, ['[data-action="playPause"]']));
    if (ready && startPlayerCoach(screen)) return;
    setTimeout(tick, WAIT_STEP_MS);
  };
  setTimeout(tick, WAIT_STEP_MS);
  return true;
}
