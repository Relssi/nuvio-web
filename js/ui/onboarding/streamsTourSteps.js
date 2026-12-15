// Slides of the "how to pick a source" tutorial (B114), shown once, the first
// time the list of sources opens. Drawings of the real screen, no photos and
// no technical words. Same scene format as onboardingSteps.js.

const row = ({ name, tags = "", cls = "" }) =>
  `<div class="st-row ${cls}"><span class="st-name">${name}</span><span class="st-tags">${tags}</span></div>`;

const tag = (text, kind = "") => `<b class="st-tag ${kind}">${text}</b>`;

const sceneList = () => `
  <div class="sc sc-st sc-st-list">
    <div class="st-title">Fontes</div>
    <div class="st-list">
      ${row({ name: "Filme.2160p.PT-BR", tags: tag("4K", "q") + tag("PT-BR", "br") + tag("⚡ Pronto", "ok"), cls: "r1 pick" })}
      ${row({ name: "Filme.1080p.Dual", tags: tag("1080p", "q") + tag("⚡ Pronto", "ok"), cls: "r2" })}
      ${row({ name: "Filme.720p.WEB", tags: tag("720p", "q"), cls: "r3" })}
      ${row({ name: "Filme.1080p.Legendado", tags: tag("1080p", "q") + tag("Legenda", "sub"), cls: "r4" })}
    </div>
    <div class="touch st-touch"></div>
  </div>`;

const sceneBadges = () => `
  <div class="sc sc-st sc-st-badges">
    <div class="st-legend l1">${tag("4K", "q")}<span>Qualidade da imagem: 4K &gt; 1080p &gt; 720p</span></div>
    <div class="st-legend l2">${tag("PT-BR", "br")}<span>Em português do Brasil</span></div>
    <div class="st-legend l3">${tag("⚡ Pronto", "ok")}<span>Já está guardado: começa na hora</span></div>
    <div class="st-legend l4">${tag("Dolby", "snd")}<span>Som de cinema. Sem som? Escolha outra fonte</span></div>
  </div>`;

const sceneFilter = () => `
  <div class="sc sc-st sc-st-filter">
    <div class="st-chips">
      <i class="chip on">Todas</i><i class="chip c2">Fonte A</i><i class="chip c3">Fonte B</i><i class="chip c4">Fonte C</i>
    </div>
    <div class="st-list">
      ${row({ name: "Filme.1080p.PT-BR", tags: tag("1080p", "q") + tag("PT-BR", "br"), cls: "r1" })}
      ${row({ name: "Filme.1080p.WEB", tags: tag("1080p", "q"), cls: "r2" })}
      ${row({ name: "Filme.720p.BluRay", tags: tag("720p", "q"), cls: "r3" })}
    </div>
    <div class="touch st-touch2"></div>
  </div>`;

const sceneTryAgain = () => `
  <div class="sc sc-st sc-st-retry">
    <div class="st-phone">
      <div class="st-screen">
        <div class="st-warn">Não carregou</div>
        <div class="st-bar"><i></i></div>
      </div>
      <div class="st-ctrls"><span>«</span><span>▶</span><span>»</span><span class="st-pill">Áudio</span><span class="st-pill">Legenda</span></div>
    </div>
    <div class="st-arrow">← Voltar e escolher outra fonte</div>
  </div>`;

export const STREAMS_STEPS = [
  {
    id: "list",
    title: "Estas são as fontes",
    text: "Cada linha é um jeito de assistir o mesmo filme. A de cima costuma ser a melhor. Toque numa para começar.",
    scene: sceneList
  },
  {
    id: "badges",
    title: "Leia as etiquetas",
    text: "4K e 1080p são a qualidade. PT-BR é em português. “Pronto” começa na hora. Se um filme ficar sem som, volte e escolha outra fonte.",
    scene: sceneBadges
  },
  {
    id: "filter",
    title: "Filtre por fonte",
    text: "Os botões no topo mostram só os resultados de um lugar. Toque em “Todas” para ver tudo de novo.",
    scene: sceneFilter
  },
  {
    id: "retry",
    title: "Não abriu? Tente outra",
    text: "Se o filme travar ou não carregar, volte com a seta e escolha outra linha. No player você troca o áudio e a legenda.",
    scene: sceneTryAgain
  }
];
