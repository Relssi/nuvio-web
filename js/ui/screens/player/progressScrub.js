// Dragging the progress bar like YouTube (B52).
//
// Before, the bar only reacted to a tap (or a mouse drag that seeked on every
// move). On a phone the finger had to land exactly on a thin line and could
// not be slid to the right spot, so reaching the end of a video rarely worked.
// Now: put the finger (or mouse) anywhere on the bar's touch area, slide, see
// the time above the finger, and the video jumps once when the finger lifts.
// The finger can leave the bar while sliding (pointer capture), so sliding
// past the right edge lands at the very end.

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Where on the bar the pointer is, from 0 (start) to 1 (end). Pure, tested.
// The phone player is drawn inside a box zoomed to half size. Some browsers
// (older Safari / Chrome) give the bar's rectangle in unzoomed pixels, twice as
// wide as what is on screen, while the finger position is in screen pixels.
// The bar always fits on the screen, so a rectangle that sticks out of the
// screen is the unzoomed one: scale it back down by the zoom.
export function pointerRatio(clientX, rect, { viewportWidth = 0, zoom = 1 } = {}) {
  if (!rect) return null;
  let left = Number(rect.left);
  let width = Number(rect.width);
  if (!Number.isFinite(left) || !Number.isFinite(width) || width <= 0) return null;
  if (zoom > 0 && zoom < 1 && viewportWidth > 0 && left + width > viewportWidth + 1) {
    left *= zoom;
    width *= zoom;
  }
  const x = Number(clientX);
  if (!Number.isFinite(x)) return null;
  return clamp((x - left) / width, 0, 1);
}

function effectiveZoom(node) {
  let zoom = 1;
  for (let el = node; el && el.nodeType === 1; el = el.parentElement) {
    const value = Number.parseFloat(globalThis.getComputedStyle?.(el)?.zoom || "1");
    if (Number.isFinite(value) && value > 0) zoom *= value;
  }
  return zoom;
}

export function ratioForShell(shell, clientX) {
  const track = shell?.querySelector?.(".player-progress-track") || shell;
  return pointerRatio(clientX, track?.getBoundingClientRect?.(), {
    viewportWidth: Number(globalThis.innerWidth || 0),
    zoom: effectiveZoom(shell)
  });
}

function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

export function attachProgressScrub(screen, shell) {
  if (!screen || !shell || shell.__nuvioScrub) return;
  shell.__nuvioScrub = true;
  // The focus engine turns clicks into "activate" calls; this bar handles its
  // own pointer events, so the click after a drag must not seek a second time.
  shell.setAttribute("data-native-click", "");

  let bubble = shell.querySelector(".player-progress-bubble");
  if (!bubble) {
    bubble = document.createElement("div");
    bubble.className = "player-progress-bubble";
    bubble.setAttribute("aria-hidden", "true");
    shell.appendChild(bubble);
  }

  let drag = null;

  const preview = (clientX) => {
    const duration = screen.getPlaybackDurationSeconds?.();
    const ratio = ratioForShell(shell, clientX);
    if (ratio == null || !Number.isFinite(duration) || duration <= 0) return null;
    const seconds = duration * ratio;
    drag.ratio = ratio;
    screen.seekPreviewSeconds = seconds;
    screen.renderProgressPosition?.();
    bubble.textContent = formatClock(seconds);
    bubble.style.left = `${ratio * 100}%`;
    // Centered over the finger, but slid inward near the ends so it stays on
    // screen (left edge at the start, right edge at the end).
    bubble.style.transform = `translate(${-ratio * 100}%, -100%)`;
    screen.resetControlsAutoHide?.();
    return ratio;
  };

  const finish = (commit) => {
    if (!drag) return;
    const { ratio, pointerId, keepVisible } = drag;
    drag = null;
    clearInterval(keepVisible);
    shell.classList.remove("is-scrubbing");
    try {
      shell.releasePointerCapture?.(pointerId);
    } catch (_) {
      /* already released */
    }
    screen.seekPreviewSeconds = null;
    if (commit && ratio != null) {
      screen.seekProgressToRatio?.(ratio);
    } else {
      screen.renderProgressPosition?.();
    }
  };

  shell.addEventListener("pointerdown", (event) => {
    if (event.button != null && event.button !== 0) return;
    if (!screen.isSeekBarAvailable?.()) return;
    event.preventDefault();
    event.stopPropagation();
    if (!screen.controlsVisible) screen.setControlsVisible?.(true, { focus: false });
    // A finger held still on the bar must not let the controls fade away.
    const keepVisible = setInterval(() => {
      if (shell.isConnected === false) {
        clearInterval(keepVisible);
        return;
      }
      screen.resetControlsAutoHide?.();
    }, 1000);
    drag = { pointerId: event.pointerId, ratio: null, keepVisible };
    try {
      shell.setPointerCapture?.(event.pointerId);
    } catch (_) {
      /* capture is optional */
    }
    shell.classList.add("is-scrubbing");
    screen.syncPointerFocus?.(shell);
    if (preview(event.clientX) == null) finish(false);
  });

  shell.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    preview(event.clientX);
  });

  shell.addEventListener("pointerup", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    preview(event.clientX);
    finish(true);
  });

  shell.addEventListener("pointercancel", () => finish(false));
  shell.addEventListener("lostpointercapture", () => finish(true));
}
