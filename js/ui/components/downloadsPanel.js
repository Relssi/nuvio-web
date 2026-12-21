// The downloads window (website): a small "Downloads" button that appears when
// there is something in the queue, and the list it opens.
import { getDownloadManager } from "../../core/downloads/downloadsService.js";
import { formatBytes, formatDuration, formatSpeed } from "../../core/downloads/transferStats.js";

let panel = null;
let pill = null;
let rows = new Map();
let unsubscribe = null;
let objectUrls = [];

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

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

function buildRow(item) {
  const row = el("div", "dl-row");
  row.dataset.id = item.id;
  const head = el("div", "dl-head");
  const title = el("div", "dl-title");
  const sub = el("div", "dl-sub");
  head.append(title, sub);
  const bar = el("div", "dl-bar");
  const fill = el("div", "dl-bar-fill");
  bar.append(fill);
  const status = el("div", "dl-status");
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
      link.setAttribute("data-native-click", "");
      parts.buttons.append(link);
      continue;
    }
    const button = el("button", `dl-btn${action.primary ? " dl-btn-primary" : ""}`, action.label);
    button.type = "button";
    button.dataset.action = action.id;
    button.setAttribute("data-native-click", "");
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
  anchor.download = item.filename || `${item.title}.mp4`;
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

function onClick(event) {
  const button = event.target.closest?.("[data-action]");
  const row = event.target.closest?.(".dl-row");
  if (event.target.closest?.(".dl-close")) return closeDownloadsPanel();
  if (!button || !row) return;
  const manager = getDownloadManager();
  const item = manager.get(row.dataset.id);
  if (!item) return;
  const action = button.dataset.action;
  if (action === "pause") manager.pause(item.id);
  else if (action === "resume") manager.resume(item.id);
  else if (action === "cancel") manager.cancel(item.id);
  else if (action === "save") saveToDevice(item);
  else if (action === "native") manager.markSaved(item.id);
  else if (action === "free") {
    if (item.status === "done" && !confirm("Apagar este download sem salvar no aparelho?")) return;
    manager.removeCopy(item.id);
  }
}

function render() {
  const items = getDownloadManager().list();
  renderPill(items);
  if (!panel) return;
  const list = panel.querySelector(".dl-list");
  const empty = panel.querySelector(".dl-empty");
  const seen = new Set();
  let before = null;
  for (const item of [...items].reverse()) {
    seen.add(item.id);
    let parts = rows.get(item.id);
    if (!parts) {
      parts = buildRow(item);
      rows.set(item.id, parts);
    }
    patchRow(parts, item);
    list.insertBefore(parts.row, before);
    before = parts.row;
  }
  for (const [id, parts] of rows) {
    if (!seen.has(id)) {
      parts.row.remove();
      rows.delete(id);
    }
  }
  empty.hidden = items.length > 0;
}

function renderPill(items) {
  if (!pill) return;
  const running = items.filter((item) => ["preparing", "downloading"].includes(item.status));
  const waiting = items.filter((item) =>
    ["queued", "paused", "failed", "native", "done"].includes(item.status)
  );
  pill.hidden = items.length === 0;
  if (!items.length) return;
  const current = running[0];
  let label = "Downloads";
  if (current) {
    const { percent } = describeItem(current);
    label = `Baixando ${percent}%`;
  } else if (waiting.some((item) => item.status === "done")) {
    label = "Pronto para salvar";
  }
  pill.querySelector(".dl-pill-text").textContent = label;
  pill.dataset.running = current ? "1" : "0";
  pill.querySelector(".dl-pill-fill").style.width = current
    ? `${describeItem(current).percent}%`
    : "0%";
}

export function openDownloadsPanel() {
  if (panel) return;
  panel = el("div", "dl-panel");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Downloads");
  panel.setAttribute("data-native-click", "");
  const card = el("div", "dl-card");
  const top = el("div", "dl-top");
  const heading = el("div", "dl-heading", "Downloads");
  const close = el("button", "dl-close", "Fechar");
  close.type = "button";
  close.setAttribute("data-native-click", "");
  top.append(heading, close);
  const note = el(
    "div",
    "dl-note",
    "Deixe esta página aberta enquanto baixa: a tela fica ligada e, se a conexão cair, o download continua de onde parou."
  );
  const list = el("div", "dl-list");
  const empty = el(
    "div",
    "dl-empty",
    "Nenhum download ainda. Toque em Baixar num filme ou episódio."
  );
  card.append(top, note, list, empty);
  panel.append(card);
  panel.addEventListener("click", (event) => {
    if (event.target === panel) closeDownloadsPanel();
    else onClick(event);
  });
  document.body.appendChild(panel);
  rows = new Map();
  render();
}

export function closeDownloadsPanel() {
  panel?.remove();
  panel = null;
  rows = new Map();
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
  pill.addEventListener("click", () => (panel ? closeDownloadsPanel() : openDownloadsPanel()));
  document.body.appendChild(pill);
  unsubscribe?.();
  unsubscribe = getDownloadManager().subscribe(render);
}
