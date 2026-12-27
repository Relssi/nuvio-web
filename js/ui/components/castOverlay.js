import { isTvBrowser } from "../../core/diagnostics/liteMode.js";
import {
  CastManager,
  getCastDeviceName,
  isPhoneBrowser,
  setCastDeviceName
} from "../../core/cast/castManager.js";
import { TmdbService } from "../../core/tmdb/tmdbService.js";
import { TmdbMetadataService } from "../../core/tmdb/tmdbMetadataService.js";
import { TmdbSettingsStore } from "../../data/local/tmdbSettingsStore.js";
import { hideBrokenStreams } from "../../core/streams/brokenStreamStore.js";
import { DebridStreamPresentation } from "../../core/debrid/directDebridStreamPresentation.js";
import {
  availableResolutions,
  chosenResolution,
  languageLabel,
  resolutionId,
  resolutionLabel
} from "../../core/streams/playerQualityMenu.js";
import { getStreamDescriptionLines } from "../screens/stream/streamScreenHelpers-02-flatten-streams.js";
import {
  SORTS,
  activeCount,
  applyFilters,
  filterGroups
} from "../screens/player/playerStreamFilters.js";
import {
  getStreamSizeBytes,
  orderStreamsByAddonOrder,
  preferDubbedStreams,
  sortStreamsBySizeAscending
} from "../../core/streams/streamOrdering.js";

function esc(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(r).padStart(2, "0")}`;
}

const svg = (body, size = 22) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const solid = (body, size = 22) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor" aria-hidden="true">${body}</svg>`;
// The mirror sheet (B379).
const SHEET_ICON = {
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>', 18),
  screen: svg('<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8"/>', 22),
  refresh: svg('<path d="M20 12a8 8 0 1 1-2.4-5.7M20 3v5h-5"/>', 16),
  film: svg(
    '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M10.5 9.5l4 2.5-4 2.5z"/>',
    16
  ),
  cast: svg(
    '<path d="M3 8V6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-6M3 12a7 7 0 0 1 7 7M3 15.5A3.5 3.5 0 0 1 6.500 19M3 19h.01"/>',
    18
  )
};

const ICON = {
  pencil: svg('<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>', 18),
  power: svg('<path d="M12 3v9M6.3 6.8a8 8 0 1 0 11.4 0"/>'),
  dub: svg('<path d="M4 4.5h16v12h-9L6 20.5v-4H4zM8.5 9.5v2M12 7.5v6M15.5 9.5v2"/>'),
  convert: svg(
    '<path d="M3 9.5h3.5L11 5.5v13l-4.5-4H3zM14.5 9.5a4 4 0 0 1 6.5-.7M21 5.5v3.5h-3.5M21 14.5a4 4 0 0 1-6.5.7M14.5 18.5V15H18"/>'
  ),
  fullscreen: svg('<path d="M4 9V5h4M15 5h4v4M19 15v4h-4M9 19H5v-4"/>', 20),
  tv: svg('<rect x="2" y="5" width="20" height="13" rx="2"/><path d="M8 21h8"/>', 18),
  play: (n = 30) =>
    solid(
      '<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/>',
      n
    ),
  pause: (n = 30) =>
    solid(
      '<rect x="6" y="5" width="4.2" height="14" rx="1.2"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2"/>',
      n
    ),
  back15: svg(
    '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><text x="12" y="15.5" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor" stroke="none">15</text>',
    30
  ),
  fwd15: svg(
    '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/><text x="12" y="15.5" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor" stroke="none">15</text>',
    30
  ),
  back15s: svg('<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>', 20),
  subs: svg(
    '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 11h4M13 11h4M7 15h2M11 15h6"/>',
    20
  ),
  speed: svg('<path d="M12 14l4-5"/><path d="M4 18a9 9 0 1 1 16 0"/>', 20),
  skipBack: svg('<path d="M19 4L9 12l10 8z"/><path d="M5 5v14"/>', 20),
  skip: svg('<path d="M5 4l10 8-10 8z"/><path d="M19 5v14"/>', 20),
  fwd15s: svg('<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>', 20),
  vol: svg(
    '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
    20
  ),
  mute: svg('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6M21 9l-5 6"/>', 20),
  swap: svg('<path d="M7 7h12l-3-3"/><path d="M17 17H5l3 3"/>', 18),
  stop: solid('<rect x="6" y="6" width="12" height="12" rx="2"/>', 16),
  down: svg('<path d="m6 9 6 6 6-6"/>', 16),
  up: svg('<path d="m6 15 6-6 6 6"/>', 16),
  left: svg('<path d="m15 6-6 6 6 6"/>', 16),
  reload: svg('<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>', 18),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>', 18),
  list: svg('<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>', 18),
  level: svg(
    '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    20
  ),
  episodes: svg('<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M6 4h12"/>', 20),
  chapters: svg('<path d="M6 4h12v16l-6-4-6 4z"/>', 20),
  image: svg(
    '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 12V9h3M17 12v3h-3"/>',
    20
  ),
  sync: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', 20)
};

const CAST_ICON_SVG = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6"/><path d="M2 12a9 9 0 0 1 8 8"/><path d="M2 16a5 5 0 0 1 4 4"/><line x1="2" y1="20" x2="2.01" y2="20"/></svg>`;

let mounted = false;
let btnEl = null;
let modalEl = null;
let barEl = null;
let devicePollTimer = null;
let tvPeerSeen = false;
let remoteMin = false;
const MINIMIZED_KEY = "nuvioRemoteMinimized";
function readMinimized() {
  try {
    return globalThis.localStorage?.getItem(MINIMIZED_KEY) || "";
  } catch {
    return "";
  }
}
function saveMinimized(key) {
  try {
    globalThis.localStorage?.setItem(MINIMIZED_KEY, key || "");
  } catch {}
}
let remoteDragging = false;
let heldSeek = null;
let heldVol = null;
// The TV's next states still tell the old place: keep the chosen one meanwhile.
function held(hold, real, near) {
  if (!hold || Date.now() > hold.until || Math.abs(real - hold.value) <= near) return null;
  return hold;
}
let lastNowKey = "";

function ensureElements() {
  if (!btnEl) {
    btnEl = document.createElement("button");
    btnEl.id = "nv-cast-btn";
    btnEl.type = "button";
    btnEl.setAttribute("data-native-click", "");
    btnEl.title = "Espelhar na TV ou Laptop";
    btnEl.setAttribute("aria-label", "Espelhar na TV ou Laptop");
    btnEl.innerHTML = CAST_ICON_SVG;
    document.body.appendChild(btnEl);
  }
  if (!modalEl) {
    modalEl = document.createElement("div");
    modalEl.id = "nv-cast-modal";
    modalEl.setAttribute("data-native-click", "");
    modalEl.setAttribute("role", "dialog");
    modalEl.setAttribute("aria-modal", "true");
    modalEl.setAttribute("aria-label", "Espelhar na TV ou Laptop");
    modalEl.hidden = true;
    modalEl.innerHTML = `<div class="nv-cast-panel"><div class="nv-cast-grip" aria-hidden="true"></div><div class="nv-cast-head"><h3>Espelhar na TV / Laptop</h3><button type="button" id="nv-cast-close" aria-label="Fechar">${SHEET_ICON.close}</button></div><div id="nv-cast-body"></div></div>`;
    document.body.appendChild(modalEl);
  }
  if (!barEl) {
    barEl = document.createElement("div");
    barEl.id = "nv-cast-bar";
    barEl.hidden = true;
    document.body.appendChild(barEl);
  }
}

function renderButton(st) {
  if (!btnEl) return;
  btnEl.classList.toggle("is-ctrl", st.mode === "ctrl");
  btnEl.classList.toggle("is-tv", st.mode === "tv");
  // Icon only: the state lives in the colour and in the tooltip.
  const label =
    st.mode === "ctrl"
      ? `Espelhando em ${st.peerName || `TV ${st.code}`}`
      : st.mode === "tv"
        ? `Modo TV ativo · código ${st.code}`
        : "Espelhar na TV ou Laptop";
  btnEl.title = label;
  btnEl.setAttribute("aria-label", label);
}

function renderModal(st) {
  if (!modalEl || modalEl.hidden) return;
  const body = modalEl.querySelector("#nv-cast-body");
  if (!body) return;
  // B388: a list drawn again while the sheet is still arriving keeps the pace.
  body.style.setProperty("--nv-since", `${Date.now() - sheetOpenedAt}ms`);
  const active = modalEl.contains(document.activeElement) ? document.activeElement : null;
  const focusedId = active?.id || "";
  const draftName = body.querySelector("#nv-cast-devname")?.value;
  const draftCode = body.querySelector("#nv-cast-codein")?.value;
  const restoreFocus = () => {
    const name = body.querySelector("#nv-cast-devname");
    const code = body.querySelector("#nv-cast-codein");
    if (name && draftName != null) name.value = draftName;
    if (code && draftCode != null) code.value = draftCode;
    paintCodeBoxes(code);
    const previous = focusedId && document.getElementById(focusedId);
    if (previous && !previous.disabled) previous.focus();
    else if (focusedId && st.mode === "tv") body.querySelector("#nv-tv-min")?.focus();
  };

  // B382: a TV only shows its code; it never offers to control another device.
  const onTv = isTvBrowser();
  const title = modalEl.querySelector(".nv-cast-head h3");
  if (title) title.textContent = onTv ? "Código desta TV" : "Espelhar na TV / Laptop";
  if (onTv && st.mode !== "tv") {
    body.innerHTML = `<div class="nv-cast-tvbox">
      <div class="nv-cast-hint">${st.error ? esc(st.error) : "Gerando o código…"}</div>
      <button type="button" class="nv-cast-wide" id="nv-cast-tvon">Tentar de novo</button>
    </div>`;
    restoreFocus();
    return;
  }

  if (st.mode === "tv") {
    const link = `${location.origin}${location.pathname}?cast=${encodeURIComponent(st.code)}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=170x170&data=${encodeURIComponent(link)}`;
    body.innerHTML = `
      <div class="nv-cast-sec">
        <div class="nv-cast-tvbox">
          <div class="nv-cast-hint">No celular, abra o site, toque em <b>Espelhar</b> e digite este código (ou escaneie o QR):</div>
          <div class="nv-cast-code">${esc(st.code)}</div>
          <img class="nv-cast-qr" src="${qrUrl}" alt="QR Code" onerror="this.style.display='none'">
          <div class="nv-cast-hint">Aparelho: <b>${esc(getCastDeviceName())}</b> · ${
            st.peerName ? `Conectado a <b>${esc(st.peerName)}</b>` : "Aguardando celular…"
          }</div>
          <button type="button" class="nv-cast-link-btn" id="nv-cast-selfname">Renomear este aparelho</button>
          <div class="nv-cast-row">
            <button type="button" class="nv-cast-btn-sec" id="nv-tv-copy">Copiar link</button>
            <button type="button" class="nv-cast-btn-pri" id="nv-tv-min">Minimizar</button>
          </div>
          ${onTv ? "" : '<button type="button" class="nv-cast-link-btn" id="nv-tv-off">Desativar Modo TV</button>'}
        </div>
      </div>`;
    restoreFocus();
    return;
  }

  const devHtml = deviceList(st);

  body.innerHTML = `
    ${
      st.mode === "ctrl"
        ? `<div class="nv-cast-block">
            <div class="nv-cast-label"><h4>Conectado agora</h4></div>
            <div class="nv-cast-card is-current">
              <div class="nv-cast-who">
                <span class="nv-cast-tile">${SHEET_ICON.screen}</span>
                <div class="nv-cast-info">
                  <b>${esc(st.peerName || "TV")}</b>
                  <span class="nv-cast-net is-near"><i></i>Conectado<em> · ${esc(st.code)}</em></span>
                </div>
                <button type="button" class="nv-cast-rename" data-code="${esc(st.code)}" data-name="${esc(st.peerName || "TV")}" aria-label="Renomear" title="Renomear">${ICON.pencil}</button>
              </div>
              <button type="button" class="nv-cast-wide" id="nv-cast-disc">Desconectar</button>
            </div>
          </div>`
        : ""
    }
    <div class="nv-cast-block">
      <div class="nv-cast-label">
        <h4>Aparelhos disponíveis</h4>
        <button type="button" id="nv-cast-refresh">${SHEET_ICON.refresh}<span>Atualizar</span></button>
      </div>
      ${devHtml}
    </div>
    <div class="nv-cast-block">
      <div class="nv-cast-label"><h4>Conectar por código</h4></div>
      <div class="nv-cast-coderow">
        <label class="nv-cast-boxes">
          <span>A</span><span>4</span><span>K</span><span>9</span>
          <input id="nv-cast-codein" type="text" maxlength="4" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="characters" aria-label="Código da TV">
        </label>
        <button type="button" class="nv-cast-red" id="nv-cast-connect">Conectar</button>
      </div>
      ${st.error ? `<div class="nv-cast-err" role="alert">${esc(st.error)}</div>` : ""}
    </div>
    ${
      // B393: a phone only controls.
      isPhoneBrowser()
        ? st.authRequired
          ? '<a class="nv-cast-red nv-cast-login" href="/__login">Entrar no site</a>'
          : ""
        : `<div class="nv-cast-card nv-cast-astv">
      <b>Usar este aparelho como TV ou Laptop</b>
      <span>Ative para receber filmes escolhidos no celular.</span>
      <button type="button" class="nv-cast-wide" id="nv-cast-tvon"${st.tvStarting ? " disabled" : ""}>${SHEET_ICON.screen}<span>${st.tvStarting ? "Ativando…" : "Ativar Modo TV"}</span></button>
      ${st.authRequired ? '<a class="nv-cast-red nv-cast-login" href="/__login">Entrar no site</a>' : ""}
    </div>`
    }
    <div class="nv-cast-foot">Este aparelho: <b>${esc(getCastDeviceName())}</b> · <button type="button" id="nv-cast-selfname">Renomear</button></div>`;
  restoreFocus();
}

// B388: only the TV used last time stays open; the others wait behind a button.
let showOthers = false;

function deviceList(st) {
  const others = st.mode === "ctrl" ? st.devices.filter((d) => d.code !== st.code) : st.devices;
  if (!others.length)
    return st.mode === "ctrl"
      ? `<div class="nv-cast-card nv-cast-empty">Nenhum outro aparelho agora.</div>`
      : `<div class="nv-cast-card nv-cast-empty">Nenhuma TV ou Laptop com o Modo TV ativo agora.</div>`;
  const last = CastManager.lastTv?.();
  const isLast = (d) =>
    Boolean(last) && ((last.deviceId && d.deviceId === last.deviceId) || d.code === last.code);
  const known = st.mode === "ctrl" ? [] : others.filter(isLast);
  // Never used one yet: there is nothing to prefer, so all of them show.
  if (st.mode !== "ctrl" && !known.length) return others.map(deviceCard).join("");
  const rest = others.filter((d) => !known.includes(d));
  if (!rest.length) return known.map(deviceCard).join("");
  return `${known.map(deviceCard).join("")}
    <button type="button" class="nv-cast-more" id="nv-cast-more" aria-expanded="${showOthers}">${
      showOthers ? "Ocultar outros aparelhos" : `Outros aparelhos (${rest.length})`
    }</button>
    ${showOthers ? `<div class="nv-cast-others">${rest.map(deviceCard).join("")}</div>` : ""}`;
}

function deviceCard(d) {
  return `<div class="nv-cast-card">
    <div class="nv-cast-who">
      <span class="nv-cast-tile">${SHEET_ICON.screen}</span>
      <div class="nv-cast-info">
        <b>${esc(d.name)}</b>
        <span class="nv-cast-net${d.sameLan ? " is-near" : ""}"><i></i>${d.sameLan ? "Mesma rede Wi-Fi" : "Outra rede"}<em> · ${esc(d.code)}</em></span>
        ${d.title ? `<span class="nv-cast-film">${SHEET_ICON.film}<span>${esc(d.title)}</span></span>` : ""}
      </div>
      <button type="button" class="nv-cast-rename" data-code="${esc(d.code)}" data-name="${esc(d.name)}" aria-label="Renomear" title="Renomear">${ICON.pencil}</button>
    </div>
    <button type="button" class="nv-cast-red nv-cast-dev" data-tvcode="${esc(d.code)}" data-tvname="${esc(d.name)}">${SHEET_ICON.cast}<span>Conectar</span></button>
  </div>`;
}

// The code is typed into one invisible field; the four boxes show it.
function paintCodeBoxes(input) {
  if (!input) return;
  const typed = String(input.value || "").toUpperCase();
  const boxes = input.parentElement.querySelectorAll("span");
  for (let i = 0; i < boxes.length; i += 1) {
    // The example shows only while nothing was typed, never mixed with the code.
    boxes[i].textContent = typed ? typed[i] || "" : "A4K9"[i];
  }
}

// The remote is built once and then only patched in place, so a tap is never
// lost to a re-render and open/close can animate smoothly.
let barRefs = null;
let lastBg = "";

function buildBar() {
  barEl.innerHTML = `
    <div class="nv-rm-panel" aria-hidden="true">
      <div class="nv-rm-bg"></div>
      <div class="nv-rm">
        <div class="nv-rm-top">
          <button type="button" class="nv-rm-chip is-icon" id="nv-rm-min" aria-label="Minimizar" title="Minimizar">${ICON.down}</button>
          <div class="nv-rm-device">${ICON.tv}<span data-r="device"></span></div>
          <button type="button" class="nv-rm-chip is-icon" id="nv-cb-disc" aria-label="Desconectar da TV" title="Desconectar">${ICON.power}</button>
        </div>
        <div class="nv-rm-info">
          <h2 data-r="title"></h2>
          <p data-r="episode"></p>
        </div>
        <div class="nv-rm-seekwrap">
          <output class="nv-rm-bubble" data-r="bubble" hidden></output>
          <input type="range" id="nv-rm-seek" min="0" max="1" step="1" value="0" disabled aria-label="Progresso">
          <div class="nv-rm-times"><span data-r="cur">0:00</span><span data-r="dur">--:--</span></div>
        </div>
        <div class="nv-rm-skips" id="nv-rm-skips" hidden>
          <button type="button" class="nv-rm-skip" id="nv-cb-skip">${ICON.skip}<span data-r="skip"></span></button>
          <button type="button" class="nv-rm-skip is-next" id="nv-cb-next">${ICON.skip}<span>Próximo episódio</span></button>
        </div>
        <div class="nv-rm-main">
          <button type="button" class="nv-rm-round" id="nv-cb-back" aria-label="Voltar 15 segundos">${ICON.back15}</button>
          <button type="button" class="nv-rm-play" id="nv-cb-play" aria-label="Play ou pausa">
            <span class="ico-play">${ICON.play(34)}</span><span class="ico-pause">${ICON.pause(34)}</span>
          </button>
          <button type="button" class="nv-rm-round" id="nv-cb-fwd" aria-label="Avançar 15 segundos">${ICON.fwd15}</button>
        </div>
        <div class="nv-rm-eps" id="nv-rm-eps" hidden>
          <button type="button" class="nv-rm-ep" id="nv-cb-prevep">${ICON.skipBack}<span>Ep. anterior</span></button>
          <button type="button" class="nv-rm-ep" id="nv-cb-nextep"><span>Próximo ep.</span>${ICON.skip}</button>
        </div>
        <div class="nv-rm-vol">
          <button type="button" class="nv-rm-round sm" id="nv-cb-mute" aria-label="Mudo">
            <span class="ico-vol">${ICON.vol}</span><span class="ico-mute">${ICON.mute}</span>
          </button>
          <input type="range" id="nv-rm-vol" min="0" max="100" step="2" value="100" aria-label="Volume">
          <span class="nv-rm-volpct" data-r="volpct">100%</span>
        </div>
        <div class="nv-rm-tools">
          <button type="button" class="nv-rm-ep" data-opt="audio">${ICON.vol}<span>Áudio</span></button>
          <button type="button" class="nv-rm-ep" data-opt="subs">${ICON.subs}<span>Legendas</span></button>
          <button type="button" class="nv-rm-ep" data-opt="image">${ICON.image}<span>Formato</span></button>
          <button type="button" class="nv-rm-ep" data-opt="level">${ICON.level}<span>Nivelar</span></button>
          <button type="button" class="nv-rm-ep" data-opt="speed">${ICON.speed}<span data-r="speedLabel">Velocidade</span></button>
          <button type="button" class="nv-rm-ep" data-opt="episodes" hidden>${ICON.episodes}<span>Episódios</span></button>
          <button type="button" class="nv-rm-ep" data-opt="chapters" hidden>${ICON.chapters}<span>Capítulos</span></button>
          <button type="button" class="nv-rm-ep" id="nv-cb-fullscreen" aria-label="Tela cheia na TV">${ICON.fullscreen}<span>Tela cheia</span></button>
          <button type="button" class="nv-rm-ep nv-rm-toggle" data-extra="dub" role="switch" aria-checked="false">${ICON.dub}<span>Dublar</span></button>
          <button type="button" class="nv-rm-ep nv-rm-toggle" data-extra="convert" role="switch" aria-checked="false">${ICON.convert}<span>Converter</span></button>
          <button type="button" class="nv-rm-ep" id="nv-cb-pick">${ICON.swap}<span>Trocar fonte</span></button>
        </div>
        <div class="nv-rm-dub" id="nv-rm-dub" hidden>
          <button type="button" class="nv-rm-switch is-sub" data-extra="dubAlways" role="switch" aria-checked="false">
            <span>Dublar sempre, em todos os filmes</span><i aria-hidden="true"></i>
          </button>
          <small class="nv-rm-note" data-r="dubNote"></small>
          <small class="nv-rm-note" data-r="convertNote"></small>
        </div>
        <div class="nv-rm-fullscreen-status" data-r="fullscreenStatus" role="status"></div>
        <div class="nv-rm-note" data-r="levelNote" role="status"></div>
      </div>
    </div>
    <div class="nv-au" id="nv-au" hidden>
      <div class="nv-au-card" role="dialog" aria-label="Faixa de áudio">
        <div class="nv-au-top"><h3 id="nv-au-title">Faixa de áudio</h3><button type="button" class="nv-rm-chip" id="nv-au-close">Fechar</button></div>
        <div class="nv-au-list" id="nv-au-list"></div>
      </div>
    </div>
    <button type="button" class="nv-rm-tab" id="nv-cb-tab" aria-label="Abrir controle remoto">
      ${ICON.tv}<span data-r="tab"></span>${ICON.up}
    </button>`;
  const q = (sel) => barEl.querySelector(sel);
  barRefs = {
    panel: q(".nv-rm-panel"),
    bg: q(".nv-rm-bg"),
    tab: q("#nv-cb-tab"),
    au: q("#nv-au"),
    auList: q("#nv-au-list"),
    auTitle: q("#nv-au-title"),
    speedLabel: q('[data-r="speedLabel"]'),
    levelNote: q('[data-r="levelNote"]'),
    litKeys: [
      ["subs", q('[data-opt="subs"]')],
      ["image", q('[data-opt="image"]')],
      ["level", q('[data-opt="level"]')],
      ["speed", q('[data-opt="speed"]')],
      ["fullscreen", q("#nv-cb-fullscreen")]
    ],
    fullscreenStatus: q('[data-r="fullscreenStatus"]'),
    skips: q("#nv-rm-skips"),
    dub: q("#nv-rm-dub"),
    dubNote: q('[data-r="dubNote"]'),
    dubSwitch: q('[data-extra="dub"]'),
    dubAlways: q('[data-extra="dubAlways"]'),
    convert: q('[data-extra="convert"]'),
    convertNote: q('[data-r="convertNote"]'),
    episodesBtn: q('[data-opt="episodes"]'),
    chaptersBtn: q('[data-opt="chapters"]'),
    eps: q("#nv-rm-eps"),
    prevEp: q("#nv-cb-prevep"),
    nextEp: q("#nv-cb-nextep"),
    skipBtn: q("#nv-cb-skip"),
    nextBtn: q("#nv-cb-next"),
    skipText: q('[data-r="skip"]'),
    seek: q("#nv-rm-seek"),
    bubble: q('[data-r="bubble"]'),
    volpct: q('[data-r="volpct"]'),
    vol: q("#nv-rm-vol"),
    text: {
      device: q('[data-r="device"]'),
      title: q('[data-r="title"]'),
      episode: q('[data-r="episode"]'),
      cur: q('[data-r="cur"]'),
      dur: q('[data-r="dur"]'),
      tab: q('[data-r="tab"]')
    }
  };
}

function setText(node, value) {
  if (node && node.textContent !== value) node.textContent = value;
}

function setRange(input, value, max, enabled) {
  input.max = String(max);
  input.value = String(value);
  input.disabled = !enabled;
  input.style.setProperty(
    "--pct",
    `${max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0}%`
  );
}

// Titles in Portuguese (TMDB), looked up once per title/episode and shown in the remote.
const ptTitles = new Map();

function ptTitleFor(now) {
  if (!now?.itemId) return null;
  const key = `${now.itemId}|${now.season ?? ""}|${now.episode ?? ""}`;
  const hit = ptTitles.get(key);
  if (hit !== undefined) return hit;
  ptTitles.set(key, null);
  void (async () => {
    try {
      const settings = TmdbSettingsStore.get();
      if (!settings.enabled) return;
      const type = now.itemType || "movie";
      const tmdbId =
        now.tmdbId ||
        (await TmdbService.ensureTmdbId(now.itemId, type, { fallbackImdbId: now.imdbId }));
      if (!tmdbId) return;
      const info = await TmdbMetadataService.fetchEnrichment({
        tmdbId,
        contentType: type,
        language: settings.language
      });
      let episodeTitle = "";
      if (now.season != null && now.episode != null) {
        const map = await TmdbMetadataService.fetchEpisodeEnrichment({
          tmdbId,
          seasonNumbers: [Number(now.season)],
          language: settings.language
        });
        episodeTitle = map?.get?.(`${Number(now.season)}:${Number(now.episode)}`)?.title || "";
      }
      ptTitles.set(key, { title: info?.localizedTitle || "", episodeTitle });
      if (barEl && !barEl.hidden) renderBar(CastManager.getState());
      if (sheetEl && !sheetEl.hidden && sheetCtx) {
        sheetSig = "";
        renderSheet();
      }
    } catch {}
  })();
  return null;
}

let optKind = "";
let optSig = "";

const OPT_TITLES = {
  audio: "Faixa de áudio",
  level: "Nivelar o volume",
  subs: "Legendas",
  speed: "Velocidade",
  image: "Formato da tela",
  episodes: "Episódios",
  chapters: "Capítulos"
};
const OPT_EMPTY = {
  audio: "Este vídeo só tem uma faixa de áudio.",
  level: "Esta tela não consegue nivelar o som (o navegador dela não deixa).",
  subs: "Nenhuma legenda disponível ainda.",
  image: "Este vídeo não tem ajuste de formato.",
  episodes: "Nenhum outro episódio encontrado.",
  chapters: "Este vídeo não tem capítulos."
};

function optionRows(pb) {
  if (optKind === "audio") return pb?.audio;
  if (optKind === "level") return pb?.levels;
  if (optKind === "subs") return pb?.subs;
  if (["image", "episodes", "chapters"].includes(optKind)) return pb?.[optKind];
  if (optKind === "speed") {
    const cur = Number(pb?.speed || 1);
    return (pb?.speeds || []).map((value) => ({
      id: String(value),
      title: `${value}x`,
      detail: "",
      section: "",
      selected: Number(value) === cur
    }));
  }
  return null;
}

function renderOptionList(pb) {
  if (!optKind || !barRefs) return;
  const rows = optionRows(pb);
  // B356: the subtitle's own adjustments sit on top of the subtitle list.
  const tune = optKind === "subs" ? pb?.tune || [] : [];
  const sig = `${optKind}|${rows ? JSON.stringify([...tune, ...rows].map((r) => [r.id, r.selected, r.value])) : "-"}`;
  if (sig === optSig) return;
  const first = optSig === "" || optSig.endsWith("|-");
  optSig = sig;
  const list = barRefs.auList;
  const keep = list.scrollTop;
  list.innerHTML = tune.map(stepperMarkup).join("");
  list.innerHTML += !rows
    ? `<div class="nv-sp-empty"><div class="nv-cs-spin" aria-hidden="true"></div><p>Carregando…</p></div>`
    : rows.length
      ? rows
          .map(
            (row, index) =>
              `${row.section && row.section !== rows[index - 1]?.section ? `<div class="nv-au-sec">${esc(row.section)}</div>` : ""}
        <button type="button" class="nv-sp-row${row.selected ? " is-on" : ""}" data-opt-id="${esc(row.id)}">
          <span class="nv-sp-line"><span class="nv-sp-head">${esc(row.title)}</span>${row.selected ? "<i>Ativo</i>" : ""}</span>
          ${row.detail ? `<span class="nv-sp-desc">${esc(row.detail)}</span>` : ""}
        </button>`
          )
          .join("")
      : `<div class="nv-sp-empty"><p>${esc(OPT_EMPTY[optKind] || "Nada por aqui.")}</p></div>`;
  list.scrollTop = keep;
  // A long season opens on the episode that is playing, not on the first one.
  if (first && rows?.length) list.querySelector(".is-on")?.scrollIntoView({ block: "center" });
}

function stepperMarkup(row) {
  const step = (dir, text, label) =>
    `<button type="button" class="nv-au-step" data-step="${esc(row.id)}:${dir}" aria-label="${label}">${text}</button>`;
  return `<div class="nv-au-tune">
    <div class="nv-au-tune-head"><span>${esc(row.title)}</span><b>${esc(row.value)}</b></div>
    <div class="nv-au-tune-steps">${step(-1, "&minus;", "Diminuir")}${row.reset ? step(0, "Zerar", "Zerar") : ""}${step(1, "+", "Aumentar")}</div>
    ${row.detail ? `<small>${esc(row.detail)}</small>` : ""}
  </div>`;
}

// The TV sends the subtitle list with any request; "tune" adds the adjustments.
const optionsAsk = () => (optKind === "subs" ? "tune" : optKind);

// The TV answers a second after "options"; if nothing came back, ask again
// instead of spinning forever, and say so after a while.
let optTimer = 0;
function watchOptionsLoad() {
  clearInterval(optTimer);
  let waited = 0;
  optTimer = setInterval(() => {
    if (!optKind || barRefs?.au.hidden) {
      clearInterval(optTimer);
      return;
    }
    waited += 1;
    if (optionRows(CastManager.getState().playback)) {
      // Keep the TV sending the list while the sheet stays open (it stops after a minute).
      if (waited % 10 === 0) void CastManager.sendCommand("options", optionsAsk());
      return;
    }
    void CastManager.sendCommand("options", optionsAsk());
    if (waited >= 4 && barRefs.auList.querySelector(".nv-cs-spin")) {
      optSig = "stalled";
      barRefs.auList.innerHTML = `<div class="nv-sp-empty"><p>A TV não respondeu. Confira se o vídeo está tocando e recarregue o site na TV.</p><button type="button" class="nv-rm-chip" data-opt-retry>Tentar de novo</button></div>`;
    }
  }, 2000);
}

function openOptions(kind) {
  optKind = kind;
  optSig = "";
  watchOptionsLoad();
  barRefs.auTitle.textContent = OPT_TITLES[kind] || "";
  barRefs.au.hidden = false;
  void CastManager.sendCommand("options", optionsAsk());
  renderOptionList(CastManager.getState().playback);
}

// B385: every key answers the finger with a short movement. A class does it:
// iPhone Safari does not apply :active to these buttons by itself.
function bounce(button) {
  button.classList.remove("nv-tap");
  void button.offsetWidth;
  button.classList.add("nv-tap");
  setTimeout(() => button.classList.remove("nv-tap"), 450);
}

globalThis.document?.addEventListener?.(
  "click",
  (event) => {
    const button = event.target?.closest?.("#nv-cast-bar .nv-rm button");
    if (button) bounce(button);
  },
  true
);

function renderBar(st) {
  if (!barEl) return;
  if (st.mode !== "ctrl") {
    barEl.hidden = true;
    barRefs?.panel.classList.remove("is-open");
    lastNowKey = "";
    return;
  }
  if (!barRefs) buildBar();
  const now = st.now;
  const nowKey = now
    ? `${now.itemId || ""}|${now.videoId || ""}|${now.season ?? ""}|${now.episode ?? ""}`
    : "";
  // A new film opens the remote by itself; minimizing leaves only the small tab.
  if (nowKey !== lastNowKey) {
    // Minimized stays minimized, even after the phone reloads the page (B373).
    remoteMin = readMinimized() === nowKey;
    lastNowKey = nowKey;
    heldSeek = null;
  }
  const open = Boolean(now) && !remoteMin;
  barEl.hidden = false;
  const { panel, tab, seek, vol, text } = barRefs;
  if (panel.classList.contains("is-open") !== open) {
    // The remote grows out of (and shrinks back into) the tab, like a drop of liquid.
    const navItem = document.querySelector(".nv-nav-cast");
    const r = (navItem || tab).getBoundingClientRect();
    panel.style.setProperty("--ox", `${Math.round(r.left + r.width / 2)}px`);
    panel.style.setProperty("--oy", `${Math.round(r.top + r.height / 2)}px`);
  }
  panel.classList.toggle("is-open", open);
  panel.setAttribute("aria-hidden", open ? "false" : "true");
  if ("inert" in panel) panel.inert = !open;
  tab.classList.toggle("is-hidden", open);

  const pt = ptTitleFor(now);
  const title = pt?.title || now?.playerTitle || "";
  const epName = pt?.episodeTitle || now?.playerEpisodeTitle || "";
  const ep = [now?.episodeLabel, epName].filter(Boolean).join(" · ");
  setText(text.device, st.peerName || "TV");
  setText(text.title, title);
  setText(text.episode, [ep, st.playback?.resolution].filter(Boolean).join(" · "));
  setText(
    text.tab,
    now ? `${title}${ep ? ` · ${ep}` : ""}` : `Conectado em ${st.peerName || "TV"}`
  );
  tab.classList.toggle("is-playing", Boolean(now));

  const bg = now?.playerBackdropUrl || "";
  if (bg !== lastBg) {
    lastBg = bg;
    barRefs.bg.style.backgroundImage = bg ? `url("${bg.replace(/"/g, "%22")}")` : "";
    barRefs.bg.classList.toggle("has-img", Boolean(bg));
  }

  const fullscreenMessages = {
    requesting: "Solicitando tela cheia na TV…",
    send_failed: "Não foi possível enviar o comando para a TV.",
    timeout: "A TV não respondeu. Confira a conexão e tente novamente.",
    confirm: "Na TV, pressione OK para confirmar a tela cheia.",
    active: "Tela cheia ativada na TV.",
    unavailable: "Este navegador da TV não permitiu a tela cheia."
  };
  setText(barRefs.fullscreenStatus, fullscreenMessages[st.fullscreenStatus] || "");
  const pb = st.playback;
  const cur = pb?.currentTime || 0;
  const dur = pb?.duration || 0;
  panel.classList.toggle("is-paused", Boolean(pb?.paused));
  // Same moment as on the TV: the skip button while it is up, the next episode when its card shows.
  const skipLabel = { intro: "Pular abertura", recap: "Pular resumo", credits: "Pular créditos" }[
    pb?.skip || ""
  ];
  const showSkip = Boolean(skipLabel);
  const showNext = Boolean(pb?.nextCard);
  renderOptionList(pb);
  const speed = Number(pb?.speed || 1);
  setText(barRefs.speedLabel, speed === 1 ? "Velocidade" : `${speed}x`);
  // B376: a key is red while what it controls is on in the film.
  const lit = { ...(pb?.lit || {}), speed: Number(pb?.speed || 1) !== 1 };
  for (const [key, button] of barRefs.litKeys) button.classList.toggle("is-lit", Boolean(lit[key]));
  setText(barRefs.levelNote, pb?.levelNote ? `Nivelar: ${pb.levelNote}` : "");
  const dub = pb?.dub;
  barRefs.dub.hidden = !pb;
  const convert = pb?.convert;
  barRefs.convert.disabled = !convert?.available;
  barRefs.convert.setAttribute("aria-checked", String(Boolean(convert?.on)));
  setText(
    barRefs.convertNote,
    convert?.busy
      ? "Convertendo o som no TorBox…"
      : convert?.on
        ? "O som está vindo convertido do TorBox."
        : ""
  );
  if (pb && !dub) {
    barRefs.dubSwitch.disabled = true;
    barRefs.dubSwitch.setAttribute("aria-checked", "false");
    barRefs.dubAlways.hidden = true;
    setText(barRefs.dubNote, "Dublar: a TV não informou. Recarregue o site nela.");
  }
  if (dub) {
    barRefs.dubSwitch.disabled = Boolean(dub.series);
    barRefs.dubSwitch.setAttribute("aria-checked", String(Boolean(dub.on)));
    barRefs.dubAlways.hidden = Boolean(dub.series) || !(dub.on || dub.always);
    barRefs.dubAlways.setAttribute("aria-checked", String(Boolean(dub.always)));
    setText(
      barRefs.dubNote,
      dub.series
        ? "Dublar: por enquanto, só em filmes."
        : dub.failed
          ? `A dublagem não entrou. ${dub.failed} Toque em Dublar para tentar de novo.`
          : ""
    );
  }
  barRefs.episodesBtn.hidden = !pb?.hasEpisodes;
  barRefs.chaptersBtn.hidden = !pb?.hasChapters;
  const { skips, skipBtn, nextBtn, skipText } = barRefs;
  if (skipLabel) setText(skipText, skipLabel);
  skipBtn.hidden = !showSkip;
  nextBtn.hidden = !showNext;
  skips.hidden = !showSkip && !showNext;
  barRefs.prevEp.hidden = !pb?.canPrev;
  barRefs.nextEp.hidden = !pb?.canNext;
  barRefs.eps.hidden = !pb?.canPrev && !pb?.canNext;
  const volume = Math.round((pb?.volume ?? 1) * 100);
  const muted = Boolean(pb?.muted) || volume === 0;
  panel.classList.toggle("is-muted", muted);
  setText(text.dur, dur > 0 ? fmtTime(dur) : "--:--");
  // Never move a slider under the finger.
  if (!remoteDragging) {
    heldSeek = held(heldSeek, cur, 4);
    const at = heldSeek ? heldSeek.value : cur;
    const realVol = pb?.muted ? 0 : volume;
    heldVol = held(heldVol, realVol, 2);
    const vl = heldVol ? heldVol.value : realVol;
    setText(text.cur, fmtTime(at));
    setRange(seek, dur > 0 ? Math.min(at, dur) : 0, dur > 0 ? Math.floor(dur) : 1, dur > 0);
    setRange(vol, vl, 100, true);
    setText(barRefs.volpct, `${vl}%`);
  }
}

// "Espelhar" button on the film page, next to Play: connects to the TV in one
// tap (or shows who is connected), so nobody has to open the cast window first.
function castDetailView(st) {
  return st.mode === "ctrl"
    ? { hidden: false, label: st.peerName || "TV", on: true }
    : { hidden: false, label: "Espelhar na TV", on: false };
}

export function castDetailButtonMarkup() {
  const v = castDetailView(CastManager.getState());
  const label = v.on ? `Espelhando em ${v.label}` : "Espelhar na TV";
  return `<button type="button" class="series-circle-btn focusable nv-cast-detail${v.on ? " is-on" : ""}" data-native-click data-phone-action="cast" aria-label="${esc(label)}" title="${esc(label)}"${v.hidden ? " hidden" : ""}>${CAST_ICON_SVG.replace("<svg ", '<svg class="series-btn-svg" ')}</button>`;
}

function syncCastDetailButtons(st) {
  const v = castDetailView(st);
  const label = v.on ? `Espelhando em ${v.label}` : "Espelhar na TV";
  document.querySelectorAll(".nv-cast-detail").forEach((btn) => {
    btn.hidden = v.hidden;
    btn.classList.toggle("is-on", v.on);
    btn.setAttribute("aria-label", label);
    btn.title = label;
  });
}

export async function handleCastDetailClick() {
  const st = CastManager.getState();
  if (st.mode === "ctrl" || st.mode === "tv") {
    openCastModal();
    return;
  }
  const devices = (await CastManager.refreshDevices()) || [];
  const mine = devices.filter((d) => d.sameLan);
  if (mine.length === 1) {
    await CastManager.connectToTv(mine[0].code, mine[0].name);
    return;
  }
  openCastModal();
}

let sheetOpenedAt = 0;
let entranceTimer = null;

export function openCastModal() {
  ensureElements();
  modalEl.hidden = false;
  showOthers = false;
  sheetOpenedAt = Date.now();
  modalEl.classList.add("is-entering");
  clearTimeout(entranceTimer);
  entranceTimer = setTimeout(() => modalEl?.classList.remove("is-entering"), 1100);
  if (isTvBrowser() && CastManager.getState().mode !== "tv") void CastManager.startTvMode();
  void CastManager.refreshDevices();
  renderModal(CastManager.getState());
  // B378: the focus is for the TV's arrows. On a phone it scrolled down to the
  // last button, hiding the list of TVs.
  if (document.documentElement?.getAttribute?.("data-layout") !== "mobile") {
    modalEl
      .querySelector(CastManager.getState().mode === "tv" ? "#nv-tv-min" : "#nv-cast-tvon")
      ?.focus();
  }
  if (devicePollTimer) clearInterval(devicePollTimer);
  devicePollTimer = setInterval(() => {
    if (!modalEl || modalEl.hidden) {
      clearInterval(devicePollTimer);
      devicePollTimer = null;
      return;
    }
    if (CastManager.getState().mode !== "tv") {
      void CastManager.refreshDevices();
    }
  }, 4000);
}

export function closeCastModal() {
  if (!modalEl) return;
  modalEl.hidden = true;
  if (devicePollTimer) {
    clearInterval(devicePollTimer);
    devicePollTimer = null;
  }
}

export function installCastOverlay() {
  watchSourceScreen();
  if (mounted || typeof document === "undefined") return;
  mounted = true;
  ensureElements();

  CastManager.subscribe((st) => {
    // On the TV/laptop the code screen closes by itself once a phone connects.
    if (st.mode !== "tv" || !st.peerName) {
      tvPeerSeen = false;
    } else if (!tvPeerSeen) {
      tvPeerSeen = true;
      closeCastModal();
    }
    renderButton(st);
    renderModal(st);
    renderBar(st);
    syncCastDetailButtons(st);
  });

  document.addEventListener("input", (ev) => {
    if (ev.target?.id === "nv-cast-codein") paintCodeBoxes(ev.target);
  });

  document.addEventListener("click", (ev) => {
    const target = ev.target;
    if (!(target instanceof Element)) return;

    if (target.closest("#nv-cast-btn")) {
      openCastModal();
      return;
    }
    if (target.id === "nv-cast-close" || target.id === "nv-cast-modal") {
      closeCastModal();
      return;
    }
    if (target.closest("#nv-cast-more")) {
      showOthers = !showOthers;
      renderModal(CastManager.getState());
      return;
    }
    const renameBtn = target.closest(".nv-cast-rename");
    if (renameBtn) {
      const before = renameBtn.getAttribute("data-name") || "";
      const name = prompt("Novo nome da TV:", before);
      if (name && name.trim() && name.trim() !== before) {
        void CastManager.renameTv(renameBtn.getAttribute("data-code"), name);
      }
      return;
    }
    if (target.id === "nv-cast-selfname") {
      const name = prompt("Nome deste aparelho:", getCastDeviceName());
      if (name && name.trim()) CastManager.renameSelf(name);
      return;
    }
    const devBtn = target.closest(".nv-cast-dev");
    if (devBtn) {
      void CastManager.connectToTv(
        devBtn.getAttribute("data-tvcode"),
        devBtn.getAttribute("data-tvname")
      );
      closeCastModal();
      return;
    }
    if (target.id === "nv-cast-connect") {
      const input = modalEl?.querySelector("#nv-cast-codein");
      if (input) {
        void CastManager.connectToTv(input.value).then((ok) => {
          if (ok) closeCastModal();
        });
      }
      return;
    }
    if (target.id === "nv-cast-refresh") {
      void CastManager.refreshDevices();
      return;
    }
    if (target.id === "nv-cast-tvon") {
      const nameInput = modalEl?.querySelector("#nv-cast-devname");
      if (nameInput?.value?.trim()) setCastDeviceName(nameInput.value.trim());
      void CastManager.startTvMode();
      return;
    }
    if (target.id === "nv-tv-min") {
      closeCastModal();
      return;
    }
    if (
      target.id === "nv-tv-off" ||
      target.id === "nv-cast-disc" ||
      target.closest("#nv-cb-disc")
    ) {
      void CastManager.disconnect();
      return;
    }
    if (target.id === "nv-tv-copy") {
      const code = CastManager.getState().code;
      const link = `${location.origin}${location.pathname}?cast=${encodeURIComponent(code || "")}`;
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(link).then(() => {
          target.textContent = "Copiado!";
          setTimeout(() => {
            target.textContent = "Copiar link";
          }, 1800);
        });
      } else {
        prompt("Link para abrir no celular:", link);
      }
      return;
    }
    if (target.closest("#nv-cb-play")) {
      const pb = CastManager.getState().playback;
      CastManager.patchPlayback({ paused: !pb?.paused });
      void CastManager.sendCommand("toggle");
      return;
    }
    if (target.closest("#nv-cb-back") || target.closest("#nv-cb-fwd")) {
      const delta = target.closest("#nv-cb-back") ? -15 : 15;
      const pb = CastManager.getState().playback;
      if (pb) {
        const max = pb.duration > 0 ? pb.duration : Infinity;
        CastManager.patchPlayback({
          currentTime: Math.min(max, Math.max(0, (pb.currentTime || 0) + delta))
        });
      }
      void CastManager.sendCommand("seekDelta", delta);
      return;
    }
    if (target.closest("#nv-rm-min")) {
      remoteMin = true;
      saveMinimized(lastNowKey);
      renderBar(CastManager.getState());
      return;
    }
    if (target.closest("#nv-cb-tab")) {
      if (CastManager.getState().now) {
        remoteMin = false;
        saveMinimized("");
        renderBar(CastManager.getState());
      } else {
        openCastModal();
      }
      return;
    }
    if (target.closest("#nv-cb-mute")) {
      const pb = CastManager.getState().playback;
      CastManager.patchPlayback({ muted: !pb?.muted });
      void CastManager.sendCommand("mute");
      return;
    }
    if (target.closest("#nv-cb-skip")) {
      void CastManager.sendCommand("skip");
      barRefs.skipBtn.hidden = true;
      return;
    }
    if (target.closest("#nv-cb-next")) {
      void CastManager.sendCommand("nextEpisode");
      barRefs.nextBtn.hidden = true;
      return;
    }
    const extraBtn = target.closest("[data-extra]");
    if (extraBtn) {
      const name = extraBtn.dataset.extra;
      const dub = CastManager.getState().playback?.dub;
      // Answer the finger at once; the TV's next state confirms it.
      if (dub && !dub.series) {
        const on = name === "dub" ? !dub.on : !dub.always || dub.on;
        const always = name === "dubAlways" ? !dub.always : on && dub.always;
        CastManager.patchPlayback({ dub: { on, always } });
      }
      void CastManager.sendCommand("extra", name);
      return;
    }
    const stepBtn = target.closest("[data-step]");
    if (stepBtn) {
      void CastManager.sendCommand("extra", stepBtn.dataset.step);
      return;
    }
    const optBtn = target.closest("[data-opt]");
    if (optBtn) {
      openOptions(optBtn.dataset.opt);
      return;
    }
    if (target.closest("#nv-au-close")) {
      barRefs.au.hidden = true;
      optKind = "";
      return;
    }
    if (target.closest("[data-opt-retry]")) {
      openOptions(optKind);
      return;
    }
    const optRow = target.closest("[data-opt-id]");
    if (optRow) {
      const cmd = {
        audio: "audio",
        level: "soundLevel",
        subs: "subtitle",
        speed: "speed"
      }[optKind];
      if (cmd) void CastManager.sendCommand(cmd, optRow.dataset.optId);
      else void CastManager.sendCommand("extra", optRow.dataset.optId);
      // Image switches stay on screen, so the person sees them turn on.
      if (optKind === "image") return;
      barRefs.au.hidden = true;
      optKind = "";
      return;
    }
    if (target.closest("#nv-cb-prevep")) {
      void CastManager.sendCommand("prevEpisode");
      return;
    }
    if (target.closest("#nv-cb-nextep")) {
      void CastManager.sendCommand("nextEpisode");
      return;
    }
    if (target.closest("#nv-cb-fullscreen")) {
      void CastManager.requestTvFullscreen();
      return;
    }
    if (target.closest("#nv-cb-pick")) {
      const pos = CastManager.getState().playback?.currentTime || 0;
      if (CastManager.openSourcePicker(pos)) {
        remoteMin = true;
        renderBar(CastManager.getState());
      }
      return;
    }
  });

  const sliderDown = (ev) => {
    if (ev.target instanceof Element && ev.target.matches("#nv-rm-seek, #nv-rm-vol")) {
      remoteDragging = true;
    }
  };
  const sliderUp = () => {
    remoteDragging = false;
    if (barRefs?.bubble) barRefs.bubble.hidden = true;
  };
  document.addEventListener("pointerdown", sliderDown, true);
  document.addEventListener("touchstart", sliderDown, { capture: true, passive: true });
  document.addEventListener("pointerup", sliderUp, true);
  document.addEventListener("touchend", sliderUp, true);
  document.addEventListener("pointercancel", sliderUp, true);
  document.addEventListener("touchcancel", sliderUp, true);
  document.addEventListener("change", (ev) => {
    const el = ev.target;
    if (!(el instanceof HTMLInputElement)) return;
    if (el.id === "nv-rm-seek") {
      heldSeek = { value: Number(el.value), until: Date.now() + 6000 };
      void CastManager.sendCommand("seekTo", Number(el.value));
      sliderUp();
    } else if (el.id === "nv-rm-vol") {
      heldVol = { value: Number(el.value), until: Date.now() + 4000 };
      void CastManager.sendCommand("volume", Number(el.value) / 100);
      remoteDragging = false;
    }
  });
  document.addEventListener("input", (ev) => {
    const el = ev.target;
    if (el instanceof HTMLInputElement && (el.id === "nv-rm-seek" || el.id === "nv-rm-vol")) {
      const max = Number(el.max) || 100;
      const pct = (Number(el.value) / max) * 100;
      el.style.setProperty("--pct", `${pct}%`);
      // B364: while the finger moves, say where it is.
      remoteDragging = true;
      if (el.id === "nv-rm-vol") {
        setText(barRefs.volpct, `${el.value}%`);
        return;
      }
      const at = fmtTime(el.value);
      setText(barRefs.text.cur, at);
      setText(barRefs.bubble, at);
      barRefs.bubble.style.left = `${pct}%`;
      barRefs.bubble.style.transform = `translateX(-${pct}%)`;
      barRefs.bubble.hidden = false;
    }
  });

  document.addEventListener(
    "keydown",
    (ev) => {
      if (
        modalEl &&
        !modalEl.hidden &&
        ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(ev.key)
      ) {
        if (ev.target?.matches?.("input") && ["ArrowLeft", "ArrowRight"].includes(ev.key)) return;
        const controls = [
          ...modalEl.querySelectorAll("button:not([disabled]), input:not([disabled]), a[href]")
        ];
        const current = controls.indexOf(document.activeElement);
        const step = ["ArrowDown", "ArrowRight"].includes(ev.key) ? 1 : -1;
        const next = controls[(current + step + controls.length) % controls.length];
        if (next) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          next.focus();
          next.scrollIntoView?.({ block: "nearest" });
        }
        return;
      }
      if (ev.key === "Enter" && ev.target?.id === "nv-cast-codein") {
        void CastManager.connectToTv(ev.target.value).then((ok) => {
          if (ok) closeCastModal();
        });
        return;
      }
      if (
        (ev.key === "Escape" || ev.key === "BrowserBack" || [10009, 461].includes(ev.keyCode)) &&
        modalEl &&
        !modalEl.hidden
      ) {
        ev.preventDefault();
        closeCastModal();
        ev.stopImmediatePropagation();
      }
    },
    true
  );

  // Handle ?tv=1 or ?cast=CODE query params
  try {
    const sp = new URLSearchParams(location.search);
    const castCode = sp.get("cast");
    const tvFlag = sp.get("tv");
    if (tvFlag === "1") {
      history.replaceState(null, "", location.pathname);
      void CastManager.startTvMode().then(() => openCastModal());
    } else if (castCode) {
      history.replaceState(null, "", location.pathname);
      void CastManager.connectToTv(castCode);
    }
  } catch {}
}

// Sheet on the phone while the source is picked and sent to the TV: first a
// short "sending" cover, or the in-remote source list when the person wants to
// choose. It sits over the real source screen, which keeps loading underneath
// and does the resolving; the phone never shows that screen itself (B117/B118).
let sheetEl = null;
let sheetTimer = null;
let sheetCtx = null;
let sheetMode = "sending";
let sheetSig = "";
let sheetShownAt = 0;
let sheetRes = "";

// B380: after a film or another source was sent, the phone is the remote again.
export function openRemote() {
  remoteMin = false;
  saveMinimized("");
  if (barEl) renderBar(CastManager.getState());
}

export function hideCastSending() {
  if (sheetTimer) {
    clearInterval(sheetTimer);
    sheetTimer = null;
  }
  sheetCtx = null;
  sheetSig = "";
  if (sheetEl) sheetEl.hidden = true;
}

const ALL_SOURCES = "__all";
let sheetAddon = "";
let sheetFilters = {};
let sheetFiltersOpen = false;
const asRows = (streams) => streams.map((source) => ({ source }));

function fmtSize(bytes) {
  if (!bytes) return "";
  const gb = bytes / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

function firstLine(value) {
  return (
    String(value || "")
      .split(/\r?\n/)
      .map((part) => part.trim())
      .find(Boolean) || ""
  );
}

let streamsMemo = null;

function sheetStreams() {
  const screen = sheetCtx?.getScreen?.();
  const tvData = CastManager.getTvStreams?.() || { streams: [], chips: [], done: false };
  const tvList = Array.isArray(tvData.streams) ? tvData.streams : [];
  const localRaw = screen?.streams;
  const memo = streamsMemo;
  const localBusy = screen ? !screen.streamSearchCompleted : true;
  if (
    memo &&
    memo.screen === screen &&
    memo.localRaw === localRaw &&
    memo.localLen === (localRaw?.length ?? 0) &&
    memo.tvList === tvList &&
    memo.tvLen === tvList.length &&
    memo.localBusy === localBusy
  ) {
    const tvBusyNow = CastManager.isControllerActive() ? !tvData.done : false;
    const chipsNow = (screen?.sourceChips?.length ? screen.sourceChips : tvData.chips) || [];
    return { ...memo.result, busy: localBusy && tvBusyNow, chips: chipsNow };
  }
  let localList = [];
  if (screen && typeof screen.getFilteredStreams === "function") {
    try {
      localList = (screen.getFilteredStreams("all") || []).filter(
        (entry) => entry && !entry.partyShared
      );
    } catch {}
    if (!localList.length && Array.isArray(screen.streams) && screen.streams.length) {
      localList = screen.streams.filter((entry) => entry && !entry.partyShared);
    }
  }
  const seen = new Set();
  const list = [];
  for (const entry of [...localList, ...tvList]) {
    if (!entry || typeof entry !== "object") continue;
    const key =
      String(entry.id || "") || `${entry.url || entry.externalUrl || ""}|${entry.addonName || ""}`;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    list.push(entry);
  }
  const tvBusy = CastManager.isControllerActive() ? !tvData.done : false;
  const busy = localBusy && tvBusy;
  const chips = (screen?.sourceChips?.length ? screen.sourceChips : tvData.chips) || [];
  const result = { screen, list, busy, chips, tvList };
  streamsMemo = {
    screen,
    localRaw,
    localLen: localRaw?.length ?? 0,
    tvList,
    tvLen: tvList.length,
    localBusy,
    result
  };
  return result;
}

let orderedMemo = { list: null, len: -1, ordered: null };

function sheetChoices() {
  const { screen, list, busy, chips } = sheetStreams();
  const ordered = orderedFor(list);
  return filterChoices({ screen, busy, chips, ordered });
}

function orderedFor(list) {
  if (orderedMemo.list === list && orderedMemo.len === list.length) return orderedMemo.ordered;
  const clean = hideBrokenStreams(list);
  const baseList = clean.length ? clean : list;
  let ordered = [];
  try {
    ordered = preferDubbedStreams(
      sortStreamsBySizeAscending(
        orderStreamsByAddonOrder(baseList, [], {
          isDirectDebrid: (stream) => DebridStreamPresentation.isDirectDebrid(stream)
        })
      )
    );
  } catch {
    ordered = baseList;
  }
  if (!ordered.length) ordered = baseList;
  orderedMemo = { list, len: list.length, ordered };
  return ordered;
}

function filterChoices({ screen, busy, chips, ordered }) {
  const filters = availableResolutions(ordered);
  const showAll = !sheetRes || sheetRes === ALL_SOURCES;
  const resolution = showAll ? ALL_SOURCES : chosenResolution(sheetRes, ordered, null);
  const addons = [];
  const seenAddons = new Set();
  for (const stream of ordered) {
    const name = stream.addonName || "";
    if (name && !seenAddons.has(name)) {
      seenAddons.add(name);
      addons.push(name);
    }
  }
  if (sheetAddon && !seenAddons.has(sheetAddon)) sheetAddon = "";
  let rows = showAll ? ordered : ordered.filter((stream) => resolutionId(stream) === resolution);
  if (sheetAddon) rows = rows.filter((stream) => stream.addonName === sheetAddon);
  const groups = filterGroups(asRows(rows), sheetFilters).filter(
    (group) => group.id !== "addon" && group.id !== "quality"
  );
  const beforeFilters = rows.length;
  rows = applyFilters(asRows(rows), sheetFilters).map((row) => row.source);
  return {
    groups,
    beforeFilters,
    activeFilters: activeCount(sheetFilters) + (sheetFilters.sort ? 1 : 0),
    addons,
    screen,
    busy,
    filters,
    resolution,
    rows,
    total: ordered.length,
    showAll: true,
    chips
  };
}

function sendingProgress() {
  const chips = sheetStreams().screen?.sourceChips || [];
  if (!chips.length) return "";
  const done = chips.filter((chip) => chip.status !== "loading").length;
  return `<small class="nv-cs-progress">Fontes consultadas: ${done} de ${chips.length}</small>`;
}

function filterPanelMarkup(groups) {
  const chip = (group, value, label, on) =>
    `<button type="button" class="nv-sp-chip is-small${on ? " is-on" : ""}" data-fgroup="${esc(group)}" data-fvalue="${esc(value)}" aria-pressed="${on}">${esc(label)}</button>`;
  const lines = groups.map(
    (group) => `<div class="nv-sp-fline"><span>${esc(group.label)}</span><div>
      ${chip(group.id, "", "Todos", !sheetFilters[group.id])}
      ${group.options.map((o) => chip(group.id, o.value, o.label, o.selected)).join("")}
    </div></div>`
  );
  lines.push(`<div class="nv-sp-fline"><span>Ordem</span><div>
      ${SORTS.map((o) => chip("sort", o.id, o.label, (sheetFilters.sort || "") === o.id)).join("")}
    </div></div>`);
  return `<div class="nv-sp-fpanel">${lines.join("")}</div>`;
}

function renderSheet() {
  if (!sheetEl || !sheetCtx) return;
  const { backdrop, tvName } = sheetCtx;
  const pt = ptTitleFor(sheetCtx.meta);
  const title = pt?.title || sheetCtx.title;
  const bg = backdrop
    ? `<div class="nv-rm-bg" style="background-image:url('${esc(backdrop)}')"></div>`
    : "";
  if (sheetMode === "sending") {
    sheetEl.innerHTML = `${bg}
      <div class="nv-cs-card" role="status" aria-live="polite">
        <div class="nv-cs-spin" aria-hidden="true"></div>
        <h3>Enviando para ${esc(tvName || "a TV")}</h3>
        <p>${esc(title || "")}</p>
        <small>Escolhendo a melhor fonte automaticamente</small>
        ${sendingProgress()}
        <div class="nv-cs-actions">
          <button type="button" class="nv-rm-stop" id="nv-cs-manual">${ICON.list}<span>Escolher fonte</span></button>
          <button type="button" class="nv-rm-stop is-quiet" id="nv-cs-cancel">Cancelar</button>
        </div>
      </div>`;
    return;
  }
  const {
    screen,
    filters,
    resolution,
    rows,
    busy,
    total,
    showAll,
    chips: rawChips,
    addons,
    groups,
    beforeFilters,
    activeFilters
  } = sheetChoices();
  const cards = rows
    .map((entry, idx) => {
      const head = firstLine(entry.name) || firstLine(entry.title) || languageLabel(entry);
      const desc = getStreamDescriptionLines(entry)
        .filter((line) => line !== head)
        .slice(0, 2)
        .join(" ");
      const size = fmtSize(getStreamSizeBytes(entry));
      const res = resolutionLabel(resolutionId(entry));
      const logo = entry.addonLogo
        ? `<img src="${esc(entry.addonLogo)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
        : "";
      return `
        <button type="button" class="nv-sp-row" data-sid="${esc(entry.id)}">
          <span class="nv-sp-line">
            <span class="nv-sp-head">${esc(head)}</span>
            ${idx === 0 && !sheetAddon && showAll ? "<i>Sugerida</i>" : ""}
          </span>
          ${desc ? `<span class="nv-sp-desc">${esc(desc)}</span>` : ""}
          <span class="nv-sp-foot">
            ${res ? `<b>${esc(res)}</b>` : ""}${size ? `<b>${esc(size)}</b>` : ""}
            <span class="nv-sp-addon">${logo}${esc(entry.addonName || "")}</span>
          </span>
        </button>`;
    })
    .join("");
  const chips = (rawChips || [])
    .map((chip) => {
      const mark =
        chip.status === "success" ? "ok" : chip.status === "error" ? "falhou" : "buscando";
      return `<li class="is-${esc(chip.status || "loading")}"><span>${esc(chip.name)}</span><i>${mark}</i></li>`;
    })
    .join("");
  const filteredOut = !rows.length && total > 0;
  const empty = rows.length
    ? ""
    : filteredOut
      ? `<div class="nv-sp-empty"><p>Nenhuma fonte com esses filtros.</p><button type="button" class="nv-rm-chip" data-fclear="1"><span>Limpar filtros</span></button></div>`
      : `<div class="nv-sp-empty">
        ${busy || !screen ? '<div class="nv-cs-spin" aria-hidden="true"></div>' : ""}
        <p>${screen ? (busy ? "Buscando fontes…" : "Nenhuma fonte encontrada para este título.") : "Abrindo as fontes…"}</p>
        ${chips ? `<ul class="nv-sp-status">${chips}</ul>` : ""}
        ${screen ? `<small class="nv-sp-diag">recebidas ${screen.streams?.length ?? 0} · na lista ${total}${screen.error ? ` · erro: ${esc(screen.error)}` : ""}</small>` : ""}
        ${screen ? `<button type="button" class="nv-rm-chip" id="nv-sp-retry">${ICON.reload}<span>Tentar de novo</span></button>` : ""}
      </div>`;
  sheetEl.innerHTML = `${bg}
    <div class="nv-sp">
      <div class="nv-sp-top">
        <button type="button" class="nv-rm-chip" id="nv-cs-cancel">${ICON.left}<span>Voltar</span></button>
        <button type="button" class="nv-rm-chip" id="nv-sp-reload" aria-label="Recarregar fontes">${ICON.reload}<span>Recarregar</span></button>
      </div>
      <h3>Qualidade e idioma</h3>
      <p class="nv-sp-sub">${esc(title || "")} · toca em ${esc(tvName || "a TV")}</p>
      <div class="nv-sp-chips" role="tablist" aria-label="Qualidade">
        ${total ? `<button type="button" role="tab" aria-selected="${resolution === ALL_SOURCES}" class="nv-sp-chip${resolution === ALL_SOURCES ? " is-on" : ""}" data-res="${ALL_SOURCES}">Todas</button>` : ""}
        ${filters
          .map(
            (id) =>
              `<button type="button" role="tab" aria-selected="${id === resolution}" class="nv-sp-chip${id === resolution ? " is-on" : ""}" data-res="${esc(id)}">${esc(resolutionLabel(id))}</button>`
          )
          .join("")}
      </div>
      ${
        addons.length > 1
          ? `<div class="nv-sp-chips is-addons" role="tablist" aria-label="Fonte">
        <button type="button" role="tab" aria-selected="${!sheetAddon}" class="nv-sp-chip${!sheetAddon ? " is-on" : ""}" data-addon="">Todos</button>
        ${addons.map((name) => `<button type="button" role="tab" aria-selected="${name === sheetAddon}" class="nv-sp-chip${name === sheetAddon ? " is-on" : ""}" data-addon="${esc(name)}">${esc(name)}</button>`).join("")}
      </div>`
          : ""
      }
      ${
        total
          ? `<div class="nv-sp-fbar">
        <button type="button" class="nv-sp-chip is-small${sheetFiltersOpen ? " is-open" : ""}" data-fopen="1" aria-expanded="${sheetFiltersOpen}">Filtros${activeFilters ? ` (${activeFilters})` : ""}</button>
        ${activeFilters ? `<button type="button" class="nv-sp-chip is-small" data-fclear="1">Limpar</button>` : ""}
        <span class="nv-sp-count">${rows.length} de ${beforeFilters}</span>
      </div>
      ${sheetFiltersOpen ? filterPanelMarkup(groups) : ""}`
          : ""
      }
      <div class="player-sources-list">
        ${cards}${empty}
        ${busy && total ? `<div class="nv-sp-more">Buscando mais fontes…</div>` : ""}
      </div>
    </div>`;
}

function sheetSignature() {
  if (sheetMode !== "pick") return sheetMode;
  const { rows, busy, resolution, total, screen } = sheetChoices();
  const chips = (screen?.sourceChips || []).map((c) => c.status).join("");
  return `${total}|${screen?.streams?.length ?? 0}|${busy}|${resolution}|${sheetAddon}|${JSON.stringify(sheetFilters)}|${rows.map((r) => r.id).join(",")}|${chips}`;
}

function setSheetMode(mode) {
  sheetMode = mode;
  sheetSig = "";
  const keepScroll = sheetEl?.querySelector(".player-sources-list")?.scrollTop || 0;
  renderSheet();
  sheetSig = sheetSignature();
  const listEl = sheetEl?.querySelector(".player-sources-list");
  if (listEl) listEl.scrollTop = keepScroll;
}

function onSheetClick(ev) {
  const target = ev.target instanceof Element ? ev.target : null;
  if (!target || !sheetCtx) return;
  if (target.closest("#nv-cs-manual")) {
    const { screen } = sheetStreams();
    if (screen) {
      // Stop the automatic pick: the person chooses now.
      screen.autoPlayAttempted = true;
      screen.cancelAutoPlaySelectionWait?.();
      screen.cancelAutoPlayCountdown?.();
    }
    setSheetMode("pick");
    return;
  }
  if (target.closest("#nv-cs-cancel")) {
    const cancel = sheetCtx.onCancel;
    sheetSuppressUntil = Date.now() + 2000;
    hideCastSending();
    cancel?.();
    return;
  }
  if (target.closest("[data-fopen]")) {
    sheetFiltersOpen = !sheetFiltersOpen;
    setSheetMode("pick");
    return;
  }
  if (target.closest("[data-fclear]")) {
    sheetFilters = {};
    setSheetMode("pick");
    return;
  }
  const fbtn = target.closest("[data-fgroup]");
  if (fbtn) {
    sheetFilters = { ...sheetFilters, [fbtn.dataset.fgroup]: fbtn.dataset.fvalue };
    setSheetMode("pick");
    return;
  }
  const addonBtn = target.closest("[data-addon]");
  if (addonBtn) {
    sheetAddon = addonBtn.dataset.addon || "";
    setSheetMode("pick");
    return;
  }
  const res = target.closest("[data-res]");
  if (res) {
    sheetRes = res.dataset.res;
    setSheetMode("pick");
    return;
  }
  if (target.closest("#nv-sp-reload") || target.closest("#nv-sp-retry")) {
    const { screen } = sheetStreams();
    void screen?.loadStreams?.({ forceRefresh: true });
    if (sheetCtx?.streamParams) {
      void CastManager.requestTvStreams({ ...sheetCtx.streamParams, forceRefresh: true });
    }
    return;
  }
  const row = target.closest("[data-sid]");
  if (row) {
    const { screen, list } = sheetStreams();
    const sid = row.dataset.sid;
    const inLocal = Boolean(screen?.streams?.some((s) => String(s?.id || "") === String(sid)));
    if (screen && inLocal) {
      screen.autoPlayAttempted = true;
      screen.cancelAutoPlaySelectionWait?.();
      sheetCtx.startedAt = Date.now();
      setSheetMode("sending");
      void screen.playStream(sid);
      return;
    }
    const chosen = list.find((s) => String(s?.id || "") === String(sid));
    if (chosen && (chosen.url || chosen.externalUrl)) {
      const p = sheetCtx.streamParams || screen?.params || {};
      sheetCtx.startedAt = Date.now();
      setSheetMode("sending");
      void CastManager.playOnTv({
        streamUrl: chosen.url || chosen.externalUrl,
        streamHeaders: chosen.headers || null,
        itemId: p.itemId || null,
        itemType: p.itemType || "movie",
        imdbId: p.imdbId || null,
        tmdbId: p.tmdbId || null,
        traktId: p.traktId || null,
        contentLanguage: p.contentLanguage || p.originalLanguage || null,
        videoId: p.videoId || null,
        episodeLabel: p.season && p.episode ? `S${p.season}E${p.episode}` : null,
        playerTitle: p.itemTitle || p.playerTitle || "Untitled",
        playerSubtitle: p.episodeTitle || p.playerSubtitle || "",
        playerEpisodeTitle: p.episodeTitle || "",
        playerReleaseYear: p.year || "",
        playerBackdropUrl: p.backdrop || p.poster || null,
        playerLogoUrl: p.logo || null,
        season: p.season == null ? null : Number(p.season),
        episode: p.episode == null ? null : Number(p.episode),
        episodes: Array.isArray(p.episodes) ? p.episodes : [],
        streamCandidates: list,
        selectedStreamIndex: Math.max(0, list.indexOf(chosen))
      }).then((sent) => {
        if (sent) {
          hideCastSending();
          const router = CastManager.getRouter?.();
          if (router?.getCurrent?.() === "stream") {
            void router.back?.({ skipConsume: true });
          }
        }
      });
    }
  }
}

let sheetSuppressUntil = 0;

// On the phone Home the icon lives in the real header (next to the bell and the
// profile); on every other screen it stays at the top right of the page.
function dockCastButton() {
  if (!btnEl) return;
  const home = document.getElementById("home");
  const homeVisible = Boolean(home && home.style.display === "block");
  const slot = homeVisible ? home.querySelector(".home-phone-right") : null;
  if (slot) {
    if (btnEl.parentElement !== slot) slot.prepend(btnEl);
    btnEl.classList.add("is-docked");
  } else if (btnEl.parentElement !== document.body) {
    document.body.appendChild(btnEl);
    btnEl.classList.remove("is-docked");
  }
}

// The small tab must sit above the phone's bottom bar (Home, Library...).
// The remote lives in the bottom bar as one more button: when a TV is connected
// the bar makes room for it (the others slide apart) and the icon blooms in.
let navCastShown = false;

function syncNavCast() {
  const list = document.querySelector(".home-sidebar .home-nav-list");
  const st = CastManager.getState();
  const active = Boolean(list) && st.mode === "ctrl" && Boolean(barEl) && !barEl.hidden;
  const existing = list?.querySelector(".nv-nav-cast");
  if (active && !existing) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `home-nav-item nv-nav-cast${navCastShown ? "" : " is-entering"}`;
    navCastShown = true;
    btn.setAttribute("aria-label", "Abrir controle remoto");
    btn.innerHTML = `<span class="home-nav-icon-wrap"><span class="nv-nav-blob">${ICON.tv}</span></span><span class="home-nav-label">Controle</span>`;
    btn.addEventListener("click", () => {
      if (CastManager.getState().now) {
        remoteMin = false;
        saveMinimized("");
        renderBar(CastManager.getState());
      } else {
        openCastModal();
      }
    });
    const kids = list.children;
    const search = list.querySelector('[data-action="gotoSearch"]');
    list.insertBefore(btn, search || kids[Math.ceil(kids.length / 2)] || null);
    requestAnimationFrame(() => requestAnimationFrame(() => btn.classList.remove("is-entering")));
  } else if (!active) {
    navCastShown = false;
  }
  if (!active && existing && !existing.classList.contains("is-leaving")) {
    existing.classList.add("is-leaving");
    setTimeout(() => existing.remove(), 450);
  }
}

function liftTabAboveNav() {
  if (!barEl || barEl.hidden || !barRefs) return;
  // On the phone the tab becomes a round icon inside the bottom bar, between its buttons.
  // The bar floats (margins, rounded), so it is found by where it sits, not by touching the edges.
  const nav = document.querySelector(".home-sidebar");
  let docked = false;
  let bottom = 0;
  if (nav) {
    const rect = nav.getBoundingClientRect();
    docked =
      rect.height > 0 &&
      rect.width >= window.innerWidth * 0.6 &&
      rect.top > window.innerHeight * 0.55 &&
      rect.bottom <= window.innerHeight + 2;
    if (docked) {
      const items = nav.querySelectorAll(".home-nav-item");
      const ref = items[0]?.getBoundingClientRect();
      const centerY = ref && ref.height ? ref.top + ref.height / 2 : rect.top + rect.height / 2;
      bottom = Math.round(window.innerHeight - centerY - 23);
    }
  }
  barRefs.tab.classList.toggle("is-docked", docked);
  barRefs.tab.classList.toggle(
    "is-in-nav",
    docked && Boolean(document.querySelector(".nv-nav-cast"))
  );
  const value = docked ? `${bottom}px` : "";
  if (barRefs.tab.style.getPropertyValue("--nv-dock-bottom") !== value) {
    if (value) barRefs.tab.style.setProperty("--nv-dock-bottom", value);
    else barRefs.tab.style.removeProperty("--nv-dock-bottom");
  }
}

// Safety net: whatever way the source screen was reached (a link, a back step,
// a slow load), the phone remote covers it within a fraction of a second.
let sourceWatcherTimer = 0;

function watchSourceScreen() {
  if (sourceWatcherTimer) return;
  sourceWatcherTimer = setInterval(() => {
    if (typeof document !== "undefined" && document.hidden) return;
    syncNavCast();
    liftTabAboveNav();
    dockCastButton();
    const router = CastManager.getRouter?.();
    if (!router || !CastManager.isControllerActive()) return;
    if (router.getCurrent?.() !== "stream") return;
    if ((sheetEl && !sheetEl.hidden) || Date.now() < sheetSuppressUntil) return;
    const params = router.currentParams || {};
    showCastSending({
      pick: Boolean(params.manualSelection),
      backdrop: params.backdrop || params.poster,
      title: params.itemTitle,
      meta: {
        itemId: params.itemId,
        itemType: params.itemType,
        imdbId: params.imdbId,
        tmdbId: params.tmdbId,
        season: params.season,
        episode: params.episode
      },
      tvName: CastManager.getState().peerName,
      streamParams: params,
      getScreen: () => (router.getCurrent?.() === "stream" ? router.getCurrentScreen?.() : null),
      isActive: () => CastManager.isControllerActive() && router.getCurrent?.() === "stream",
      onCancel: () => void router.back?.({ skipConsume: true })
    });
  }, 250);
}

export function showCastSending(ctx = {}) {
  if (typeof document === "undefined") return;
  if (!sheetEl) {
    sheetEl = document.createElement("div");
    sheetEl.id = "nv-cast-sending";
    sheetEl.addEventListener("click", onSheetClick);
    document.body.appendChild(sheetEl);
  }
  sheetCtx = { ...ctx, startedAt: Date.now() };
  sheetShownAt = Date.now();
  sheetRes = ALL_SOURCES;
  sheetAddon = "";
  sheetFilters = {};
  sheetFiltersOpen = false;
  sheetEl.hidden = false;
  setSheetMode(ctx.pick ? "pick" : "sending");
  if (CastManager.isControllerActive() && (ctx.streamParams?.videoId || ctx.streamParams?.itemId)) {
    void CastManager.requestTvStreams(ctx.streamParams);
  }
  if (sheetTimer) clearInterval(sheetTimer);
  sheetTimer = setInterval(() => {
    if (!sheetCtx || (Date.now() - sheetShownAt > 3000 && !sheetCtx.isActive?.())) {
      hideCastSending();
      return;
    }
    if (sheetMode === "sending" && Date.now() - sheetCtx.startedAt > 8000) {
      // Nothing was sent: show the list so the person can pick another one.
      setSheetMode("pick");
      return;
    }
    if (sheetMode === "sending") {
      const text = sendingProgress();
      const el = sheetEl.querySelector(".nv-cs-progress");
      if (el && text) el.textContent = text.replace(/<[^>]+>/g, "");
      else if (!el && text) sheetEl.querySelector("small")?.insertAdjacentHTML("afterend", text);
    }
    if (sheetMode === "pick") {
      // Nothing came back: search again once by itself, so nobody has to ask.
      const { screen, total: totalNow, busy } = sheetChoices();
      if (
        screen &&
        !totalNow &&
        !sheetCtx.retried &&
        (!busy || Date.now() - sheetShownAt > 20000)
      ) {
        sheetCtx.retried = true;
        void screen.loadStreams?.({ forceRefresh: true });
      }
      const sig = sheetSignature();
      if (sig !== sheetSig) {
        sheetSig = sig;
        const keep = sheetEl.querySelector(".player-sources-list")?.scrollTop || 0;
        renderSheet();
        const listEl = sheetEl.querySelector(".player-sources-list");
        if (listEl) listEl.scrollTop = keep;
      }
    }
  }, 500);
}
