import { CastManager, getCastDeviceName, setCastDeviceName } from "../../core/cast/castManager.js";
import {
  getStreamDescriptionLines,
  getStreamHeadline
} from "../screens/stream/streamScreenHelpers-02-flatten-streams.js";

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
const ICON = {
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
  list: svg('<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>', 18)
};

const CAST_ICON_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6"/><path d="M2 12a9 9 0 0 1 8 8"/><path d="M2 16a5 5 0 0 1 4 4"/><line x1="2" y1="20" x2="2.01" y2="20"/></svg>`;

let mounted = false;
let btnEl = null;
let modalEl = null;
let barEl = null;
let devicePollTimer = null;
let tvPeerSeen = false;
let remoteMin = false;
let remoteDragging = false;
let lastNowKey = "";

function ensureElements() {
  if (!btnEl) {
    btnEl = document.createElement("button");
    btnEl.id = "nv-cast-btn";
    btnEl.type = "button";
    btnEl.title = "Espelhar na TV ou Laptop";
    btnEl.innerHTML = `${CAST_ICON_SVG}<span class="nv-cast-dot"></span><span id="nv-cast-lbl">Espelhar</span>`;
    document.body.appendChild(btnEl);
  }
  if (!modalEl) {
    modalEl = document.createElement("div");
    modalEl.id = "nv-cast-modal";
    modalEl.setAttribute("role", "dialog");
    modalEl.setAttribute("aria-modal", "true");
    modalEl.setAttribute("aria-label", "Espelhar na TV ou Laptop");
    modalEl.hidden = true;
    modalEl.innerHTML = `<div class="nv-cast-panel"><div class="nv-cast-head"><h3>Espelhar na TV / Laptop</h3><button type="button" id="nv-cast-close" aria-label="Fechar">✕</button></div><div id="nv-cast-body"></div></div>`;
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
  const lbl = btnEl.querySelector("#nv-cast-lbl");
  btnEl.classList.toggle("is-ctrl", st.mode === "ctrl");
  btnEl.classList.toggle("is-tv", st.mode === "tv");
  if (lbl) {
    if (st.mode === "ctrl") lbl.textContent = st.peerName || `TV ${st.code}`;
    else if (st.mode === "tv") lbl.textContent = `TV · ${st.code}`;
    else lbl.textContent = "Espelhar";
  }
}

function renderModal(st) {
  if (!modalEl || modalEl.hidden) return;
  const body = modalEl.querySelector("#nv-cast-body");
  if (!body) return;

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
          <div class="nv-cast-row">
            <button type="button" class="nv-cast-btn-sec" id="nv-tv-copy">Copiar link</button>
            <button type="button" class="nv-cast-btn-pri" id="nv-tv-min">Minimizar</button>
          </div>
          <button type="button" class="nv-cast-link-btn" id="nv-tv-off">Desativar Modo TV</button>
        </div>
      </div>`;
    return;
  }

  const devHtml = st.devices.length
    ? st.devices
        .map(
          (d) => `
      <button type="button" class="nv-cast-dev" data-tvcode="${esc(d.code)}" data-tvname="${esc(d.name)}">
        <span>
          <b>${esc(d.name)}</b>
          <small>${d.sameAccount ? "Mesma conta" : "Mesma rede Wi-Fi"} · Código ${esc(d.code)}${d.title ? ` · ${esc(d.title)}` : ""}</small>
        </span>
        <span class="nv-cast-go">Conectar</span>
      </button>`
        )
        .join("")
    : `<div class="nv-cast-hint">Nenhuma TV ou Laptop com o Modo TV ativo na mesma rede/conta agora.</div>`;

  body.innerHTML = `
    ${
      st.mode === "ctrl"
        ? `<div class="nv-cast-sec nv-cast-active">
            <h4>Conectado agora</h4>
            <div class="nv-cast-row" style="justify-content:space-between">
              <b>${esc(st.peerName || "TV")} (${esc(st.code)})</b>
              <button type="button" class="nv-cast-btn-sec" id="nv-cast-disc">Desconectar</button>
            </div>
          </div>`
        : ""
    }
    <div class="nv-cast-sec">
      <div class="nv-cast-row" style="justify-content:space-between">
        <h4>Aparelhos disponíveis</h4>
        <button type="button" class="nv-cast-link-btn" id="nv-cast-refresh">Atualizar</button>
      </div>
      <div class="nv-cast-devs">${devHtml}</div>
    </div>
    <div class="nv-cast-sec">
      <h4>Conectar por código da TV</h4>
      <div class="nv-cast-row">
        <input id="nv-cast-codein" class="nv-cast-codein" type="text" maxlength="6" placeholder="A4K9" autocomplete="off" autocapitalize="characters">
        <button type="button" class="nv-cast-btn-pri" id="nv-cast-connect">Conectar</button>
      </div>
      ${st.error ? `<div class="nv-cast-err">${esc(st.error)}</div>` : ""}
    </div>
    <div class="nv-cast-sec">
      <h4>Este aparelho é a TV ou Laptop?</h4>
      <div class="nv-cast-row">
        <input id="nv-cast-devname" type="text" maxlength="28" placeholder="Ex: TV da Sala, Laptop" value="${esc(getCastDeviceName())}">
        <button type="button" class="nv-cast-btn-sec" id="nv-cast-tvon">Modo TV</button>
      </div>
      <div class="nv-cast-hint">Ative na TV ou Laptop que vai exibir o filme. Depois escolha o filme no celular e ele abre lá automaticamente.</div>
    </div>`;
}

function renderBar(st) {
  if (!barEl) return;
  if (st.mode !== "ctrl") {
    barEl.hidden = true;
    barEl.innerHTML = "";
    barEl.classList.remove("is-full");
    lastNowKey = "";
    return;
  }
  const now = st.now;
  const nowKey = now ? `${now.itemId || ""}|${now.videoId || ""}|${now.streamUrl || ""}` : "";
  // A new film opens the full remote by itself; "minimizar" keeps the slim bar.
  if (nowKey !== lastNowKey) {
    remoteMin = false;
    lastNowKey = nowKey;
  }
  const full = Boolean(now) && !remoteMin;
  // Do not rebuild the remote while a slider is being dragged.
  if (full && remoteDragging && barEl.classList.contains("is-full")) return;
  barEl.hidden = false;
  barEl.classList.toggle("is-full", full);
  const pb = st.playback;
  const title = now ? now.playerTitle : `Conectado em ${st.peerName || "TV"}`;
  const sub = now
    ? `${now.episodeLabel ? `${now.episodeLabel} · ` : ""}Tocando em ${st.peerName || "TV"}`
    : "Escolha qualquer filme ou episódio no celular para tocar na TV";
  const thumb = now?.playerBackdropUrl || "";
  const cur = pb?.currentTime || 0;
  const dur = pb?.duration || 0;
  const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;

  if (full) {
    const vol = Math.round((pb?.volume ?? 1) * 100);
    barEl.innerHTML = `
      ${thumb ? `<div class="nv-rm-bg" style="background-image:url('${esc(thumb)}')"></div>` : ""}
      <div class="nv-rm">
        <div class="nv-rm-top">
          <button type="button" class="nv-rm-chip" id="nv-rm-min">${ICON.down}<span>Minimizar</span></button>
          <button type="button" class="nv-rm-chip" id="nv-cb-disc">Desconectar</button>
        </div>
        <div class="nv-rm-info">
          <div class="nv-rm-device">${ICON.tv}<span>${esc(st.peerName || "TV")}</span></div>
          <h2>${esc(title)}</h2>
          <p>${esc(now.episodeLabel || "")}</p>
        </div>
        <div class="nv-rm-seekwrap">
          <input type="range" id="nv-rm-seek" min="0" max="${Math.max(1, Math.floor(dur))}" step="1" value="${Math.floor(cur)}" ${dur > 0 ? "" : "disabled"} style="--pct:${pct.toFixed(1)}%">
          <div class="nv-rm-times"><span>${fmtTime(cur)}</span><span>${dur > 0 ? fmtTime(dur) : "--:--"}</span></div>
        </div>
        <div class="nv-rm-main">
          <button type="button" class="nv-rm-round" id="nv-cb-back" aria-label="Voltar 15 segundos">${ICON.back15}</button>
          <button type="button" class="nv-rm-play" id="nv-cb-play" aria-label="Play ou pausa">${pb?.paused ? ICON.play(34) : ICON.pause(34)}</button>
          <button type="button" class="nv-rm-round" id="nv-cb-fwd" aria-label="Avançar 15 segundos">${ICON.fwd15}</button>
        </div>
        <div class="nv-rm-vol">
          <button type="button" class="nv-rm-round sm" id="nv-cb-mute" aria-label="Mudo">${pb?.muted || vol === 0 ? ICON.mute : ICON.vol}</button>
          <input type="range" id="nv-rm-vol" min="0" max="100" step="2" value="${pb?.muted ? 0 : vol}" style="--pct:${pb?.muted ? 0 : vol}%">
        </div>
        <div class="nv-rm-actions">
          <button type="button" class="nv-rm-stop" id="nv-cb-pick">${ICON.swap}<span>Trocar fonte</span></button>
          <button type="button" class="nv-rm-stop is-quiet" id="nv-cb-stop">${ICON.stop}<span>Parar</span></button>
        </div>
      </div>`;
    return;
  }

  barEl.innerHTML = `
    <div class="nv-cb-top">
      ${thumb ? `<img src="${esc(thumb)}" alt="" id="nv-cb-expand">` : ""}
      <div class="nv-cb-meta" id="nv-cb-expand-meta">
        <b>${esc(title)}</b>
        <small>${esc(sub)}</small>
      </div>
      <button type="button" class="nv-cast-btn-sec" id="nv-cb-disc">Desconectar</button>
    </div>
    ${
      now
        ? `
      <div class="nv-cb-prog"><div class="nv-cb-fill" style="width:${pct.toFixed(1)}%"></div></div>
      <div class="nv-cb-ctrl">
        <button type="button" id="nv-cb-back" aria-label="Voltar 15 segundos">${ICON.back15s}</button>
        <button type="button" id="nv-cb-play" class="pri" aria-label="Play ou pausa">${pb?.paused ? ICON.play(20) : ICON.pause(20)}</button>
        <button type="button" id="nv-cb-fwd" aria-label="Avançar 15 segundos">${ICON.fwd15s}</button>
        <button type="button" id="nv-cb-expandbtn" aria-label="Abrir controle">${ICON.up}</button>
        <button type="button" id="nv-cb-stop" aria-label="Parar">${ICON.stop}</button>
        <span class="nv-cb-time">${fmtTime(cur)}${dur > 0 ? ` / ${fmtTime(dur)}` : ""}</span>
      </div>`
        : ""
    }`;
}

export function openCastModal() {
  ensureElements();
  modalEl.hidden = false;
  void CastManager.refreshDevices();
  renderModal(CastManager.getState());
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
      void CastManager.sendCommand("toggle");
      return;
    }
    if (target.closest("#nv-cb-back")) {
      void CastManager.sendCommand("seekDelta", -15);
      return;
    }
    if (target.closest("#nv-cb-fwd")) {
      void CastManager.sendCommand("seekDelta", 15);
      return;
    }
    if (target.id === "nv-rm-min") {
      remoteMin = true;
      renderBar(CastManager.getState());
      return;
    }
    if (target.closest("#nv-cb-expand, #nv-cb-expand-meta, #nv-cb-expandbtn")) {
      remoteMin = false;
      renderBar(CastManager.getState());
      return;
    }
    if (target.closest("#nv-cb-mute")) {
      void CastManager.sendCommand("mute");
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
    if (target.closest("#nv-cb-stop")) {
      void CastManager.sendCommand("stop");
    }
  });

  const sliderDown = (ev) => {
    if (ev.target instanceof Element && ev.target.matches("#nv-rm-seek, #nv-rm-vol")) {
      remoteDragging = true;
    }
  };
  const sliderUp = () => {
    remoteDragging = false;
  };
  document.addEventListener("pointerdown", sliderDown, true);
  document.addEventListener("touchstart", sliderDown, { capture: true, passive: true });
  document.addEventListener("pointerup", sliderUp, true);
  document.addEventListener("touchend", sliderUp, true);
  document.addEventListener("pointercancel", sliderUp, true);
  document.addEventListener("change", (ev) => {
    const el = ev.target;
    if (!(el instanceof HTMLInputElement)) return;
    if (el.id === "nv-rm-seek") {
      void CastManager.sendCommand("seekTo", Number(el.value));
      remoteDragging = false;
    } else if (el.id === "nv-rm-vol") {
      void CastManager.sendCommand("volume", Number(el.value) / 100);
      remoteDragging = false;
    }
  });
  document.addEventListener("input", (ev) => {
    const el = ev.target;
    if (el instanceof HTMLInputElement && (el.id === "nv-rm-seek" || el.id === "nv-rm-vol")) {
      const max = Number(el.max) || 100;
      el.style.setProperty("--pct", `${(Number(el.value) / max) * 100}%`);
    }
  });

  document.addEventListener(
    "keydown",
    (ev) => {
      if (ev.key === "Enter" && ev.target?.id === "nv-cast-codein") {
        void CastManager.connectToTv(ev.target.value).then((ok) => {
          if (ok) closeCastModal();
        });
        return;
      }
      if (ev.key === "Escape" && modalEl && !modalEl.hidden) {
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

export function hideCastSending() {
  if (sheetTimer) {
    clearInterval(sheetTimer);
    sheetTimer = null;
  }
  sheetCtx = null;
  sheetSig = "";
  if (sheetEl) sheetEl.hidden = true;
}

function sheetStreams() {
  const screen = sheetCtx?.getScreen?.();
  if (!screen || typeof screen.getFilteredStreams !== "function")
    return { screen: null, list: [], busy: true };
  let list = [];
  try {
    list = (screen.getFilteredStreams("all") || []).filter((entry) => entry && !entry.partyShared);
  } catch {}
  return { screen, list, busy: !screen.streamSearchCompleted };
}

// The same two choices as the player's source panel: the resolutions that
// exist, then one source per language of the chosen resolution.
function sheetChoices() {
  const { screen, list, busy } = sheetStreams();
  let ordered = [];
  try {
    ordered = preferDubbedStreams(
      sortStreamsBySizeAscending(
        orderStreamsByAddonOrder(offeredSources(hideBrokenStreams(list)), [], {
          isDirectDebrid: (stream) => DebridStreamPresentation.isDirectDebrid(stream)
        })
      )
    );
  } catch {
    ordered = list;
  }
  const filters = availableResolutions(ordered);
  const resolution = chosenResolution(sheetRes, ordered, null);
  return {
    screen,
    busy,
    filters,
    resolution,
    rows: languageChoices(ordered, resolution, null),
    total: ordered.length
  };
}

function renderSheet() {
  if (!sheetEl || !sheetCtx) return;
  const { backdrop, title, tvName } = sheetCtx;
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
        <div class="nv-cs-actions">
          <button type="button" class="nv-rm-stop" id="nv-cs-manual">${ICON.list}<span>Escolher fonte</span></button>
          <button type="button" class="nv-rm-stop is-quiet" id="nv-cs-cancel">Cancelar</button>
        </div>
      </div>`;
    return;
  }
  const { filters, resolution, rows, busy, total } = sheetChoices();
  const cards = rows
    .map(
      (entry) => `
        <article class="player-source-card no-side" role="button" tabindex="0" data-sid="${esc(entry.id)}">
          <div class="player-source-main">
            <div class="player-source-title">${esc(languageLabel(entry))}</div>
            <div class="player-source-desc">${esc(entry.addonName || "")}</div>
          </div>
        </article>`
    )
    .join("");
  const empty = rows.length
    ? ""
    : `<div class="player-sources-empty">${busy ? "Buscando fontes…" : "Nenhuma fonte encontrada para este título."}</div>`;
  sheetEl.innerHTML = `${bg}
    <div class="nv-sp">
      <div class="player-sources-header">
        <div class="player-sources-title">Qualidade e idioma</div>
        <div class="player-sources-actions">
          <button type="button" class="player-sources-top-btn" id="nv-sp-reload" aria-label="Recarregar fontes">${ICON.reload}</button>
          <button type="button" class="player-sources-top-btn" id="nv-cs-cancel" aria-label="Fechar">${ICON.close}</button>
        </div>
      </div>
      <div class="player-source-current-meta">${esc(title || "")} · toca em ${esc(tvName || "a TV")}</div>
      <div class="player-sources-filters">
        ${filters
          .map(
            (id) =>
              `<button type="button" class="player-sources-filter${id === resolution ? " selected" : ""}" data-res="${esc(id)}">${esc(resolutionLabel(id))}</button>`
          )
          .join("")}
      </div>
      <div class="player-sources-list">
        ${cards}${empty}
        ${busy && total ? `<div class="player-sources-empty player-sources-loading-more">Buscando mais fontes…</div>` : ""}
      </div>
    </div>`;
}

function sheetSignature() {
  if (sheetMode !== "pick") return sheetMode;
  const { rows, busy, resolution, total } = sheetChoices();
  return `${total}|${busy}|${resolution}|${rows.map((r) => r.id).join(",")}`;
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
    hideCastSending();
    cancel?.();
    return;
  }
  const res = target.closest("[data-res]");
  if (res) {
    sheetRes = res.dataset.res;
    setSheetMode("pick");
    return;
  }
  if (target.closest("#nv-sp-reload")) {
    const { screen } = sheetStreams();
    void screen?.loadStreams?.({ forceRefresh: true });
    return;
  }
  const row = target.closest("[data-sid]");
  if (row) {
    const { screen } = sheetStreams();
    if (!screen) return;
    screen.autoPlayAttempted = true;
    screen.cancelAutoPlaySelectionWait?.();
    sheetCtx.startedAt = Date.now();
    setSheetMode("sending");
    void screen.playStream(row.dataset.sid);
  }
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
  sheetRes = "";
  sheetEl.hidden = false;
  setSheetMode(ctx.pick ? "pick" : "sending");
  if (sheetTimer) clearInterval(sheetTimer);
  sheetTimer = setInterval(() => {
    if (!sheetCtx || (Date.now() - sheetShownAt > 3000 && !sheetCtx.isActive?.())) {
      hideCastSending();
      return;
    }
    if (sheetMode === "sending" && Date.now() - sheetCtx.startedAt > 30000) {
      // Nothing was sent: show the list so the person can pick another one.
      setSheetMode("pick");
      return;
    }
    if (sheetMode === "pick") {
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
