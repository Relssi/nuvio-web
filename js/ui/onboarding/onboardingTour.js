// First-visit tutorial (B53): a short animated tour shown once per browser.
//
// - Shown on Home, after the profile is chosen and after any startup dialog is
//   closed, only if this browser has never finished or skipped it.
// - "Ajustes → Sobre → Ver tutorial" shows it again on purpose.
// - Phones, tablets and desktop; not on TVs (they are driven by a remote and
//   have their own flow).

import { HELP_ITEMS, STEPS } from "./onboardingSteps.js";

export const TOUR_STORAGE_KEY = "nuvioTutorialSeen";
const CHECK_EVERY_MS = 800;

// Pure rule, unit tested.
export function shouldShowTour({ seen, route, dialogOpen, isTv, active }) {
  if (seen || isTv || active || dialogOpen) return false;
  return route === "home";
}

function readSeen(key = TOUR_STORAGE_KEY) {
  try {
    return globalThis.localStorage?.getItem(key) === "1";
  } catch (_) {
    return false;
  }
}

function writeSeen(key = TOUR_STORAGE_KEY) {
  try {
    globalThis.localStorage?.setItem(key, "1");
  } catch (_) {
    /* private mode: the tour may show again next time; nothing breaks */
  }
}

function isTvPlatform() {
  const cl = globalThis.document?.documentElement?.classList;
  return Boolean(cl?.contains("tizen-tv") || cl?.contains("webos-tv"));
}

function anyDialogOpen() {
  const doc = globalThis.document;
  if (!doc) return false;
  return Boolean(
    doc.querySelector(
      ".nuvio-dialog-overlay:not(.hidden), .nuvio-dialog-panel, .nuvio-dialog-backdrop"
    )
  );
}

let activeTour = null;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function startOnboardingTour({
  force = false,
  steps = STEPS,
  storageKey = TOUR_STORAGE_KEY,
  label = "Tutorial do Nuvio",
  lastLabel = "Começar",
  onClose = null
} = {}) {
  if (activeTour) return false;
  if (!force && (readSeen(storageKey) || isTvPlatform())) return false;
  const STEPS = steps;
  const doc = globalThis.document;
  if (!doc?.body) return false;

  const previousFocus = doc.activeElement;
  let index = 0;
  let cleanupScene = () => {};
  let resizeObserver = null;
  let touchStartX = null;

  const root = doc.createElement("div");
  root.className = "tour-root";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", label);
  // The focus engine turns clicks into "activate" calls; the tour handles its own.
  root.setAttribute("data-native-click", "");
  root.innerHTML = `
    <div class="tour-card">
      <div class="tour-stage" aria-hidden="true"></div>
      <div class="tour-body">
        <h2 class="tour-title"></h2>
        <p class="tour-text"></p>
        <div class="tour-help" hidden></div>
      </div>
      <div class="tour-foot">
        <button type="button" class="tour-skip">Pular tutorial</button>
        <div class="tour-dots" aria-hidden="true"></div>
        <div class="tour-nav">
          <button type="button" class="tour-back">Voltar</button>
          <button type="button" class="tour-next">Próximo</button>
        </div>
      </div>
    </div>`;

  const stage = root.querySelector(".tour-stage");
  const title = root.querySelector(".tour-title");
  const text = root.querySelector(".tour-text");
  const help = root.querySelector(".tour-help");
  const dots = root.querySelector(".tour-dots");
  const skipBtn = root.querySelector(".tour-skip");
  const backBtn = root.querySelector(".tour-back");
  const nextBtn = root.querySelector(".tour-next");

  dots.innerHTML = STEPS.map(() => "<i></i>").join("");

  const fitStage = () => {
    const width = stage.clientWidth || 0;
    if (width <= 0) return;
    stage.style.setProperty("--u", `${width / 100}px`);
    stage.style.height = `${(width * 10) / 16}px`;
  };

  const renderHelp = () => {
    help.innerHTML = HELP_ITEMS.map(
      (item, i) => `
        <div class="help-item${i === 0 ? " open" : ""}">
          <button type="button" class="help-q" aria-expanded="${i === 0}">${escapeHtml(item.q)}<span aria-hidden="true"></span></button>
          <div class="help-a"><p>${escapeHtml(item.a)}</p></div>
        </div>`
    ).join("");
  };

  const show = (next) => {
    index = Math.min(STEPS.length - 1, Math.max(0, next));
    const step = STEPS[index];
    cleanupScene();
    cleanupScene = () => {};
    stage.innerHTML = step.scene();
    fitStage();
    title.textContent = step.title;
    text.textContent = step.text;
    root.classList.toggle("is-help", step.help === true);
    help.hidden = step.help !== true;
    if (step.help) renderHelp();
    if (typeof step.mount === "function") cleanupScene = step.mount(stage) || (() => {});
    Array.from(dots.children).forEach((dot, i) => dot.classList.toggle("on", i === index));
    backBtn.hidden = index === 0;
    nextBtn.textContent = index === STEPS.length - 1 ? lastLabel : "Próximo";
    skipBtn.hidden = index === STEPS.length - 1;
    root.dataset.step = step.id;
  };

  const close = () => {
    writeSeen(storageKey);
    cleanupScene();
    resizeObserver?.disconnect?.();
    globalThis.removeEventListener?.("resize", fitStage);
    globalThis.removeEventListener?.("keydown", onKey, true);
    root.classList.add("is-leaving");
    const remove = () => root.remove();
    setTimeout(remove, 220);
    activeTour = null;
    try {
      previousFocus?.focus?.({ preventScroll: true });
    } catch (_) {
      /* focus is a courtesy */
    }
    try {
      onClose?.();
    } catch (_) {
      /* quem chamou cuida do seu proprio erro */
    }
  };

  const next = () => (index >= STEPS.length - 1 ? close() : show(index + 1));
  const back = () => show(index - 1);

  function onKey(event) {
    if (!root.isConnected) return;
    if (event.key === "Tab") return;
    // Nothing underneath may react while the tour is open.
    event.stopImmediatePropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      next();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      back();
    }
  }

  nextBtn.addEventListener("click", next);
  backBtn.addEventListener("click", back);
  skipBtn.addEventListener("click", close);
  help.addEventListener("click", (event) => {
    const button = event.target.closest?.(".help-q");
    if (!button) return;
    const item = button.parentElement;
    const open = !item.classList.contains("open");
    help.querySelectorAll(".help-item").forEach((entry) => {
      entry.classList.remove("open");
      entry.querySelector(".help-q")?.setAttribute("aria-expanded", "false");
    });
    if (open) {
      item.classList.add("open");
      button.setAttribute("aria-expanded", "true");
    }
  });

  // Swipe sideways to move between steps (phones).
  root.addEventListener(
    "touchstart",
    (event) => {
      touchStartX = event.touches?.[0]?.clientX ?? null;
    },
    { passive: true }
  );
  root.addEventListener(
    "touchend",
    (event) => {
      if (touchStartX == null) return;
      const dx = (event.changedTouches?.[0]?.clientX ?? touchStartX) - touchStartX;
      touchStartX = null;
      if (Math.abs(dx) < 60) return;
      if (dx < 0) next();
      else back();
    },
    { passive: true }
  );

  globalThis.addEventListener("keydown", onKey, true);
  globalThis.addEventListener("resize", fitStage);
  if (typeof ResizeObserver === "function") {
    resizeObserver = new ResizeObserver(fitStage);
    resizeObserver.observe(stage);
  }

  doc.body.appendChild(root);
  activeTour = { close };
  show(0);
  requestAnimationFrame(() => {
    root.classList.add("is-in");
    fitStage();
    nextBtn.focus({ preventScroll: true });
  });
  return true;
}

// The sources tutorial (B114): once, the first time the list of sources opens.
export const STREAMS_TOUR_KEY = "nuvioStreamsTourSeen";

export async function maybeStartStreamsTour() {
  if (readSeen(STREAMS_TOUR_KEY) || isTvPlatform() || activeTour) return false;
  const { STREAMS_STEPS } = await import("./streamsTourSteps.js");
  return startOnboardingTour({
    steps: STREAMS_STEPS,
    storageKey: STREAMS_TOUR_KEY,
    label: "Como escolher a fonte",
    lastLabel: "Entendi"
  });
}

// Shows the tour once, the first time Home is on screen with nothing else open.
export function watchForFirstVisit(Router) {
  if (readSeen() || isTvPlatform()) return;
  const timer = setInterval(() => {
    if (readSeen()) {
      clearInterval(timer);
      return;
    }
    const ok = shouldShowTour({
      seen: false,
      route: Router?.getCurrent?.(),
      dialogOpen: anyDialogOpen(),
      isTv: isTvPlatform(),
      active: Boolean(activeTour)
    });
    if (ok && startOnboardingTour()) clearInterval(timer);
  }, CHECK_EVERY_MS);
}
