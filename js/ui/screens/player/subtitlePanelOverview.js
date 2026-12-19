const SIZE_PRESETS = [
  { key: "small", label: "P", value: 90 },
  { key: "medium", label: "M", value: 120 },
  { key: "large", label: "G", value: 150 }
];

export function normalizeSubtitleSearch(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function subtitleSizePreset(value) {
  return SIZE_PRESETS.reduce((best, item) =>
    Math.abs(item.value - Number(value || 120)) < Math.abs(best.value - Number(value || 120))
      ? item
      : best
  ).key;
}

export function renderSubtitleOverview(
  screen,
  {
    languages,
    selectedKey,
    supportNotice,
    loading,
    sizeDisabled = false,
    escapeHtml,
    escapeAttribute,
    t,
    locale
  }
) {
  const pt = String(locale || "")
    .toLowerCase()
    .startsWith("pt");
  const label = (key, english, portuguese) => t(key, {}, pt ? portuguese : english);
  const off = languages.find((item) => item.key === "__off__");
  const available = languages.filter((item) => item !== off);
  const preferred = screen.getStartupPreferredSubtitleLanguageTargets?.() || [];
  const preferredItems = preferred.map((key) =>
    available.find(
      (item) => item.key === key || item.key.split("-")[0] === String(key).split("-")[0]
    )
  );
  const english = available.find((item) => item.key.toLowerCase().split("-")[0] === "en");
  const quick = [
    ...new Set(
      [
        off,
        available.find((item) => item.key === selectedKey),
        ...preferredItems,
        english,
        ...available
      ].filter(Boolean)
    )
  ].slice(0, 3);
  const selectedSize = subtitleSizePreset(screen.subtitleStyleSettings?.fontSize);
  const button = (item, quickItem = false) => {
    const selected = item.key === selectedKey;
    const key = `${quickItem ? "quick" : "language"}:${item.key}`;
    const label = escapeHtml(item.key === "__off__" && pt ? "Desativar" : item.label);
    return `<button type="button" class="${quickItem ? "subtitle-quick-chip" : "subtitle-language-tile"}${selected ? " is-selected" : ""}" data-subtitle-panel-focus="${escapeAttribute(key)}" data-subtitle-panel-language="${escapeAttribute(item.key)}" aria-pressed="${selected}">
      <span>${quickItem && selected ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8 3 3 7-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ""}${label}${quickItem && !selected && item.count > 1 ? ` (${item.count})` : ""}</span>
      ${!quickItem && item.count > 0 ? `<small>${item.count}</small>` : ""}
    </button>`;
  };
  return `<div class="subtitle-overview" data-native-click>
    <header class="subtitle-overview-header">
      <div><h2>${escapeHtml(label("subtitle_dialog_title", "Subtitles", "Legendas"))}</h2>
        <button type="button" class="subtitle-overview-settings-link" data-subtitle-panel-focus="settings" data-subtitle-panel-action="style">${escapeHtml(label("subtitle_languages_settings", "Languages and settings", "Idiomas e ajustes"))}</button>
      </div>
      <button type="button" class="subtitle-overview-close" data-subtitle-panel-focus="close" data-subtitle-panel-action="close" aria-label="${escapeAttribute(t("episodes_panel_close", {}, "Close"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>
    </header>
    <div class="subtitle-overview-body">
      <section><h3>${escapeHtml(label("subtitle_quick", "Quick", "Rápido"))}</h3><div class="subtitle-overview-quick">${quick.map((item) => button(item, true)).join("")}</div></section>
      <section><h3>${escapeHtml(label("subtitle_all_languages", "All languages", "Todos os idiomas"))}</h3>
        <div class="subtitle-overview-grid">${[...available]
          .sort((a, b) => a.label.localeCompare(b.label, locale || undefined))
          .map((item) => button(item))
          .join("")}</div>
        <p class="subtitle-overview-empty" hidden>${escapeHtml(loading ? t("subtitle_loading_builtin", {}, "Loading subtitle tracks...") : t("subtitle_none", {}, "No subtitles"))}</p>
      </section>
      ${supportNotice ? `<p class="subtitle-overview-notice">${escapeHtml(supportNotice)}</p>` : ""}
    </div>
    <footer class="subtitle-overview-footer"><span>${escapeHtml(label("subtitle_size", "Size", "Tamanho"))}</span>
      <div class="subtitle-overview-sizes">${SIZE_PRESETS.map((item) => `<button type="button" data-subtitle-panel-focus="size:${item.key}" data-subtitle-panel-action="size:${item.key}" aria-pressed="${item.key === selectedSize}"${sizeDisabled ? " disabled" : ""}>${item.label}</button>`).join("")}</div>
    </footer>
  </div>`;
}

export function filterSubtitleOverview(dialog, query) {
  const search = normalizeSubtitleSearch(query);
  let count = 0;
  dialog.querySelectorAll(".subtitle-language-tile").forEach((node) => {
    const match = !search || normalizeSubtitleSearch(node.textContent).includes(search);
    node.hidden = !match;
    if (match) count += 1;
  });
  const empty = dialog.querySelector(".subtitle-overview-empty");
  if (empty) empty.hidden = count > 0;
}

export function bindSubtitleOverview(screen, dialog) {
  const root = dialog.querySelector(".subtitle-overview");
  if (!root) return;
  root.onfocusin = (event) => {
    const node = event.target.closest("[data-subtitle-panel-focus]");
    if (!node) return;
    screen.subtitlePanelFocus = node.dataset.subtitlePanelFocus;
    root.querySelectorAll(".is-focused").forEach((entry) => entry.classList.remove("is-focused"));
    node.classList.add("is-focused");
  };
  root.onclick = (event) => {
    const node = event.target.closest(
      "[data-subtitle-panel-action], [data-subtitle-panel-language]"
    );
    if (!node) return;
    const action = node.dataset.subtitlePanelAction;
    if (action === "close") return screen.closeSubtitleDialog();
    if (action === "style") {
      screen.subtitlePanelPage =
        screen.getSelectedSubtitleLanguageKey() === "__off__" ? "style" : "tracks";
      screen.subtitleFocusedRail = screen.subtitlePanelPage === "tracks" ? "options" : "style";
      screen.renderSubtitleDialog();
      return;
    }
    if (action?.startsWith("size:")) {
      const preset = SIZE_PRESETS.find((item) => item.key === action.slice(5));
      if (preset)
        screen.adjustSubtitleStyleControl(
          "fontSize",
          (preset.value - Number(screen.subtitleStyleSettings?.fontSize || 120)) / 10
        );
      screen.renderSubtitleDialog();
      return;
    }
    const key = node.dataset.subtitlePanelLanguage;
    if (key === "__off__") {
      const entry = screen
        .getSubtitleEntries("builtIn")
        .find((item) => item.off || item.id === "subtitle-off") || {
        id: "subtitle-off",
        trackIndex: -1
      };
      screen.applySubtitleEntry(entry);
      screen.rememberSubtitleTrackSelection({ sourceType: "off", languageKey: key, entry });
    } else if (key) {
      screen.selectFirstSubtitleOptionForLanguage(key, { focusOptions: false });
    }
    screen.renderSubtitleDialog();
  };
}

export function handleSubtitleOverviewKey(screen, event, code) {
  const dialog = screen.uiRefs?.subtitleDialog;
  const root = dialog?.querySelector(".subtitle-overview");
  if (!root) return false;
  const nodes = Array.from(root.querySelectorAll("[data-subtitle-panel-focus]")).filter(
    (node) =>
      !node.hidden && !node.disabled && !node.closest?.("[hidden]") && node.getClientRects().length
  );
  const active = nodes.find((node) => node === globalThis.document?.activeElement);
  const current =
    active ||
    nodes.find((node) => node.dataset.subtitlePanelFocus === screen.subtitlePanelFocus) ||
    nodes[0];
  if (!current) return false;
  if (![37, 38, 39, 40, 13, 23, 32].includes(code)) return false;
  event.preventDefault?.();
  event.stopImmediatePropagation?.();
  const focus = (node) => {
    screen.subtitlePanelFocus = node.dataset.subtitlePanelFocus;
    node.focus({ preventScroll: true });
    const body = root.querySelector(".subtitle-overview-body");
    if (!body?.contains(node)) return;
    const box = node.getBoundingClientRect();
    const viewport = body.getBoundingClientRect();
    const scale = viewport.height ? body.clientHeight / viewport.height : 1;
    if (box.top < viewport.top + 4) body.scrollTop += (box.top - viewport.top - 4) * scale;
    else if (box.bottom > viewport.bottom - 4)
      body.scrollTop += (box.bottom - viewport.bottom + 4) * scale;
  };
  // A rerender can remove the active element. Restore focus before moving or activating.
  if (!active) {
    focus(current);
    return true;
  }
  if (code === 13 || code === 23 || code === 32) {
    if (current.matches("input")) {
      const first = nodes.find((node) => node.classList.contains("subtitle-language-tile"));
      first?.focus();
    } else if (!event.repeat) current.click();
    return true;
  }
  const rect = current.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const horizontal = code === 37 || code === 39;
  const sign = code === 37 || code === 38 ? -1 : 1;
  const candidates = nodes
    .filter((node) => node !== current)
    .map((node) => {
      const box = node.getBoundingClientRect();
      const dx = box.left + box.width / 2 - cx;
      const dy = box.top + box.height / 2 - cy;
      const sameRow =
        Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top) >
        Math.min(rect.height, box.height) / 2;
      return {
        node,
        primary: (horizontal ? dx : dy) * sign,
        cross: Math.abs(horizontal ? dy : dx),
        sameRow
      };
    })
    .filter((item) => item.primary > 2 && (horizontal ? item.sameRow : !item.sameRow));
  if (candidates.length) {
    const nearest = Math.min(...candidates.map((item) => item.primary));
    // Choose the nearest row first, then the closest column within that row.
    const best = horizontal
      ? candidates.sort((a, b) => a.primary - b.primary)[0]
      : candidates
          .filter((item) => item.primary <= nearest + Math.min(rect.height / 2, 12))
          .sort((a, b) => a.cross - b.cross)[0];
    focus(best.node);
  }
  return true;
}
