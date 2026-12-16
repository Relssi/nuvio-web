// Player controls overlay motion, measured from the Netflix iPad reference
// (frames 16.7-18.5 s). The animation itself is plain CSS (css/motion-fx-controls.css)
// and runs by itself when #playerControlsOverlay loses/gains `.hidden` or when the
// play/pause icon is re-rendered, so no observer is needed: this file only decides
// whether the CSS may run (root class `nv-fxc`).
import { motionAllowed } from "./webMotion.js";

// Measured spec (ms). Entry is almost instant in the reference (X only at 16.7 s,
// everything at full opacity 100 ms later); exit shrinks to ~0.82 while fading
// over ~0.3-0.4 s (frames 18.3-18.5).
export const CONTROLS_FX = Object.freeze({
  enterMs: 140,
  enterOffsetPx: 10,
  groupStaggerMs: 24,
  exitMs: 340,
  exitScale: 0.82,
  iconMorphMs: 240,
  iconStartScale: 0.7,
  iconPeakScale: 1.08
});

export function staggerDelays(groups, stepMs = CONTROLS_FX.groupStaggerMs) {
  return Array.from({ length: Math.max(0, groups | 0) }, (_, i) => i * stepMs);
}

// Total time until the enter animation is finished (last group delay + duration).
export function enterTotalMs(groups = 2) {
  const delays = staggerDelays(groups);
  return (delays.length ? delays[delays.length - 1] : 0) + CONTROLS_FX.enterMs + 40;
}

// Position of a point after the exit scale, around the screen centre.
export function exitPoint(x, y, width, height, scale = CONTROLS_FX.exitScale) {
  return {
    x: width / 2 + (x - width / 2) * scale,
    y: height / 2 + (y - height / 2) * scale
  };
}

export function shouldInstall(root) {
  if (!root) return false;
  if (root.classList.contains("tizen-tv") || root.classList.contains("webos-tv")) return false;
  return motionAllowed(root);
}

export function installControls(root = globalThis.document?.documentElement) {
  if (!root || root.classList.contains("nv-fxc")) return false;
  if (!shouldInstall(root)) return false;
  root.classList.add("nv-fxc");
  return true;
}
