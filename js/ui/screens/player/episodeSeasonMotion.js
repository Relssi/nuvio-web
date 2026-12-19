const activeAnimations = new WeakMap();
const fallbackTimers = new WeakMap();

function animateSeasonElement(element, keyframes, options) {
  if (!element?.animate) return;
  activeAnimations.get(element)?.cancel();
  const animation = element.animate(keyframes, options);
  activeAnimations.set(element, animation);
}

export function animateEpisodeSeasonChange(panel, direction = 1, reducedMotion = false) {
  if (
    !panel ||
    reducedMotion ||
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
  )
    return;
  const label = panel.querySelector(".player-episode-season-label");
  const cards = panel.querySelectorAll(".player-episode-item");
  if (!label?.animate && !cards[0]?.animate && panel.classList) {
    clearTimeout(fallbackTimers.get(panel));
    panel.classList.remove("is-season-changing");
    panel.dataset.seasonDirection = direction < 0 ? "backward" : "forward";
    // Restart the CSS animation on TV engines without Web Animations.
    void panel.offsetWidth;
    panel.classList.add("is-season-changing");
    fallbackTimers.set(
      panel,
      setTimeout(() => {
        panel.classList.remove("is-season-changing");
        fallbackTimers.delete(panel);
      }, 320)
    );
    return;
  }
  animateSeasonElement(
    label,
    [
      { opacity: 0, transform: "translateY(5px)" },
      { opacity: 1, transform: "translateY(0)" }
    ],
    { duration: 220, easing: "cubic-bezier(0.22, 0.82, 0.24, 1)" }
  );
  cards.forEach((card, index) => {
    if (index >= 12) return;
    animateSeasonElement(
      card,
      [
        { opacity: 0.2, transform: `translateX(${direction < 0 ? -14 : 14}px)` },
        { opacity: 1, transform: "translateX(0)" }
      ],
      {
        duration: 280,
        delay: Math.min(index, 6) * 18,
        easing: "cubic-bezier(0.22, 0.82, 0.24, 1)",
        fill: "backwards"
      }
    );
  });
}
