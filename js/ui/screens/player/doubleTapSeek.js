// Toque duplo para pular, como no YouTube: dois toques no terco direito
// avancam 10 s, cada toque a mais soma 10; o terco esquerdo volta. So com o
// dedo (celular e tablet): mouse e controle da TV nunca passam por aqui.

export const DOUBLE_TAP_SEEK_KEY = "nuvio.player.doubleTapSeek";
export const DOUBLE_TAP_MS = 300;
export const CHAIN_MS = 800;
export const STEP_SECONDS = 10;
const COMMIT_DELAY_MS = 450;

export function zoneForX(clientX, width) {
  const x = Number(clientX);
  const w = Number(width);
  if (!Number.isFinite(x) || !Number.isFinite(w) || w <= 0) return "center";
  if (x < w / 3) return "left";
  if (x > (w * 2) / 3) return "right";
  return "center";
}

/**
 * Decide o que cada toque significa:
 * - "wait": primeiro toque num lado; o toque simples so vale se nao vier outro.
 * - "seek": toque duplo ou continuacao; `count` e quantos saltos de 10 s.
 * - "single": toque no meio, vale na hora.
 */
export function createTapTracker({ doubleMs = DOUBLE_TAP_MS, chainMs = CHAIN_MS } = {}) {
  let first = null;
  let chain = null;
  return {
    tap(zone, now) {
      if (zone !== "left" && zone !== "right") {
        first = null;
        chain = null;
        return { type: "single" };
      }
      if (chain && chain.zone === zone && now - chain.at < chainMs) {
        chain.count += 1;
        chain.at = now;
        return { type: "seek", zone, count: chain.count, start: false };
      }
      if (first && first.zone === zone && now - first.at < doubleMs) {
        first = null;
        chain = { zone, at: now, count: 1 };
        return { type: "seek", zone, count: 1, start: true };
      }
      chain = null;
      first = { zone, at: now };
      return { type: "wait" };
    },
    reset() {
      first = null;
      chain = null;
    }
  };
}

export function targetSeconds(base, zone, count, duration) {
  const delta = count * STEP_SECONDS * (zone === "left" ? -1 : 1);
  let target = Math.max(0, Number(base) + delta);
  const d = Number(duration);
  if (Number.isFinite(d) && d > 0) target = Math.min(target, Math.max(0, d - 0.5));
  return target;
}

export function isDoubleTapSeekEnabled() {
  try {
    return globalThis.localStorage?.getItem(DOUBLE_TAP_SEEK_KEY) !== "0";
  } catch (_) {
    return true;
  }
}

export function setDoubleTapSeekEnabled(enabled) {
  try {
    globalThis.localStorage?.setItem(DOUBLE_TAP_SEEK_KEY, enabled ? "1" : "0");
  } catch (_) {
    /* sem armazenamento: fica ligado */
  }
}

/** Celular ou tablet (inclui iPad com UA de desktop). Nunca TV. */
export function isTouchPhoneOrTablet(env = globalThis) {
  const nav = env.navigator || {};
  const ua = String(nav.userAgent || "");
  if (
    /Tizen|Web0S|webOS|SmartTV|SMART-TV|HbbTV|GoogleTV|Android TV|AFT[A-Z]|BRAVIA|\bTV\b|TCL/i.test(
      ua
    )
  ) {
    return false;
  }
  const touchPoints = Number(nav.maxTouchPoints || 0);
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  if (/Macintosh/i.test(ua) && touchPoints > 1) return true;
  if (/Android/i.test(ua) && touchPoints > 0) return true;
  return (
    touchPoints > 0 && Boolean(env.matchMedia?.("(hover: none) and (pointer: coarse)")?.matches)
  );
}

const INTERACTIVE =
  "button, a, input, select, textarea, [data-action], [data-native-click], .focusable, .player-modal, .player-sources-panel, .player-controls-bar, .player-progress-shell";

function canDoubleTap(screen, target) {
  if (!target || !isDoubleTapSeekEnabled() || !isTouchPhoneOrTablet()) return false;
  if (screen.isExternalFrameMode?.() || screen.stillWatchingPromptVisible) return false;
  if (screen.isDialogOpen?.() || screen.isStartupErrorVisible?.() || screen.isPostPlayVisible?.())
    return false;
  if (
    screen.partyPanelVisible ||
    screen.sourcesPanelVisible ||
    screen.chaptersPanelVisible ||
    screen.episodePanelVisible ||
    screen.moreActionsVisible ||
    screen.streamInfoVisible ||
    screen.pauseOverlayVisible ||
    screen.subtitleDelayOverlayVisible ||
    screen.subtitleTimingDialogVisible
  ) {
    return false;
  }
  if (screen.isLivePlayback?.() || !screen.isSeekBarAvailable?.()) return false;
  if (!(Number(screen.getPlaybackDurationSeconds?.()) > 0)) return false;
  const onPlayer =
    target.id === "videoPlayer" || Boolean(target.closest?.("#playerUiRoot, #videoPlayer"));
  return onPlayer && !target.closest?.(INTERACTIVE);
}

function showIndicator(screen, zone, seconds) {
  const root = screen.uiRefs?.root;
  if (!root) return;
  let node = root.querySelector(".player-double-tap");
  if (!node) {
    node = document.createElement("div");
    node.setAttribute("aria-hidden", "true");
    node.innerHTML =
      '<div class="player-double-tap-ripple"></div><div class="player-double-tap-label"></div>';
    root.appendChild(node);
  }
  node.className = `player-double-tap is-${zone}`;
  const label = node.querySelector(".player-double-tap-label");
  label.textContent = zone === "left" ? `◀◀  −${seconds} s` : `+${seconds} s  ▶▶`;
  // Reinicia a onda a cada toque.
  void node.offsetWidth;
  node.classList.add("is-visible");
  clearTimeout(node.__hideTimer);
  node.__hideTimer = setTimeout(() => node.classList.remove("is-visible"), CHAIN_MS);
}

function hideIndicator(screen) {
  const node = screen.uiRefs?.root?.querySelector?.(".player-double-tap");
  if (!node) return;
  clearTimeout(node.__hideTimer);
  node.classList.remove("is-visible");
}

export function installDoubleTapSeek(screenObject, { now = () => Date.now() } = {}) {
  const tracker = createTapTracker();
  let singleTimer = null;
  let commitTimer = null;
  let base = null;
  let lastPointer = { type: "", at: 0 };

  globalThis.document?.addEventListener?.(
    "pointerdown",
    (event) => {
      lastPointer = { type: event.pointerType || "", at: now() };
    },
    { capture: true, passive: true }
  );

  const clearSingle = () => {
    clearTimeout(singleTimer);
    singleTimer = null;
  };
  const reset = () => {
    clearSingle();
    clearTimeout(commitTimer);
    commitTimer = null;
    base = null;
    tracker.reset();
  };

  const isTouchClick = (event) => {
    if (event?.pointerType) return event.pointerType === "touch";
    return lastPointer.type === "touch" && now() - lastPointer.at < 1500;
  };

  const originalSurface = screenObject.onPointerSurfaceActivate;
  screenObject.onPointerSurfaceActivate = function (target, event) {
    if (!isTouchClick(event) || !canDoubleTap(this, target)) {
      tracker.reset();
      clearSingle();
      return originalSurface.call(this, target, event);
    }
    const zone = zoneForX(event?.clientX, globalThis.innerWidth);
    const result = tracker.tap(zone, now());
    // Um toque simples que ainda esperava deixa de valer: virou toque duplo
    // ou foi substituido por outro toque.
    clearSingle();
    if (result.type === "single") return originalSurface.call(this, target, event);
    if (result.type === "wait") {
      singleTimer = setTimeout(() => {
        singleTimer = null;
        originalSurface.call(this, target, event);
      }, DOUBLE_TAP_MS);
      return true;
    }
    if (result.start) {
      // Uma sequencia anterior ainda por aplicar conta como ponto de partida.
      base = Number(this.getPlaybackCurrentSeconds?.());
      if (commitTimer && this.__doubleTapTarget != null) base = this.__doubleTapTarget;
    }
    if (!Number.isFinite(base)) return true;
    const duration = Number(this.getPlaybackDurationSeconds());
    const target_ = targetSeconds(base, result.zone, result.count, duration);
    this.__doubleTapTarget = target_;
    showIndicator(this, result.zone, result.count * STEP_SECONDS);
    if (this.controlsVisible) this.resetControlsAutoHide?.();
    clearTimeout(commitTimer);
    commitTimer = setTimeout(() => {
      commitTimer = null;
      if (this.stillWatchingPromptVisible || !this.uiRefs || !this.isSeekBarAvailable?.()) {
        hideIndicator(this);
        return;
      }
      if (!this.controlsVisible) this.suppressControlsForHiddenSeek?.();
      if (!this.userSeekTo(target_)) {
        hideIndicator(this);
        tracker.reset();
      }
    }, COMMIT_DELAY_MS);
    return true;
  };

  // Botoes nao passam pelo toque na imagem: o toque simples que ainda
  // esperava nao pode disparar depois deles e desfazer o comando.
  for (const name of ["onPointerActivate", "togglePause"]) {
    const original = screenObject[name];
    if (typeof original !== "function") continue;
    screenObject[name] = function (...args) {
      clearSingle();
      tracker.reset();
      return original.apply(this, args);
    };
  }

  const originalCleanup = screenObject.cleanup;
  screenObject.cleanup = function (...args) {
    reset();
    return originalCleanup.apply(this, args);
  };

  // Liga/desliga fica no "Mais opcoes" (...) do player, so no celular e tablet.
  const originalDefinitions = screenObject.getControlDefinitions;
  screenObject.getControlDefinitions = function () {
    const controls = originalDefinitions.call(this);
    if (!this.moreActionsVisible || !isTouchPhoneOrTablet()) return controls;
    const enabled = isDoubleTapSeekEnabled();
    const entry = {
      action: "doubleTapSeek",
      label: "±10",
      className: enabled ? "player-double-tap-toggle is-on" : "player-double-tap-toggle",
      title: enabled ? "Toque duplo para pular: ligado" : "Toque duplo para pular: desligado"
    };
    const backIndex = controls.findIndex((control) => control.action === "backFromMore");
    const next = controls.slice();
    next.splice(backIndex < 0 ? next.length : backIndex, 0, entry);
    return next;
  };

  const originalAction = screenObject.performControlAction;
  screenObject.performControlAction = function (action, ...rest) {
    if (action !== "doubleTapSeek") {
      clearSingle();
      tracker.reset();
      return originalAction.call(this, action, ...rest);
    }
    const enabled = !isDoubleTapSeekEnabled();
    setDoubleTapSeekEnabled(enabled);
    reset();
    this.renderControlButtons?.();
    this.showAspectToast?.(
      enabled ? "Toque duplo para pular: ligado" : "Toque duplo para pular: desligado"
    );
    return undefined;
  };

  return screenObject;
}
