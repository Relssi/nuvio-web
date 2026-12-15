import { CastManager, getCastDeviceName, setCastDeviceName } from "../../core/cast/castManager.js";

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

const CAST_ICON_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6"/><path d="M2 12a9 9 0 0 1 8 8"/><path d="M2 16a5 5 0 0 1 4 4"/><line x1="2" y1="20" x2="2.01" y2="20"/></svg>`;

let mounted = false;
let btnEl = null;
let modalEl = null;
let barEl = null;
let devicePollTimer = null;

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
    modalEl.innerHTML = `<div class="nv-cast-panel"><div class="nv-cast-head"><h3>📺 Espelhar na TV / Laptop</h3><button type="button" id="nv-cast-close" aria-label="Fechar">✕</button></div><div id="nv-cast-body"></div></div>`;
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
          <b>📺 ${esc(d.name)}</b>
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
              <b>📺 ${esc(st.peerName || "TV")} (${esc(st.code)})</b>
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
    return;
  }
  barEl.hidden = false;
  const now = st.now;
  const pb = st.playback;
  const title = now ? now.playerTitle : `Conectado em ${st.peerName || "TV"}`;
  const sub = now
    ? `${now.episodeLabel ? `${now.episodeLabel} · ` : ""}Espelhando em ${st.peerName || "TV"}`
    : "Escolha qualquer filme ou episódio no celular para tocar na TV";
  const thumb = now?.playerBackdropUrl || "";
  const cur = pb?.currentTime || 0;
  const dur = pb?.duration || 0;
  const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;

  barEl.innerHTML = `
    <div class="nv-cb-top">
      ${thumb ? `<img src="${esc(thumb)}" alt="">` : ""}
      <div class="nv-cb-meta">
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
        <button type="button" id="nv-cb-back">⏪ 15s</button>
        <button type="button" id="nv-cb-play" class="pri">${pb?.paused ? "▶ Play" : "⏸ Pausar"}</button>
        <button type="button" id="nv-cb-fwd">⏩ 15s</button>
        <button type="button" id="nv-cb-mute">${pb?.muted ? "🔊 Som" : "🔇 Mudo"}</button>
        <button type="button" id="nv-cb-stop">⏹ Parar</button>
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
    if (target.id === "nv-tv-off" || target.id === "nv-cast-disc" || target.id === "nv-cb-disc") {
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
    if (target.id === "nv-cb-play") {
      void CastManager.sendCommand("toggle");
      return;
    }
    if (target.id === "nv-cb-back") {
      void CastManager.sendCommand("seekDelta", -15);
      return;
    }
    if (target.id === "nv-cb-fwd") {
      void CastManager.sendCommand("seekDelta", 15);
      return;
    }
    if (target.id === "nv-cb-mute") {
      void CastManager.sendCommand("mute");
      return;
    }
    if (target.id === "nv-cb-stop") {
      void CastManager.sendCommand("stop");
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
