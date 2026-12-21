// The downloads sheet (website): a side panel on wide screens and a bottom
// sheet on phones. It lists what can be downloaded for a title (choose view)
// and the queue with progress (queue view). A small "Downloads" button shows up
// when the queue is not empty.
import { getDownloadManager, getKeepAlive } from "../../core/downloads/downloadsService.js";
import { isAppleMobile, isMobileDevice } from "../../core/downloads/backgroundKeepAlive.js";
import { itemKey } from "../../core/downloads/downloadQueueStore.js";
import { formatBytes, formatDuration, formatSpeed } from "../../core/downloads/transferStats.js";

const CHECK = "✓";

let ui = null;
let pill = null;
let unsubscribe = null;
let objectUrls = [];

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

export function deviceName(agent = globalThis.navigator?.userAgent || "", touch = 0) {
  if (/iPad/i.test(agent) || (/Macintosh/i.test(agent) && touch > 1)) return "iPad";
  if (/iPhone|iPod/i.test(agent)) return "iPhone";
  if (/Android/i.test(agent)) return /Mobile/i.test(agent) ? "celular" : "tablet";
  return "computador";
}

const shownBytes = (item) =>
  item.status === "downloading" || item.status === "preparing"
    ? (item.loaded ?? item.offset)
    : item.offset;

export function describeItem(item) {
  const total = item.total || item.sizeBytes || 0;
  const done = Math.min(total || Infinity, shownBytes(item) || 0);
  const percent = total ? Math.min(100, Math.floor((done / total) * 100)) : 0;
  switch (item.status) {
    case "queued":
      return { text: "Na fila", percent };
    case "preparing":
      return { text: "Preparando o link…", percent };
    case "downloading": {
      const parts = [`${formatBytes(done)} de ${formatBytes(total)}`];
      const speed = formatSpeed(item.speed);
      if (speed) parts.push(speed);
      const left = formatDuration(item.left);
      if (left) parts.push(`falta ${left}`);
      return { text: parts.join(" · "), percent };
    }
    case "paused":
      return { text: done ? `Pausado em ${percent}% (${formatBytes(done)})` : "Pausado", percent };
    case "failed":
      return { text: item.error?.message || "O download falhou", percent };
    case "done":
      return {
        text: `Pronto · ${formatBytes(item.total)}. Falta salvar no aparelho`,
        percent: 100
      };
    case "saved":
      return { text: "Salvo no aparelho", percent: 100 };
    case "native":
      return {
        text: "Este servidor não deixa baixar em partes. Baixe pelo navegador:",
        percent: 0
      };
    default:
      return { text: "", percent };
  }
}

function actionsFor(item) {
  switch (item.status) {
    case "queued":
    case "preparing":
    case "downloading":
      return [
        { id: "pause", label: "Pausar" },
        { id: "cancel", label: "Cancelar" }
      ];
    case "paused":
      return [
        { id: "resume", label: "Continuar", primary: true },
        { id: "cancel", label: "Cancelar" }
      ];
    case "failed":
      return [
        { id: "resume", label: "Tentar de novo", primary: true },
        { id: "cancel", label: "Remover" }
      ];
    case "done":
    case "saved":
      return [
        {
          id: "save",
          label: item.status === "done" ? "Salvar no aparelho" : "Salvar de novo",
          primary: item.status === "done"
        },
        { id: "free", label: item.status === "done" ? "Apagar" : "Liberar espaço" }
      ];
    case "native":
      return [
        { id: "native", label: "Baixar pelo navegador", primary: true },
        { id: "cancel", label: "Remover" }
      ];
    default:
      return [];
  }
}

// ---- queue rows -----------------------------------------------------------

function buildRow(item) {
  const row = el("div", "dl-row");
  row.dataset.id = item.id;
  const head = el("div", "dl-row-head");
  const title = el("div", "dl-row-title");
  const sub = el("div", "dl-row-sub");
  head.append(title, sub);
  const bar = el("div", "dl-bar");
  const fill = el("div", "dl-bar-fill");
  bar.append(fill);
  const status = el("div", "dl-row-status");
  const buttons = el("div", "dl-actions");
  row.append(head, bar, status, buttons);
  return { row, title, sub, fill, status, buttons, shape: "" };
}

function patchRow(parts, item) {
  const { text, percent } = describeItem(item);
  parts.title.textContent = item.title;
  parts.sub.textContent = [item.subtitle, item.filename].filter(Boolean).join(" · ");
  parts.fill.style.width = `${percent}%`;
  parts.row.dataset.status = item.status;
  parts.status.textContent = text;
  // Buttons are rebuilt only when the state changes, so a tap is never lost.
  const shape = `${item.status}|${item.nativeUrl || ""}`;
  if (parts.shape === shape) return;
  parts.shape = shape;
  parts.buttons.replaceChildren();
  for (const action of actionsFor(item)) {
    if (action.id === "native") {
      const link = el("a", "dl-btn dl-btn-primary", action.label);
      link.href = item.nativeUrl || "#";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      if (item.filename) link.download = item.filename;
      link.dataset.action = "native";
      parts.buttons.append(link);
      continue;
    }
    const button = el("button", `dl-btn${action.primary ? " dl-btn-primary" : ""}`, action.label);
    button.type = "button";
    button.dataset.action = action.id;
    if (action.id === "save" && !getDownloadManager().fileFor(item.id)) {
      button.disabled = true;
      button.textContent = "Preparando o arquivo…";
      void getDownloadManager()
        .loadFile(item.id)
        .then(() => {
          parts.shape = "";
          render();
        })
        .catch(() => {
          button.textContent = "Arquivo não encontrado";
        });
    }
    parts.buttons.append(button);
  }
}

function saveToDevice(item) {
  const manager = getDownloadManager();
  const file = manager.fileFor(item.id);
  if (!file) return;
  const url = URL.createObjectURL(file);
  objectUrls.push(url);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name || item.filename || `${item.title}.mp4`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  manager.markSaved(item.id);
  // A big file keeps being written by the browser for a while after the click.
  setTimeout(
    () => {
      URL.revokeObjectURL(url);
      objectUrls = objectUrls.filter((value) => value !== url);
    },
    30 * 60 * 1000
  );
}

function onQueueClick(event) {
  const button = event.target.closest?.("[data-action]");
  const row = event.target.closest?.(".dl-row");
  if (!button || !row) return;
  const manager = getDownloadManager();
  const item = manager.get(row.dataset.id);
  if (!item) return;
  const action = button.dataset.action;
  if (action === "pause") manager.pause(item.id);
  else if (action === "resume") {
    getKeepAlive().ensure();
    manager.resume(item.id);
  } else if (action === "cancel") manager.cancel(item.id);
  else if (action === "save") saveToDevice(item);
  else if (action === "native") manager.markSaved(item.id);
  else if (action === "free") {
    if (item.status === "done" && !confirm("Apagar este download sem salvar no aparelho?")) return;
    manager.removeCopy(item.id);
  }
}

// ---- choose view ----------------------------------------------------------

function queuedFor(option) {
  const key = itemKey(option.source, ui?.chooser?.context || {});
  return getDownloadManager()
    .list()
    .find((item) => item.key === key);
}

function optionButtonState(option) {
  const queued = queuedFor(option);
  if (!queued)
    return {
      label: `Baixar${option.size ? ` (${option.size})` : ""}`,
      disabled: false,
      done: false
    };
  if (["done", "saved"].includes(queued.status))
    return { label: `${CHECK} Baixado`, disabled: true, done: true };
  if (queued.status === "failed" || queued.status === "paused")
    return { label: "Continuar download", disabled: false, done: false, resume: queued.id };
  return { label: `${CHECK} Na lista de downloads`, disabled: true, done: true };
}

function renderChips() {
  const chooser = ui.chooser;
  const chips = ui.parts.chips;
  chips.replaceChildren();
  const items = chooser.items || [];
  const defs = [{ id: "all", label: "Todos" }];
  for (const quality of ["4K", "1080p", "720p"]) {
    if (items.some((item) => item.quality === quality)) defs.push({ id: quality, label: quality });
  }
  if (items.some((item) => item.isPtBr)) defs.push({ id: "pt-br", label: "PT-BR" });
  chips.hidden = defs.length < 3;
  for (const def of defs) {
    const chip = el("button", `dl-chip${chooser.filter === def.id ? " is-on" : ""}`, def.label);
    chip.type = "button";
    chip.dataset.filter = def.id;
    chips.append(chip);
  }
}

function renderOptions() {
  const chooser = ui.chooser;
  const box = ui.parts.options;
  // Rebuilt only when something on it changes, so a tap is never lost while a
  // download runs in the background (B328).
  const shape = [
    chooser.loading,
    chooser.status,
    chooser.error,
    chooser.filter,
    (chooser.items || [])
      .map((option) => `${option.url}:${optionButtonState(option).label}`)
      .join("|")
  ].join("~");
  if (ui.optionsShape === shape) return;
  ui.optionsShape = shape;
  box.replaceChildren();
  if (chooser.loading || chooser.error || !(chooser.items || []).length) {
    const state = el("div", "dl-state");
    if (chooser.loading) {
      state.append(
        el("div", "dl-spinner"),
        el("div", "dl-state-text", chooser.status || "Buscando fontes…")
      );
    } else {
      state.append(
        el(
          "div",
          "dl-state-text",
          chooser.error ||
            "Nenhum download disponível. Tente de novo em alguns minutos ou escolha outra versão."
        )
      );
    }
    box.append(state);
    return;
  }
  const visible = chooser.items.filter((item) => {
    if (chooser.filter === "all") return true;
    if (chooser.filter === "pt-br") return item.isPtBr;
    return item.quality === chooser.filter;
  });
  const apple = isAppleMobile();
  if (apple) {
    box.append(
      el(
        "div",
        "dl-tip",
        "Baixar: fica aqui com progresso, pausar e retomar. Pelo Safari: usa o download do próprio iPhone, que segue com o app fechado e vai direto para Arquivos. Se o vídeo abrir em vez de baixar, toque e segure o link e escolha Baixar Arquivo Vinculado."
      )
    );
  }
  visible.forEach((option, index) => {
    const state = optionButtonState(option);
    const card = el("div", `dl-opt${index === 0 && chooser.filter === "all" ? " is-first" : ""}`);
    if (option.badge) card.append(el("div", "dl-opt-badge", option.badge));
    const title = el("div", "dl-opt-title", option.label);
    card.append(title);
    if (option.filename) card.append(el("div", "dl-opt-file", option.filename));
    if (apple && /\.mkv$/i.test(option.filename || "")) {
      card.append(
        el("div", "dl-opt-warn", "MKV: no iPhone/iPad só abre em app como o VLC. Prefira MP4.")
      );
    }
    const button = el("button", `dl-opt-btn${state.done ? " is-done" : ""}`, state.label);
    button.type = "button";
    button.disabled = state.disabled;
    button.dataset.index = String(chooser.items.indexOf(option));
    if (state.resume) button.dataset.resume = state.resume;
    card.append(button);
    if (apple && option.url && !state.done) {
      const safari = el("a", "dl-opt-alt", "Baixar pelo Safari (segue com o app fechado) ↗");
      safari.href = option.url;
      safari.target = "_blank";
      safari.rel = "noopener noreferrer";
      if (option.filename) safari.download = option.filename;
      card.append(safari);
    }
    box.append(card);
  });
}

function pick(option, resumeId) {
  const manager = getDownloadManager();
  // Inside the tap: the only moment a phone lets the keep-alive sound start.
  getKeepAlive().ensure();
  if (resumeId) return manager.resume(resumeId);
  const chooser = ui.chooser;
  const episode =
    chooser.context?.season != null && chooser.context?.episode != null
      ? `T${chooser.context.season} E${chooser.context.episode}`
      : "";
  manager.enqueue({
    title: chooser.title || "Download",
    subtitle: [episode, option.quality, option.size].filter(Boolean).join(" · "),
    poster: chooser.poster || "",
    filename: option.filename,
    source: option.source,
    context: chooser.context || {},
    sizeBytes: option.sizeBytes || 0
  });
}

function onChooseClick(event) {
  const chip = event.target.closest?.(".dl-chip");
  if (chip) {
    ui.chooser.filter = chip.dataset.filter;
    renderChips();
    renderOptions();
    return;
  }
  const button = event.target.closest?.(".dl-opt-btn");
  if (!button || button.disabled) return;
  const option = ui.chooser.items[Number(button.dataset.index)];
  if (option) pick(option, button.dataset.resume);
}

// ---- sheet ----------------------------------------------------------------

async function renderStorage() {
  if (!ui) return;
  const text = ui.parts.storageText;
  try {
    const { quota = 0, usage = 0 } = (await navigator.storage?.estimate?.()) || {};
    if (!(quota > 0)) throw new Error("no estimate");
    if (!ui) return;
    text.replaceChildren(
      document.createTextNode(
        `Armazenamento do ${deviceName(undefined, navigator.maxTouchPoints)}: `
      ),
      el("strong", "", `${formatBytes(Math.max(0, quota - usage))} livres`)
    );
    ui.parts.storageFill.style.width = `${Math.min(100, Math.round((usage / quota) * 100))}%`;
    ui.parts.storage.hidden = false;
  } catch (_) {
    if (ui) ui.parts.storage.hidden = true;
  }
}

function setView(view) {
  if (!ui) return;
  ui.view = view;
  ui.optionsShape = "";
  ui.root.dataset.view = view;
  ui.parts.chooseView.hidden = view !== "choose";
  ui.parts.queueView.hidden = view !== "queue";
  render();
}

function render() {
  const items = getDownloadManager().list();
  renderPill(items);
  if (!ui) return;
  const parts = ui.parts;
  const count = items.length;
  parts.manage.textContent =
    ui.view === "queue"
      ? ui.chooser
        ? "← Voltar às opções"
        : ""
      : `Gerenciar downloads${count ? ` (${count})` : ""} →`;
  parts.manage.hidden = ui.view === "queue" ? !ui.chooser : false;

  if (ui.view === "choose") {
    const chooser = ui.chooser;
    parts.heading.textContent = "Downloads";
    parts.sub.textContent = chooser.loading
      ? chooser.status || "Buscando fontes…"
      : chooser.items?.length
        ? `Downloads disponíveis (${chooser.items.length})`
        : "";
    parts.context.textContent = [chooser.title, chooser.subtitle].filter(Boolean).join(" · ");
    renderOptions();
    return;
  }

  parts.heading.textContent = "Downloads";
  parts.sub.textContent = count ? `Na lista (${count})` : "";
  parts.context.textContent = "";
  const list = parts.queueList;
  const seen = new Set();
  let before = null;
  for (const item of [...items].reverse()) {
    seen.add(item.id);
    let row = ui.rows.get(item.id);
    if (!row) {
      row = buildRow(item);
      ui.rows.set(item.id, row);
    }
    patchRow(row, item);
    list.insertBefore(row.row, before);
    before = row.row;
  }
  for (const [id, row] of ui.rows) {
    if (!seen.has(id)) {
      row.row.remove();
      ui.rows.delete(id);
    }
  }
  parts.queueEmpty.hidden = count > 0;
}

function build() {
  const backdrop = el("div", "dl-backdrop");
  backdrop.setAttribute("data-native-click", "");
  const root = el("div", "dl-sheet");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Downloads");

  const grab = el("div", "dl-grab");
  const header = el("div", "dl-header");
  const titles = el("div", "dl-titles");
  const heading = el("h2", "dl-heading", "Downloads");
  const sub = el("div", "dl-subheading");
  const context = el("div", "dl-context");
  titles.append(heading, sub, context);
  const close = el("button", "dl-x", "✕");
  close.type = "button";
  close.setAttribute("aria-label", "Fechar");
  header.append(titles, close);

  const body = el("div", "dl-body");
  const chooseView = el("div", "dl-view");
  const chips = el("div", "dl-chips");
  const options = el("div", "dl-options");
  chooseView.append(chips, options);
  const queueView = el("div", "dl-view");
  queueView.hidden = true;
  const note = el(
    "div",
    "dl-note",
    "Deixe esta página aberta enquanto baixa. Se a conexão cair, o download continua de onde parou."
  );
  const queueList = el("div", "dl-list");
  const queueEmpty = el(
    "div",
    "dl-empty",
    "Nenhum download ainda. Toque em Baixar num filme ou episódio."
  );
  queueView.append(note, queueList, queueEmpty);
  body.append(chooseView, queueView);

  const foot = el("div", "dl-foot");
  const storage = el("div", "dl-storage");
  storage.hidden = true;
  const storageText = el("div", "dl-storage-text");
  const storageBar = el("div", "dl-storage-bar");
  const storageFill = el("div", "dl-storage-fill");
  storageBar.append(storageFill);
  storage.append(storageText, storageBar);
  const manage = el("button", "dl-manage");
  manage.type = "button";
  const background = el("label", "dl-bg");
  background.hidden = !isMobileDevice();
  const toggle = el("input", "dl-bg-input");
  toggle.type = "checkbox";
  toggle.checked = getKeepAlive().enabled();
  const toggleText = el("span", "dl-bg-text");
  toggleText.append(
    el("strong", "", "Continuar com o app minimizado"),
    el(
      "span",
      "dl-bg-hint",
      "Um som mudo impede o celular de pausar. Pode pausar músicas de outros apps."
    )
  );
  background.append(toggle, toggleText);
  toggle.addEventListener("change", () => {
    getKeepAlive().setEnabled(toggle.checked);
    if (toggle.checked && getDownloadManager().hasWork()) getKeepAlive().ensure();
  });
  foot.append(storage, background, manage);

  root.append(grab, header, body, foot);
  backdrop.append(root);

  chooseView.addEventListener("click", onChooseClick);
  queueView.addEventListener("click", onQueueClick);
  close.addEventListener("click", closeDownloadsPanel);
  manage.addEventListener("click", () => setView(ui.view === "queue" ? "choose" : "queue"));
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) closeDownloadsPanel();
  });
  return {
    backdrop,
    root,
    chooser: null,
    view: "queue",
    rows: new Map(),
    parts: {
      heading,
      sub,
      context,
      chips,
      options,
      chooseView,
      queueView,
      queueList,
      queueEmpty,
      storage,
      storageText,
      storageFill,
      manage
    }
  };
}

function onKey(event) {
  if (event.key === "Escape") closeDownloadsPanel();
}

function mount() {
  if (ui) return;
  ui = build();
  document.body.appendChild(ui.backdrop);
  document.addEventListener("keydown", onKey);
  requestAnimationFrame(() => ui?.backdrop.classList.add("is-open"));
  void renderStorage();
}

// The queue, with progress.
export function openDownloadsPanel() {
  mount();
  if (ui.chooser && ui.view === "choose") return;
  setView("queue");
}

// What can be downloaded for a title. `load` returns
// { items } and can report progress through setStatus.
export function openDownloadChooser({
  title = "",
  subtitle = "",
  poster = "",
  context = {},
  load
}) {
  mount();
  ui.chooser?.controller?.abort();
  const controller = new AbortController();
  const chooser = {
    title,
    subtitle,
    poster,
    context,
    items: [],
    filter: "all",
    loading: true,
    status: "Buscando fontes…",
    error: "",
    controller
  };
  ui.chooser = chooser;
  ui.optionsShape = "";
  setView("choose");
  renderChips();
  const setStatus = (status) => {
    if (ui?.chooser !== chooser) return;
    chooser.status = status;
    render();
  };
  void (async () => {
    try {
      const result = await load({ signal: controller.signal, setStatus });
      if (ui?.chooser !== chooser) return;
      chooser.items = result?.items || [];
      if (!chooser.items.length && result?.sawUnsupportedHls) {
        chooser.error =
          "Esta fonte só tem streaming (HLS) e não dá para baixar. Tente outra versão.";
      }
    } catch (_) {
      if (ui?.chooser !== chooser) return;
      chooser.error = "Não consegui buscar os downloads. Tente de novo.";
    }
    if (ui?.chooser !== chooser) return;
    chooser.loading = false;
    renderChips();
    render();
  })();
}

export function closeDownloadsPanel() {
  if (!ui) return;
  ui.chooser?.controller?.abort();
  const closing = ui;
  ui = null;
  document.removeEventListener("keydown", onKey);
  closing.backdrop.classList.remove("is-open");
  setTimeout(() => closing.backdrop.remove(), 220);
}

function renderPill(items) {
  if (!pill) return;
  const running = items.find((item) => ["preparing", "downloading"].includes(item.status));
  pill.hidden = items.length === 0;
  if (!items.length) return;
  let label = "Downloads";
  if (running) label = `Baixando ${describeItem(running).percent}%`;
  else if (items.some((item) => item.status === "done")) label = "Pronto para salvar";
  pill.querySelector(".dl-pill-text").textContent = label;
  pill.querySelector(".dl-pill-fill").style.width = running
    ? `${describeItem(running).percent}%`
    : "0%";
}

export function installDownloadsPill() {
  if (pill) return;
  pill = el("button", "dl-pill");
  pill.type = "button";
  pill.hidden = true;
  pill.setAttribute("data-native-click", "");
  pill.setAttribute("aria-label", "Abrir downloads");
  pill.append(el("span", "dl-pill-icon", "⇩"), el("span", "dl-pill-text", "Downloads"));
  const bar = el("span", "dl-pill-bar");
  bar.append(el("span", "dl-pill-fill"));
  pill.append(bar);
  pill.addEventListener("click", () => {
    if (getDownloadManager().hasWork()) getKeepAlive().ensure();
    if (ui) closeDownloadsPanel();
    else openDownloadsPanel();
  });
  document.body.appendChild(pill);
  unsubscribe?.();
  unsubscribe = getDownloadManager().subscribe(render);
}
