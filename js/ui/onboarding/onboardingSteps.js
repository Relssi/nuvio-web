// Texts and animated scenes of the first-visit tutorial (B53).
//
// Everything is written for someone who has never used the site: no
// technical words. The "prints" are drawings of the real screens (in the
// same colors) instead of photos: photos would show one specific movie and go
// out of date the first time a screen changes. Every scene restarts when its
// step is shown; the progress-bar scene is driven by a small script
// (`mount`) because it counts a clock.

const POSTER_HUES = [210, 340, 28, 160, 275, 48, 195, 320, 12, 130];

function posters(count, { start = 0, chips = [] } = {}) {
  let html = "";
  for (let i = 0; i < count; i += 1) {
    const hue = POSTER_HUES[(start + i) % POSTER_HUES.length];
    const chip = chips.includes(i) ? `<b class="tp-chip">${88 + ((i * 3) % 11)}%</b>` : "";
    html += `<i class="tp" style="--h:${hue}">${chip}</i>`;
  }
  return html;
}

const ICON_SEARCH =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15.5 15.5L21 21" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';

const sceneWelcome = () => `
  <div class="sc sc-welcome">
    <div class="bg-row r1"><div class="strip">${posters(10)}${posters(10)}</div></div>
    <div class="bg-row r2"><div class="strip rev">${posters(10, { start: 4 })}${posters(10, { start: 4 })}</div></div>
    <div class="bg-row r3"><div class="strip">${posters(10, { start: 7 })}${posters(10, { start: 7 })}</div></div>
    <div class="veil"></div>
    <div class="wordmark">Nuvio</div>
    <div class="tagline">Filmes e séries com os amigos</div>
  </div>`;

const sceneProfiles = () => `
  <div class="sc sc-profiles">
    <div class="sc-title">Quem está assistindo?</div>
    <div class="avatars">
      <div class="av a1"><span style="--h:210">V</span><em>Você</em></div>
      <div class="av"><span style="--h:340">A</span><em>Ana</em></div>
      <div class="av"><span style="--h:28">L</span><em>Lucas</em></div>
    </div>
    <div class="touch tp-profile"></div>
  </div>`;

const sceneFind = () => `
  <div class="sc sc-find">
    <div class="bar">
      <span class="logo">Nuvio</span>
      <span class="search">${ICON_SEARCH}<span class="typing">Interestelar</span><i class="caret"></i></span>
    </div>
    <div class="hero"><div class="hero-t"></div><div class="hero-s"></div></div>
    <div class="label">Em alta</div>
    <div class="carousel c1"><div class="strip">${posters(8, { chips: [1, 4, 6] })}${posters(8, { chips: [1, 4, 6] })}</div></div>
    <div class="label l2">Séries</div>
    <div class="carousel c2"><div class="strip rev">${posters(8, { start: 5, chips: [0, 3, 5] })}${posters(8, { start: 5, chips: [0, 3, 5] })}</div></div>
    <div class="callout rt"><b class="tp-chip">92%</b> nota do Rotten Tomatoes</div>
  </div>`;

const scenePlay = () => `
  <div class="sc sc-play">
    <div class="detail">
      <i class="tp big" style="--h:210"></i>
      <div class="info">
        <div class="line w60"></div>
        <div class="line w40 thin"></div>
        <div class="line w90 thin"></div>
        <div class="line w80 thin"></div>
        <div class="play-btn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>Play</div>
      </div>
    </div>
    <div class="sources">
      <div class="src-head">Escolha a versão</div>
      <div class="src best"><b class="pill br">PT-BR</b><span>Dublado</span><em>1080p</em></div>
      <div class="src"><b class="pill">EN</b><span>Original</span><em>2160p</em></div>
      <div class="src"><b class="pill">EN</b><span>Original</span><em>720p</em></div>
    </div>
    <div class="touch tp-play"></div>
    <div class="callout dub"><b class="pill br">PT-BR</b> versões dubladas ficam no topo</div>
  </div>`;

const scenePlayer = () => `
  <div class="sc sc-player">
    <div class="video"></div>
    <div class="back">←</div>
    <div class="skip"><span>Pular abertura</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14l8-7zM15 5v14h2.5V5z" fill="currentColor"/></svg></div>
    <div class="ctrl">
      <div class="bubble"><span data-time>0:00</span></div>
      <div class="track"><i class="fill"></i><i class="thumb"></i></div>
      <div class="row"><span class="b"></span><span class="b"></span><span class="b"></span><em data-clock>0:00 / 1:52:40</em></div>
    </div>
    <div class="touch tp-drag"></div>
  </div>`;

const sceneAudio = () => `
  <div class="sc sc-audio">
    <div class="video dim"></div>
    <div class="panel">
      <div class="p-title">Áudio</div>
      <div class="opt o1"><span class="radio"><i></i></span>Inglês</div>
      <div class="opt o2"><span class="radio"><i></i></span>Português (Brasil)</div>
      <div class="p-title t2">Dublagem</div>
      <div class="dub-row">
        <span class="beta">Dub β</span>
        <span class="step minus">−0,5s</span>
        <span class="step plus">+0,5s</span>
      </div>
    </div>
    <div class="touch tp-audio"></div>
  </div>`;

const sceneHelp = () => `
  <div class="sc sc-help">
    <div class="q">?</div>
  </div>`;

const sceneDone = () => `
  <div class="sc sc-done">
    <svg class="check" viewBox="0 0 52 52" aria-hidden="true">
      <circle cx="26" cy="26" r="23" fill="none" stroke="currentColor" stroke-width="3"/>
      <path d="M15 27l8 8 14-17" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
    <i class="spark s1"></i><i class="spark s2"></i><i class="spark s3"></i><i class="spark s4"></i><i class="spark s5"></i><i class="spark s6"></i>
  </div>`;

export const HELP_ITEMS = [
  {
    q: "Nenhuma versão aparece",
    a: "Toque na setinha circular (↻) da lista para procurar de novo. Se continuar vazio, esse título ainda não tem uma versão pronta para assistir: tente outro título ou volte mais tarde."
  },
  {
    q: "Passa a imagem, mas não tem som",
    a: "Alguns navegadores (Chrome e Brave) não tocam certos tipos de som. O Nuvio tenta trocar de versão sozinho. Se não resolver, escolha outra versão na lista ou abra o site no Edge ou no Safari."
  },
  {
    q: "A dublagem está atrasada ou adiantada",
    a: "No menu de áudio, use os botões −0,5s e +0,5s do Dub β até a voz bater com a boca. Ou escolha outra versão dublada na lista."
  },
  {
    q: "O vídeo trava ou fica carregando",
    a: "Escolha uma versão mais leve, como 1080p ou 720p. A versão 2160p (4K) precisa de uma internet muito boa."
  },
  {
    q: "Não aparece o meu “continuar assistindo”",
    a: "Cada pessoa tem o seu perfil. Volte para “Quem está assistindo?” e escolha o seu. O que você assistir fica salvo nele."
  }
];

export const STEPS = [
  {
    id: "welcome",
    title: "Bem-vindo ao Nuvio",
    text: "Aqui você assiste filmes e séries com os amigos. Em menos de 1 minuto eu mostro o básico.",
    scene: sceneWelcome
  },
  {
    id: "profiles",
    title: "Escolha o seu perfil",
    text: "Cada pessoa tem o seu perfil, com o seu “continuar assistindo”. Toque no seu para entrar.",
    scene: sceneProfiles
  },
  {
    id: "find",
    title: "Ache o que assistir",
    text: "Deslize as fileiras para o lado e toque num filme. Para procurar pelo nome, use a lupa. O número vermelho é a nota do Rotten Tomatoes.",
    scene: sceneFind
  },
  {
    id: "play",
    title: "Toque em Play",
    text: "Vai aparecer uma lista de versões. As dubladas em português ficam no topo, com a etiqueta PT-BR. É só tocar na que você quiser.",
    scene: scenePlay
  },
  {
    id: "player",
    title: "Controle o vídeo",
    text: "Toque na tela para mostrar os controles. Arraste a barra de baixo para ir a qualquer ponto do filme. Nas séries, “Pular abertura” e “Próximo episódio” aparecem sozinhos.",
    scene: scenePlayer,
    mount: mountPlayerScene
  },
  {
    id: "audio",
    title: "Áudio, legenda e dublagem",
    text: "No ícone de idiomas você troca o áudio e a legenda. Se o filme só veio em inglês, o Dub β coloca a dublagem de outra versão por cima. Se ficar fora de hora, ajuste com −0,5s e +0,5s.",
    scene: sceneAudio
  },
  {
    id: "help",
    title: "Algo deu errado?",
    text: "Toque no problema para ver como resolver.",
    scene: sceneHelp,
    help: true
  },
  {
    id: "done",
    title: "Tudo pronto!",
    text: "Bom filme! Para ver este tutorial de novo: Ajustes → Sobre → Ver tutorial.",
    scene: sceneDone
  }
];

function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

// The bar scene: a finger grabs the bar, slides it forward, lets go. The same
// number (`--p`, 0..1) drives the fill, the dot, the finger and the time.
export function mountPlayerScene(root) {
  const stage = root.querySelector(".sc-player");
  if (!stage) return () => {};
  const timeNode = stage.querySelector("[data-time]");
  const clockNode = stage.querySelector("[data-clock]");
  const total = 6760; // 1:52:40
  const LOOP = 7000;
  const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  let frame = 0;
  let startedAt = 0;
  const tick = (now) => {
    if (!startedAt) startedAt = now;
    const t = (now - startedAt) % LOOP;
    let p = 0.18;
    let holding = false;
    if (t > 1800 && t < 5200) {
      p = 0.18 + 0.64 * ease((t - 1800) / 3400);
      holding = true;
    } else if (t >= 5200) {
      p = 0.82;
      holding = t < 6000;
    }
    stage.style.setProperty("--p", String(p));
    stage.classList.toggle("is-hold", holding);
    stage.classList.toggle("is-skip", t < 1500);
    if (timeNode) timeNode.textContent = clock(total * p);
    if (clockNode) clockNode.textContent = `${clock(total * p)} / ${clock(total)}`;
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}
