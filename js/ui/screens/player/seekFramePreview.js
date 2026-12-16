// Miniatura do quadro acima da barra de tempo, com o horario.
//
// Um segundo <video>, mudo, no mesmo endereco ja resolvido pelo player, e
// levado ate o ponto que a pessoa esta olhando (mouse parado na barra, dedo
// arrastando, ou o salto pendente das setas do controle). Ele so nasce depois
// que a pessoa mexe na barra e morre logo depois, na troca de fonte e na
// saida do player. Nunca toca no video principal: se nao der para ler o
// quadro, fica so o horario.

import { Environment } from "../../../platform/environment.js";
import { PlayerController } from "../../../core/player/playerController.js";
import { ratioForShell } from "./progressScrub.js";

const LOAD_TIMEOUT_MS = 6000;
const START_DELAY_MS = 220;
const HIDE_LINGER_MS = 2200;
const IDLE_DESTROY_MS = 15000;
const TV_IDLE_DESTROY_MS = 300;

export function formatPreviewClock(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** De onde tirar o quadro, ou null quando so o horario pode aparecer. */
export function resolvePreviewSource(controller) {
  const video = controller?.video;
  if (!video || controller.dashInstance || controller.currentClearKeys) return null;
  if (/avplay|dash/i.test(String(controller.playbackEngine || ""))) return null;
  let url = "";
  let kind = "file";
  if (controller.hlsInstance) {
    url = String(controller.hlsInstance.url || "");
    kind = "hls";
  } else {
    url = String(video.currentSrc || video.src || "");
  }
  if (!/^https?:\/\//i.test(url)) return null;
  // Torrent local (EngineFS): pular pelo arquivo mudaria a prioridade das
  // pecas e travaria o video principal.
  if (/:11470\//.test(url)) return null;
  return { url, kind };
}

/** Uma busca por vez; enquanto ela corre, so o pedido mais novo fica guardado. */
export function createSeekQueue(applySeek, { tolerance = 0.75 } = {}) {
  let inFlight = null;
  let pending = null;
  let settled = null;
  let ready = false;
  const pump = () => {
    if (!ready || inFlight != null || pending == null) return;
    const next = pending;
    pending = null;
    if (settled != null && Math.abs(next - settled) < tolerance) return;
    inFlight = next;
    applySeek(next);
  };
  return {
    request(seconds) {
      pending = seconds;
      pump();
    },
    ready() {
      ready = true;
      pump();
    },
    done() {
      if (inFlight == null) return;
      settled = inFlight;
      inFlight = null;
      pump();
    },
    state: () => ({ inFlight, pending, settled, ready })
  };
}

/** A duracao do video da miniatura tem de bater com a do player. */
export function durationsMatch(previewDuration, playerDuration) {
  const a = Number(previewDuration);
  const b = Number(playerDuration);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) return true;
  return Math.abs(a - b) <= Math.max(10, b * 0.05);
}

function isTvBrowser() {
  const ua = String(globalThis.navigator?.userAgent || "");
  if (/SmartTV|SMART-TV|HbbTV|GoogleTV|Android TV|AFT[A-Z]|BRAVIA|\bTV\b|TCL/i.test(ua))
    return true;
  return Boolean(globalThis.matchMedia?.("(hover: none) and (pointer: none)")?.matches);
}

export function createFramePreview({
  doc = globalThis.document,
  getSource = () => resolvePreviewSource(PlayerController),
  getMainVideo = () => PlayerController.video,
  getHls = () => globalThis.Hls,
  isTv = isTvBrowser
} = {}) {
  let box = null;
  let frame = null;
  let label = null;
  let media = null;
  let hls = null;
  let queue = null;
  let sourceUrl = "";
  let failedUrl = "";
  let startTimer = null;
  let loadTimer = null;
  let idleTimer = null;
  let hideTimer = null;
  let mainVideo = null;
  let wantedSeconds = 0;
  let durationOf = () => 0;

  const releaseMedia = () => {
    clearTimeout(startTimer);
    clearTimeout(loadTimer);
    startTimer = loadTimer = null;
    mainVideo?.removeEventListener?.("error", onMainTrouble);
    mainVideo?.removeEventListener?.("emptied", onMainTrouble);
    mainVideo = null;
    const node = media;
    const instance = hls;
    media = null;
    hls = null;
    queue = null;
    sourceUrl = "";
    box?.classList.remove("has-frame");
    try {
      instance?.destroy();
    } catch (_) {
      /* ja destruido */
    }
    if (node) {
      try {
        node.pause?.();
        node.removeAttribute("src");
        node.load?.();
      } catch (_) {
        /* elemento ja solto */
      }
      node.remove?.();
    }
  };

  function onMainTrouble() {
    releaseMedia();
  }

  const fail = () => {
    failedUrl = sourceUrl;
    releaseMedia();
  };

  const startMedia = () => {
    startTimer = null;
    const source = getSource();
    if (!source || source.url === failedUrl || !frame || media) return;
    const Hls = getHls();
    if (source.kind === "hls" && !Hls?.isSupported?.()) return;
    const node = doc.createElement("video");
    node.className = "player-frame-preview-video";
    node.muted = true;
    node.defaultMuted = true;
    node.playsInline = true;
    node.setAttribute("muted", "");
    node.setAttribute("playsinline", "");
    node.setAttribute("webkit-playsinline", "");
    node.setAttribute("disableremoteplayback", "");
    node.setAttribute("aria-hidden", "true");
    node.tabIndex = -1;
    node.preload = "auto";
    media = node;
    sourceUrl = source.url;
    queue = createSeekQueue((seconds) => {
      try {
        node.currentTime = seconds;
      } catch (_) {
        fail();
      }
    });
    node.addEventListener("loadedmetadata", () => {
      if (media !== node) return;
      if (!durationsMatch(node.duration, durationOf())) {
        fail();
        return;
      }
      queue.ready();
    });
    node.addEventListener("seeked", () => {
      if (media !== node) return;
      clearTimeout(loadTimer);
      loadTimer = null;
      if (node.readyState >= 2 && node.videoWidth === 0) {
        fail(); // so audio, ou codec sem imagem
        return;
      }
      box?.classList.add("has-frame");
      queue.done();
    });
    node.addEventListener("seeking", () => {
      if (media !== node || loadTimer) return;
      loadTimer = setTimeout(() => {
        if (media === node) fail();
      }, LOAD_TIMEOUT_MS);
    });
    node.addEventListener("error", () => {
      if (media === node) fail();
    });
    loadTimer = setTimeout(() => {
      if (media === node) fail();
    }, LOAD_TIMEOUT_MS);
    mainVideo = getMainVideo();
    mainVideo?.addEventListener?.("error", onMainTrouble);
    mainVideo?.addEventListener?.("emptied", onMainTrouble);
    frame.appendChild(node);
    queue.request(wantedSeconds);
    if (source.kind === "hls") {
      try {
        hls = new Hls({
          startPosition: wantedSeconds,
          startLevel: 0,
          autoLevelCapping: 0,
          maxBufferLength: 2,
          maxMaxBufferLength: 4,
          backBufferLength: 0,
          enableWorker: false
        });
        const events = Hls.Events || {};
        if (events.ERROR) {
          hls.on(events.ERROR, (_event, data) => {
            if (media === node && data?.fatal) fail();
          });
        }
        hls.loadSource(source.url);
        hls.attachMedia(node);
      } catch (_) {
        fail();
      }
    } else {
      node.src = source.url;
    }
  };

  const ensureBox = (anchor) => {
    if (!box) {
      box = doc.createElement("div");
      box.className = "player-frame-preview";
      box.setAttribute("aria-hidden", "true");
      frame = doc.createElement("div");
      frame.className = "player-frame-preview-frame";
      label = doc.createElement("div");
      label.className = "player-frame-preview-time";
      box.appendChild(frame);
      box.appendChild(label);
    }
    if (box.parentNode !== anchor) {
      // Mudar o <video> de lugar o pausa mas nao o recarrega.
      anchor.appendChild(box);
    }
  };

  return {
    show({ anchor, seconds, duration }) {
      if (!anchor || !(duration > 0)) return;
      clearTimeout(hideTimer);
      hideTimer = null;
      clearTimeout(idleTimer);
      idleTimer = null;
      ensureBox(anchor);
      const ratio = Math.min(1, Math.max(0, seconds / duration));
      box.style.left = `${ratio * 100}%`;
      box.style.transform = `translateX(${-ratio * 100}%)`;
      box.classList.add("is-visible");
      label.textContent = formatPreviewClock(seconds);
      durationOf = () => duration;
      wantedSeconds = Math.floor(Math.min(seconds, Math.max(0, duration - 0.5)));
      if (media) {
        const source = getSource();
        if (!source || source.url !== sourceUrl) {
          releaseMedia();
        } else {
          queue.request(wantedSeconds);
          return;
        }
      }
      if (!startTimer) startTimer = setTimeout(startMedia, START_DELAY_MS);
    },
    hide({ immediate = false } = {}) {
      if (!box) return;
      // The pointer left before the preview opened: do not start a second download.
      clearTimeout(startTimer);
      startTimer = null;
      const doHide = () => {
        hideTimer = null;
        clearTimeout(startTimer);
        startTimer = null;
        if (!box) return;
        box.classList.remove("is-visible");
        if (media && !idleTimer) {
          idleTimer = setTimeout(
            () => {
              idleTimer = null;
              releaseMedia();
            },
            isTv() ? TV_IDLE_DESTROY_MS : IDLE_DESTROY_MS
          );
        }
      };
      if (immediate || isTv()) {
        clearTimeout(hideTimer);
        doHide();
        return;
      }
      if (!hideTimer && box.classList.contains("is-visible")) {
        hideTimer = setTimeout(doHide, HIDE_LINGER_MS);
      }
    },
    destroy() {
      clearTimeout(hideTimer);
      hideTimer = null;
      clearTimeout(idleTimer);
      idleTimer = null;
      releaseMedia();
      failedUrl = "";
      box?.remove?.();
      box = frame = label = null;
    },
    isVisible: () => Boolean(box?.classList.contains("is-visible")),
    media: () => media
  };
}

function seekOverlayAnchor(screen) {
  const overlay = screen.uiRefs?.seekOverlay;
  if (!overlay) return null;
  let anchor = overlay.querySelector(".player-frame-preview-anchor");
  if (!anchor) {
    // O trilho corta o que passa dele (overflow), entao a ancora fica antes.
    const track = overlay.querySelector(".player-seek-overlay-track");
    if (!track) return null;
    anchor = overlay.ownerDocument.createElement("div");
    anchor.className = "player-frame-preview-anchor";
    overlay.insertBefore(anchor, track);
  }
  return anchor;
}

/** Onde e em que segundo mostrar a miniatura agora, ou null para esconder. */
export function previewTarget(screen, hoverRatio) {
  if (!screen.uiRefs || screen.isExternalFrameMode?.() || screen.isLivePlayback?.()) return null;
  if (
    !screen.isSeekBarAvailable?.() ||
    screen.isDialogOpen?.() ||
    screen.stillWatchingPromptVisible
  )
    return null;
  const duration = Number(screen.getPlaybackDisplayDurationSeconds?.() || 0);
  if (!(duration > 0)) return null;
  let seconds = null;
  if (screen.seekPreviewSeconds != null) seconds = Number(screen.seekPreviewSeconds);
  else if (hoverRatio != null && screen.controlsVisible) seconds = duration * hoverRatio;
  if (seconds == null || !Number.isFinite(seconds)) return null;
  if (screen.controlsVisible) return { where: "bar", seconds, duration };
  if (screen.seekOverlayVisible) return { where: "overlay", seconds, duration };
  return null;
}

export function installSeekFramePreview(
  screenObject,
  { preview = null, isBrowser = () => Environment.isBrowser() } = {}
) {
  const view = preview || createFramePreview();
  let hoverRatio = null;

  const sync = (screen) => {
    if (!isBrowser()) return;
    try {
      const target = previewTarget(screen, hoverRatio);
      const shell = screen.uiRefs?.progressShell;
      let anchor = null;
      if (target) anchor = target.where === "bar" ? shell : seekOverlayAnchor(screen);
      if (target && anchor)
        view.show({ anchor, seconds: target.seconds, duration: target.duration });
      else view.hide();
      shell?.classList?.toggle("has-frame-preview", Boolean(target && anchor && anchor === shell));
    } catch (error) {
      console.warn("[player] frame preview failed", error);
    }
  };

  const wrap = (name, before, after) => {
    const original = screenObject[name];
    if (typeof original !== "function") return;
    screenObject[name] = function (...args) {
      before?.(this);
      const result = original.apply(this, args);
      after?.(this);
      return result;
    };
  };

  // Todo passo do salto pendente (setas, arraste) redesenha a barra por aqui,
  // e o fim dele (confirmado ou cancelado) tambem.
  wrap("renderProgressPosition", null, sync);
  wrap("renderSeekOverlay", null, sync);
  const drop = () => {
    hoverRatio = null;
    view.destroy();
  };
  wrap("cleanup", drop);
  wrap("playStreamByUrl", drop);

  const doc = globalThis.document;
  if (doc?.addEventListener) {
    const onMove = (event) => {
      if (event.pointerType === "touch") return;
      const activeShell = screenObject.uiRefs?.progressShell;
      const hitShell = event.target?.closest?.("#playerProgressShell");
      const scrubbing = Boolean(activeShell?.classList?.contains("is-scrubbing"));
      if ((hitShell && hitShell === activeShell) || (scrubbing && activeShell)) {
        hoverRatio = ratioForShell(activeShell, event.clientX);
        sync(screenObject);
      } else if (hoverRatio != null) {
        hoverRatio = null;
        sync(screenObject);
      }
    };
    doc.addEventListener("pointermove", onMove, { capture: true, passive: true });
    doc.documentElement?.addEventListener?.("pointerleave", () => {
      if (hoverRatio == null) return;
      hoverRatio = null;
      sync(screenObject);
    });
  }

  return screenObject;
}
