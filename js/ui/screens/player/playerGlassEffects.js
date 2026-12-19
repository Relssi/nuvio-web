// Pointer lighting adapted from Magic UI's Magic Card (MIT).
export function bindPlayerGlassEffects(root) {
  const selector = ".subtitle-language-tile, .subtitle-quick-chip, .player-sound-source";
  let frame = 0;
  let target = null;
  let point = null;
  let lit = null;
  const reset = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    target = null;
    point = null;
    lit?.style.removeProperty("--glass-x");
    lit?.style.removeProperty("--glass-y");
    lit = null;
  };
  root.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType === "touch") return;
      const next = event.target.closest?.(selector);
      if (!next || !root.contains(next)) {
        reset();
        return;
      }
      target = next;
      point = { x: event.clientX, y: event.clientY };
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!target?.isConnected || !point) return;
        if (lit !== target) {
          lit?.style.removeProperty("--glass-x");
          lit?.style.removeProperty("--glass-y");
          lit = target;
        }
        const box = target.getBoundingClientRect();
        target.style.setProperty("--glass-x", `${point.x - box.left}px`);
        target.style.setProperty("--glass-y", `${point.y - box.top}px`);
      });
    },
    { passive: true }
  );
  root.addEventListener("pointerleave", reset);
}
