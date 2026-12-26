// Motion for the website (B109): screens glide in instead of cutting, dialogs
// and toasts pop in, posters rise one after another, pictures fade in.
// Only phones and computers; TVs and slow devices keep the plain cuts, and so
// does anyone who asked their system for reduced motion.

const POP_CLASS =
  /(^|[\s_-])(dialog|modal|toast|snackbar|popover|dropdown|sheet|context-menu|hold-menu|action-sheet)([\s_-]|$)/i;
const CARD_SELECTOR =
  ".home-content-card, .home-continue-card, .library-grid-card, .discover-card, .search-result-card, .detail-episode-card, .detail-cast-card, .profile-card";
const STAGGER_WINDOW_MS = 1100;
const MAX_STAGGER = 12;

export function motionAllowed(root = globalThis.document?.documentElement) {
  if (!root) return false;
  if (root.classList.contains("tizen-tv") || root.classList.contains("webos-tv")) return false;
  if (root.classList.contains("legacy-tizen")) return false;
  try {
    if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return false;
  } catch (_) {}
  return true;
}

function restart(node, cls, ms) {
  node.classList.remove(cls);
  // Reading a layout property makes the browser notice the class was removed.
  void node.offsetWidth;
  node.classList.add(cls);
  setTimeout(() => node.classList.remove(cls), ms);
}

// The red line of the phone's bottom bar (B143). Every screen draws its own
// copy of the bar, so the line lives outside it, on the page, and just moves to
// the selected button: it glides from one tab to the next instead of blinking.
function installNavPill(doc, root) {
  const pill = doc.createElement("div");
  pill.id = "nvNavPill";
  pill.setAttribute("aria-hidden", "true");
  doc.body.appendChild(pill);
  let frame = 0;
  let settleUntil = 0;
  let placed = false;

  const hide = () => {
    pill.classList.remove("on");
    root.classList.remove("nv-has-pill");
    placed = false;
  };

  const place = () => {
    frame = 0;
    const item =
      root.getAttribute("data-layout") === "mobile"
        ? doc.querySelector(
            ".home-sidebar .home-nav-item.selected:not(.nv-nav-cast):not(.nv-nav-dl)"
          )
        : null;
    const bar = item?.closest?.(".home-sidebar");
    const itemRect = item?.getBoundingClientRect();
    const barRect = bar?.getBoundingClientRect();
    if (!itemRect || !barRect || !itemRect.width || barRect.top < globalThis.innerHeight * 0.5) {
      hide();
    } else {
      const width = Math.round(Math.min(itemRect.width * 0.46, 46));
      const x = Math.round(itemRect.left + (itemRect.width - width) / 2);
      if (!placed) pill.classList.add("snap");
      pill.style.width = `${width}px`;
      pill.style.transform = `translate3d(${x}px, ${Math.round(barRect.top + 1)}px, 0)`;
      pill.classList.add("on");
      root.classList.add("nv-has-pill");
      if (!placed) {
        void pill.offsetWidth;
        pill.classList.remove("snap");
        placed = true;
      }
    }
    // The bar can still be growing (the remote button blooms in): keep following it.
    if (Date.now() < settleUntil) frame = requestAnimationFrame(place);
  };

  const schedule = (settleMs = 0) => {
    settleUntil = Math.max(settleUntil, Date.now() + settleMs);
    if (!frame) frame = requestAnimationFrame(place);
  };

  // Only the bottom bar matters. Reacting to every change on the page made the
  // Home (thousands of cards loading) stall while posters were still arriving.
  const touchesBar = (node) =>
    node?.nodeType === 1 &&
    (Boolean(node.closest?.(".home-sidebar")) || Boolean(node.querySelector?.(".home-sidebar")));
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") {
        if (!record.target.closest?.(".home-sidebar")) continue;
        schedule(0);
        return;
      }
      const nodes = [...record.addedNodes, ...record.removedNodes];
      if (touchesBar(record.target) || nodes.some(touchesBar)) {
        schedule(900);
        return;
      }
    }
  });
  observer.observe(doc.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["class"]
  });
  const onResize = () => schedule(300);
  globalThis.addEventListener?.("resize", onResize);
  globalThis.addEventListener?.("orientationchange", onResize);
  schedule(900);

  return () => {
    observer.disconnect();
    globalThis.removeEventListener?.("resize", onResize);
    globalThis.removeEventListener?.("orientationchange", onResize);
    if (frame) cancelAnimationFrame(frame);
    root.classList.remove("nv-has-pill");
    pill.remove();
  };
}

export function installWebMotion(doc = globalThis.document) {
  const root = doc?.documentElement;
  if (!root || root.__nvMotion || !motionAllowed(root)) return () => {};
  root.__nvMotion = true;
  root.classList.add("nv-motion");
  let lastEnter = 0;

  // A soft veil answers the tap at once, while the next screen is still
  // loading, and lifts when that screen is there (B111).
  const veil = doc.createElement("div");
  veil.id = "nvVeil";
  veil.setAttribute("aria-hidden", "true");
  doc.body.appendChild(veil);
  let veilTimer = 0;
  let veilSince = 0;
  const veilOn = () => {
    if (!veil.classList.contains("on")) veilSince = Date.now();
    veil.classList.add("on");
    clearTimeout(veilTimer);
    veilTimer = setTimeout(veilOff, 2500);
  };
  const veilOff = () => {
    clearTimeout(veilTimer);
    veil.classList.remove("on");
  };
  // Lifts the veil, but never before it has been up long enough to be seen.
  const veilLift = () => {
    clearTimeout(veilTimer);
    veilTimer = setTimeout(veilOff, Math.max(0, 420 - (Date.now() - veilSince)));
  };
  globalThis.__nvNav = {
    start: veilOn,
    // A screen that only re-renders in place never shows "display" again.
    end: veilLift
  };

  // Tapping a title card answers at once, whichever way the app opens it.
  doc.addEventListener(
    "click",
    (event) => {
      const hit = event.target?.closest?.(CARD_SELECTOR);
      if (!hit) return;
      veilOn();
      clearTimeout(veilTimer);
      veilTimer = setTimeout(veilOff, 1100);
    },
    true
  );

  const rise = (cards) => {
    cards.slice(0, 60).forEach((card, i) => {
      if (card.classList.contains("nv-rise")) return;
      const row = card.parentElement ? Array.from(card.parentElement.children).indexOf(card) : i;
      card.style.setProperty("--nv-delay", `${Math.min(Math.max(row, 0), MAX_STAGGER) * 55}ms`);
      card.classList.add("nv-rise");
      setTimeout(() => {
        card.classList.remove("nv-rise");
        card.style.removeProperty("--nv-delay");
      }, 1300);
    });
  };

  const screenShown = (screen) => {
    lastEnter = Date.now();
    veilLift();
    const back = globalThis.__nuvioNavDir === "back";
    restart(screen, back ? "nv-screen-back" : "nv-screen-in", 720);
    // Posters that were drawn before the screen appeared rise in too.
    if (!back) rise(Array.from(screen.querySelectorAll(CARD_SELECTOR)));
  };

  const animateAdded = (node) => {
    if (node.nodeType !== 1 || node.closest?.("#playerUiRoot, .player-screen")) return;
    // A screen first shows its spinner and fills in when the data arrives.
    // That fill-in must not animate again (B114): the screen already glided
    // in once, a second fade is what looked like "loading twice".
    if (node.parentElement?.classList?.contains("screen")) {
      veilLift();
      return;
    }
    const cls = typeof node.className === "string" ? node.className : "";
    if (cls && POP_CLASS.test(cls)) {
      node.classList.add("nv-pop");
      setTimeout(() => node.classList.remove("nv-pop"), 400);
      return;
    }
    if (Date.now() - lastEnter > STAGGER_WINDOW_MS) return;
    const cards = node.matches?.(CARD_SELECTOR)
      ? [node]
      : Array.from(node.querySelectorAll?.(CARD_SELECTOR) || []);
    rise(cards);
  };

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") {
        const el = record.target;
        if (el.classList?.contains("screen") && record.attributeName === "style") {
          const shown = el.style.display === "block";
          if (shown && !el.__nvShown) screenShown(el);
          el.__nvShown = shown;
        }
        continue;
      }
      record.addedNodes.forEach(animateAdded);
    }
  });
  observer.observe(doc.getElementById("app") || doc.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["style"]
  });

  const onLoad = (event) => {
    const img = event.target;
    if (img?.tagName !== "IMG" || img.closest?.("#playerUiRoot, .player-screen")) return;
    if (img.naturalWidth < 40 || img.__nvIn) return;
    img.__nvIn = true;
    if (Date.now() - lastEnter > 900) return;
    img.classList.add("nv-img-in");
    setTimeout(() => img.classList.remove("nv-img-in"), 560);
  };
  doc.addEventListener("load", onLoad, true);

  const removePill = installNavPill(doc, root);

  return () => {
    removePill();
    observer.disconnect();
    doc.removeEventListener("load", onLoad, true);
    veil.remove();
    globalThis.__nvNav = null;
    root.__nvMotion = false;
    root.classList.remove("nv-motion");
  };
}
