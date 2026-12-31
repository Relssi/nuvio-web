// The downloads sheet (website): a side panel on wide screens and a bottom
// sheet on phones. It lists what can be downloaded for a title (choose view)
// and the queue with progress (queue view). When the queue is not empty,
// "Downloads" joins the navigation bar (B353); on a page without the bar a small
// pill shows only while something is downloading.
import {
  autoCleanEnabled,
  getDownloadManager,
  getKeepAlive,
  linkToSave,
  listWatchedDownloads,
  markInUse,
  setAutoClean,
  sweepWatched
} from "../../core/downloads/downloadsService.js";
import {
  DOWNLOAD_QUALITIES,
  matchesSeasonDownload,
  seasonEpisodes,
  srtToVtt,
  subtitleNameFor
} from "../../core/downloads/downloadExtras.js";
import { readOpfsFile, requestStoragePersistence } from "../../core/downloads/opfsSink.js";
import { downloadFilename } from "../../core/downloads/downloadFile.js";
import {
  canShareFile,
  downloadFile,
  isInstalledApp,
  refusesDownload,
  safariAddress,
  shareFile,
  vlcAddress
} from "../../core/downloads/saveToDevice.js";
import {
  canSendToDrive,
  describeSend,
  getDriveSender,
  isSending
} from "../../core/downloads/driveSend.js";
import { logProblem } from "../../core/diagnostics/problemLog.js";
import { makeDownloadZip } from "../../core/downloads/exportZip.js";
import {
  SORTS,
  applyFilters,
  filterGroups,
  streamTags
} from "../screens/player/playerStreamFilters.js";
import { isAppleMobile, isMobileDevice } from "../../core/downloads/backgroundKeepAlive.js";
import { itemKey } from "../../core/downloads/downloadQueueStore.js";
import { formatBytes, formatDuration, formatSpeed } from "../../core/downloads/transferStats.js";

const CHECK = "✓";

let ui = null;
let drive = { enabled: false, connected: false };
let pill = null;
let unsubscribe = null;
let preparedZip = null;
let zipPreparing = false;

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
      return { text: item.note || "Preparando o link…", percent };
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
        text: withCaptions(`Disponível offline · ${formatBytes(item.total)}`, item),
        percent: 100
      };
    case "saved":
      return {
        text: withCaptions(
          item.storedLocally === false
            ? "Enviado ao navegador"
            : "Disponível offline · Salvo no aparelho",
          item
        ),
        percent: 100
      };
    case "native":
      return {
        text: refusesDownload(item.source, item.nativeUrl)
          ? "Esta fonte bloqueia downloads (FenixShield). Escolha outra fonte para baixar."
          : isAppleMobile()
            ? "Esta fonte não baixa pelo app. Use o VLC (grátis). No Safari, se o vídeo abrir, toque em Compartilhar e em Salvar em Arquivos."
            : "Este servidor não deixa baixar pelo app. Baixe pelo navegador:",
        percent: 0
      };
    default:
      return { text: "", percent };
  }
}

function withCaptions(text, item) {
  const state = item.captions?.state;
  if (state === "ready") return `${text} · Legenda em português ✓`;
  if (state === "loading") return `${text} · Buscando legenda…`;
  if (state === "none") return `${text} · Sem legenda em português`;
  return text;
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
      if (item.storedLocally === false) return [{ id: "cancel", label: "Remover" }];
      return [
        { id: "watch", label: "▶ Assistir", primary: true },
        { id: "save", label: item.status === "done" ? "Salvar no aparelho" : "Salvar de novo" },
        ...(item.captions?.state === "ready" ? [{ id: "captions", label: "Salvar legenda" }] : []),
        item.hidden
          ? { id: "unhide", label: "Voltar para a lista" }
          : { id: "hide", label: "Tirar da lista" },
        { id: "free", label: "Apagar vídeo", danger: true }
      ];
    case "native":
      if (refusesDownload(item.source, item.nativeUrl)) return [{ id: "cancel", label: "Remover" }];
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
  parts.sub.textContent = [item.subtitle, downloadFilename(item), item.switchNote]
    .filter(Boolean)
    .join(" · ");
  parts.fill.style.width = `${percent}%`;
  parts.row.dataset.status = item.status;
  parts.status.textContent = text;
  // Buttons are rebuilt only when the state changes, so a tap is never lost.
  const shape = `${item.status}|${item.nativeUrl || ""}|${item.captions?.state || ""}|${item.hidden ? 1 : 0}`;
  if (parts.shape === shape) return;
  parts.shape = shape;
  parts.buttons.replaceChildren();
  for (const action of actionsFor(item)) {
    if (action.id === "native") {
      const link = el("a", "dl-btn dl-btn-primary", action.label);
      link.href = safariAddress(item.nativeUrl || "#");
      if (/^https?:/i.test(link.href)) link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.download = downloadFilename(item);
      link.dataset.action = "native";
      parts.buttons.append(link);
      if (isAppleMobile())
        parts.buttons.append(...otherWays(item.nativeUrl, downloadFilename(item), item, "dl-btn"));
      continue;
    }
    const button = el(
      "button",
      `dl-btn${action.primary ? " dl-btn-primary" : ""}${action.danger ? " dl-btn-danger" : ""}`,
      action.label
    );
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

function noteSave(how, item, error = "") {
  logProblem(
    "Salvar no aparelho",
    [
      how,
      item.title,
      formatBytes(item.total || 0),
      isInstalledApp() ? "app instalado" : "navegador",
      error && `${error.name || ""} ${error.message || error}`.trim()
    ]
      .filter(Boolean)
      .join(" · ")
  );
}

async function saveToDevice(item) {
  const manager = getDownloadManager();
  const file = manager.fileFor(item.id);
  if (!file) return;
  if (!isAppleMobile()) {
    downloadFile(file, file.name || downloadFilename(item));
    return manager.markSaved(item.id);
  }
  // iPhone and iPad (B400): the regular download only blinks in the installed
  // app. A small file goes through the share sheet, a film through Safari.
  if (!canShareFile(file)) return showSaveHelp(item);
  try {
    if (await shareFile(file)) manager.markSaved(item.id);
  } catch (error) {
    noteSave("compartilhar falhou", item, error);
    showSaveHelp(item);
  }
}

// The ways out when Safari plays the video instead of downloading it: VLC
// downloads it, and the address can be pasted in another app (B401, B403).
function otherWays(url, name, item, className) {
  const vlc = el("a", className, "Baixar no VLC ↗");
  vlc.href = vlcAddress(url, name);
  vlc.rel = "noopener noreferrer";
  vlc.addEventListener("click", () => noteSave("aberto no VLC", item));
  const copy = el("button", className, "Copiar link");
  copy.type = "button";
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(url);
      copy.textContent = "Link copiado ✓";
    } catch (error) {
      copy.textContent = "Não deu para copiar";
      noteSave("copiar link falhou", item, error);
    }
  });
  return [vlc, copy];
}

function showSaveHelp(item) {
  const row = ui?.rows.get(item.id)?.row;
  if (!row) return;
  const open = row.querySelector(".dl-save-help");
  if (open) return open.remove();
  const device = deviceName(navigator.userAgent, navigator.maxTouchPoints);
  const box = el("div", "dl-save-help");
  const buttons = el("div", "dl-actions");
  buttons.append(el("div", "", "Preparando o link…"));
  box.append(
    el(
      "div",
      "",
      `Um arquivo grande não sai direto do app no ${device}. Escolha quem baixa o vídeo de novo: precisa de internet e de mais ${formatBytes(item.total || 0)} livres.`
    ),
    buttons,
    el(
      "div",
      "",
      "Safari: confirme em Baixar; se o vídeo abrir, toque em Compartilhar e em Salvar em Arquivos. VLC: precisa do app VLC (grátis) e toca qualquer formato. Copiar link: cole no Safari ou em outro app."
    )
  );
  row.append(box);
  void linkToSave(item).then((url) => {
    if (!url) {
      noteSave("sem link", item);
      buttons.replaceChildren(
        el(
          "div",
          "",
          "Não consegui um link que funcione nesta internet. Desligue a VPN, se usar, e tente de novo, ou baixe outra fonte."
        )
      );
      return;
    }
    const link = (label, href, how) => {
      const anchor = el("a", "dl-btn", label);
      anchor.href = href;
      // Another app opens by itself; a new window would stay behind, blank.
      if (/^https?:/i.test(href)) anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.addEventListener("click", () => noteSave(how, item));
      return anchor;
    };
    const safari = link("Baixar pelo Safari ↗", safariAddress(url), "aberto no Safari");
    safari.classList.add("dl-btn-primary");
    const name = getDownloadManager().fileFor(item.id)?.name || downloadFilename(item);
    buttons.replaceChildren(safari, ...otherWays(url, name, item, "dl-btn"));
  });
}

async function saveCaptions(item) {
  try {
    const file = await readOpfsFile(item.captions.fileId);
    const name = subtitleNameFor(
      getDownloadManager().fileFor(item.id)?.name || downloadFilename(item)
    );
    // Plain text: Safari does not share a type it does not know.
    const type = isAppleMobile() ? "text/plain" : "application/x-subrip";
    const named = new File([file], name, { type });
    if (canShareFile(named)) {
      await shareFile(named).catch((error) => noteSave("legenda", item, error));
      return;
    }
    downloadFile(named, name);
  } catch (_) {
    getDownloadManager().update(item.id, { captions: { state: "none" } });
  }
}

// ---- watching a download inside the app (B329) ----------------------------

let watching = null;

function closeWatch() {
  if (!watching) return;
  const { overlay, video, urls, item, savePosition } = watching;
  savePosition();
  watching = null;
  markInUse(item.id, false);
  video.pause();
  video.removeAttribute("src");
  video.load();
  overlay.remove();
  urls.forEach((url) => URL.revokeObjectURL(url));
  document.removeEventListener("keydown", onWatchKey, true);
  if (getDownloadManager().hasWork()) getKeepAlive().resumeAfterPlayer();
  void refreshWatched();
}

function onWatchKey(event) {
  if (event.key !== "Escape") return;
  event.stopPropagation();
  closeWatch();
}

async function watchDownload(item) {
  const manager = getDownloadManager();
  const file = manager.fileFor(item.id) || (await manager.loadFile(item.id));
  if (!file) return;
  closeWatch();
  stopPreview();
  const overlay = el("div", "dl-watch");
  overlay.setAttribute("data-native-click", "");
  const bar = el("div", "dl-watch-bar");
  bar.append(el("div", "dl-watch-title", [item.title, item.subtitle].filter(Boolean).join(" · ")));
  const close = el("button", "dl-x", "✕");
  close.type = "button";
  close.setAttribute("aria-label", "Fechar");
  bar.append(close);
  const video = document.createElement("video");
  video.className = "dl-watch-video";
  video.controls = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  const note = el("div", "dl-watch-note");
  note.hidden = true;
  overlay.append(bar, video, note);
  const url = URL.createObjectURL(file);
  video.src = url;
  let lastSaved = 0;
  const savePosition = () => {
    const current = manager.get(item.id);
    if (!current || !(video.duration > 0)) return;
    const fields = { position: Math.floor(video.currentTime) };
    if (!current.watchedAt && video.currentTime / video.duration >= 0.9)
      fields.watchedAt = Date.now();
    manager.update(item.id, fields);
  };
  watching = { overlay, video, urls: [url], item, savePosition };
  markInUse(item.id, true);
  video.addEventListener("loadedmetadata", () => {
    const at = Number(item.position) || 0;
    if (at > 30 && at < video.duration * 0.95) video.currentTime = at;
  });
  video.addEventListener("timeupdate", () => {
    if (Date.now() - lastSaved < 5000) return;
    lastSaved = Date.now();
    savePosition();
  });
  video.addEventListener("pause", savePosition);
  video.addEventListener("error", () => {
    note.hidden = false;
    note.textContent =
      "Este aparelho não toca este formato aqui (comum com MKV no iPhone). Toque em Salvar no aparelho e abra no VLC.";
  });
  close.addEventListener("click", closeWatch);
  document.addEventListener("keydown", onWatchKey, true);
  document.body.appendChild(overlay);
  void video.play().catch(() => {});
  if (item.captions?.state === "ready") {
    try {
      const text = await (await readOpfsFile(item.captions.fileId)).text();
      if (watching?.video !== video) return;
      const trackUrl = URL.createObjectURL(new Blob([srtToVtt(text)], { type: "text/vtt" }));
      watching.urls.push(trackUrl);
      const track = document.createElement("track");
      track.kind = "subtitles";
      track.srclang = "pt";
      track.label = item.captions.label || "Português";
      track.src = trackUrl;
      track.default = true;
      video.append(track);
      track.track.mode = "showing";
    } catch (_) {}
  }
}

// ---- "already watched" ------------------------------------------------------

async function refreshWatched() {
  if (!ui || ui.view !== "queue") return;
  const watched = await listWatchedDownloads();
  if (!ui) return;
  const bytes = watched.reduce((sum, item) => sum + (item.total || 0), 0);
  const button = ui.parts.cleanButton;
  button.hidden = !watched.length;
  button.textContent = `Apagar os já assistidos (${watched.length} · ${formatBytes(bytes)})`;
}

async function cleanWatched() {
  const watched = await listWatchedDownloads();
  if (!watched.length) return;
  if (!confirm(`Apagar ${watched.length} download(s) que você já assistiu?`)) return;
  await sweepWatched({ force: true });
  void refreshWatched();
}

// Finished downloads can leave the list without losing the file (B398).
const isFinished = (item) => ["done", "saved"].includes(item.status);
const isListed = (item) => !item.hidden || !isFinished(item) || Boolean(ui?.showHidden);

const deletable = () =>
  getDownloadManager()
    .list()
    .filter((item) => isFinished(item) && item.storedLocally !== false && isListed(item));

// Deletes the videos kept in the app, always after a confirmation (B399).
function deleteVideos(items) {
  if (!items.length) return;
  const size = formatBytes(items.reduce((sum, item) => sum + (item.total || 0), 0));
  const what =
    items.length === 1 ? `"${items[0].title}" (${size})` : `${items.length} vídeos (${size})`;
  if (
    !confirm(
      `Apagar ${what} do app? Não dá para desfazer. O que você salvou em Arquivos continua lá.`
    )
  )
    return;
  // A ZIP that was prepared reads the files being deleted.
  if (preparedZip) {
    URL.revokeObjectURL(preparedZip.url);
    preparedZip = null;
    if (ui) ui.parts.saveAll.dataset.action = "save-all";
  }
  for (const item of items) getDownloadManager().removeCopy(item.id);
  setTimeout(() => void renderStorage(), 800);
}

async function saveAll() {
  if (zipPreparing) return;
  const manager = getDownloadManager();
  if (preparedZip) {
    const anchor = document.createElement("a");
    anchor.href = preparedZip.url;
    anchor.download = "Downloads Vip's Club.zip";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    ui.parts.saveAll.textContent = "ZIP enviado. Toque aqui após salvar para liberar espaço";
    ui.parts.saveAll.dataset.action = "finish-zip";
    return;
  }
  const items = manager
    .list()
    .filter((item) => isFinished(item) && item.storedLocally !== false && isListed(item));
  if (!items.length) return;
  zipPreparing = true;
  ui.parts.saveAll.disabled = true;
  try {
    const files = [];
    for (const item of items) {
      const file = manager.fileFor(item.id) || (await manager.loadFile(item.id));
      if (!file) throw new Error("Um dos arquivos não está disponível");
      files.push(file);
      if (item.captions?.state === "ready" && item.captions.fileId) {
        const caption = await readOpfsFile(item.captions.fileId);
        files.push(new File([caption], subtitleNameFor(file.name)));
      }
    }
    const zip = await makeDownloadZip(files, (done, total) => {
      if (ui) ui.parts.saveAll.textContent = `Preparando ZIP (${done}/${total})…`;
    });
    preparedZip = { url: URL.createObjectURL(zip), ids: items.map((item) => item.id) };
    if (ui) ui.parts.saveAll.textContent = "Salvar ZIP no aparelho";
  } catch (_) {
    if (ui) ui.parts.saveAll.textContent = "Não foi possível preparar o ZIP. Tentar novamente";
  } finally {
    zipPreparing = false;
    if (ui) ui.parts.saveAll.disabled = false;
  }
}

function onQueueClick(event) {
  const button = event.target.closest?.("[data-action]");
  const row = event.target.closest?.(".dl-row");
  if (button?.dataset.action === "clean") return void cleanWatched();
  if (button?.dataset.action === "save-all") return void saveAll();
  if (button?.dataset.action === "finish-zip") {
    if (!confirm("O ZIP já terminou de salvar em Arquivos? Confirme para apagar as cópias do app."))
      return;
    for (const id of preparedZip?.ids || []) getDownloadManager().removeCopy(id);
    if (preparedZip) URL.revokeObjectURL(preparedZip.url);
    preparedZip = null;
    button.dataset.action = "save-all";
    render();
    return;
  }
  if (button?.dataset.action === "hide-all") {
    const downloads = getDownloadManager();
    const ids = downloads
      .list()
      .filter((item) => isFinished(item) && !item.hidden)
      .map((item) => item.id);
    ui.showHidden = false;
    return downloads.setHidden(ids, true);
  }
  if (button?.dataset.action === "delete-all")
    return void (zipPreparing || deleteVideos(deletable()));
  if (button?.dataset.action === "show-hidden") {
    ui.showHidden = !ui.showHidden;
    return render();
  }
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
  else if (action === "save") void saveToDevice(item);
  else if (action === "hide") manager.setHidden([item.id], true);
  else if (action === "unhide") manager.setHidden([item.id], false);
  else if (action === "watch") void watchDownload(item);
  else if (action === "captions") void saveCaptions(item);
  else if (action === "native") manager.markSaved(item.id);
  else if (action === "free" && !zipPreparing) deleteVideos([item]);
}

// ---- choose view ----------------------------------------------------------

// ---- trying a version before downloading (B329) ----------------------------

function pauseOtherVideos(except) {
  for (const media of document.querySelectorAll("video")) {
    if (media !== except && !media.paused) media.pause();
  }
}

function stopPreview() {
  const preview = ui?.preview;
  if (!preview) return;
  ui.preview = null;
  preview.video.pause();
  preview.video.removeAttribute("src");
  preview.video.load();
  preview.node.remove();
  if (getDownloadManager().hasWork()) getKeepAlive().resumeAfterPlayer();
}

function describePreview(video) {
  const parts = [];
  if (video.videoWidth) parts.push(`${video.videoWidth}×${video.videoHeight}`);
  if (video.duration > 0 && Number.isFinite(video.duration))
    parts.push(`duração ${formatDuration(Math.round(video.duration))}`);
  return parts.join(" · ");
}

function startPreview(option) {
  stopPreview();
  const node = el("div", "dl-preview");
  const video = document.createElement("video");
  video.className = "dl-preview-video";
  video.controls = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.preload = "auto";
  const info = el("div", "dl-preview-info", "Carregando o vídeo…");
  node.append(video, info);
  ui.preview = { url: option.url, node, video, info };
  const say = (text, bad = false) => {
    info.textContent = text;
    info.classList.toggle("is-bad", bad);
  };
  video.addEventListener("loadedmetadata", () => {
    say(
      `${describePreview(video)}. Confira imagem, som e idioma; arraste a barra para ver outras partes.`
    );
  });
  video.addEventListener("playing", () => {
    if (!video.videoWidth) {
      say(
        "Só o som toca aqui: este aparelho não mostra a imagem deste formato (HEVC). O arquivo pode estar bom; confira no VLC depois de baixar.",
        true
      );
    }
  });
  video.addEventListener("error", () => {
    const code = video.error?.code;
    say(
      code === 4
        ? "Este aparelho não toca este formato aqui (comum com MKV no iPhone). Não quer dizer que o arquivo tem problema."
        : "O link não respondeu. Feche o painel e abra de novo para pegar um link novo.",
      true
    );
  });
  setTimeout(() => {
    if (ui?.preview?.video === video && video.readyState < 2 && !video.error)
      say(
        "Está demorando para carregar. Pode ser a conexão, ou o arquivo está lento no TorBox.",
        true
      );
  }, 20000);
  video.src = option.url;
  pauseOtherVideos(video);
  void video.play().catch(() => {});
}

function seasonState() {
  const chooser = ui.chooser;
  const season = chooser.season;
  if (!season || (!chooser.seasonOnly && !chooser.items?.length)) return null;
  const episodes = seasonEpisodes(season.episodes, season.number);
  if (!episodes.length || (!chooser.seasonOnly && episodes.length < 2)) return null;
  const downloads = getDownloadManager().list();
  const plan = seasonPreference();
  const queued = episodes.filter((episode) =>
    downloads.some((item) => matchesSeasonDownload(item, episode.id, plan))
  ).length;
  return { episodes, queued, number: season.number };
}

function seasonPreference() {
  const { filter, seasonQuality } = ui.chooser;
  const quality = seasonQuality || (DOWNLOAD_QUALITIES.includes(filter) ? filter : null);
  return {
    ptBr: filter === "pt-br",
    quality,
    strictQuality: Boolean(quality)
  };
}

function pickSeason() {
  const state = seasonState();
  if (!state) return;
  const chooser = ui.chooser;
  const plan = seasonPreference();
  if (!plan.quality) return;
  void requestStoragePersistence();
  getKeepAlive().ensure();
  const manager = getDownloadManager();
  for (const episode of state.episodes) {
    manager.enqueue({
      title: chooser.title || "Download",
      subtitle: [`T${episode.season} E${episode.episode}`, episode.title, plan.quality]
        .filter(Boolean)
        .join(" · "),
      poster: chooser.poster || "",
      context: { season: episode.season, episode: episode.episode },
      media: {
        ...(chooser.media || {}),
        videoId: episode.id,
        episodeTitle: episode.title || ""
      },
      plan
    });
  }
  if (chooser.seasonOnly) setView("queue");
}

function renderSeasonCard(box) {
  const state = seasonState();
  if (!state) return "";
  const plan = seasonPreference();
  const card = el("div", "dl-season");
  card.append(el("div", "dl-opt-title", `Temporada ${state.number} inteira`));
  card.append(
    el(
      "div",
      "dl-opt-file",
      `${state.episodes.length} episódios disponíveis. Escolha a qualidade para todos. Se faltar uma versão, o episódio ficará pendente na fila. `
    )
  );
  const qualities = el("div", "dl-season-qualities");
  for (const quality of DOWNLOAD_QUALITIES) {
    const chip = el("button", `dl-chip${plan.quality === quality ? " is-on" : ""}`, quality);
    chip.type = "button";
    chip.dataset.seasonQuality = quality;
    chip.setAttribute("aria-pressed", String(plan.quality === quality));
    qualities.append(chip);
  }
  card.append(qualities);
  const all = Boolean(plan.quality) && state.queued >= state.episodes.length;
  const button = el(
    "button",
    `dl-opt-btn dl-season-btn${all ? " is-done" : ""}`,
    all
      ? `${CHECK} Temporada na lista de downloads`
      : !plan.quality
        ? "Escolha a qualidade"
        : state.queued
          ? `Baixar os outros ${state.episodes.length - state.queued} episódios`
          : `Baixar ${state.episodes.length} episódios em ${plan.quality}`
  );
  button.type = "button";
  button.disabled = all || !plan.quality;
  card.append(button);
  box.append(card);
  return `${state.queued}/${state.episodes.length}`;
}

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
  const quick = el("div", "dl-chip-row");
  chips.append(quick);
  const defs = [{ id: "all", label: "Todos" }];
  for (const quality of DOWNLOAD_QUALITIES) {
    if (items.some((item) => item.quality === quality)) defs.push({ id: quality, label: quality });
  }
  if (items.some((item) => item.isPtBr)) defs.push({ id: "pt-br", label: "PT-BR" });
  for (const def of defs) {
    const chip = el("button", `dl-chip${chooser.filter === def.id ? " is-on" : ""}`, def.label);
    chip.type = "button";
    chip.dataset.filter = def.id;
    quick.append(chip);
  }
  const rows = items.map((item) => ({ source: item.source, item }));
  const filters = chooser.detailFilters || {};
  // The other filters open on demand, so the list is not pushed off the screen.
  const more = el("details", "dl-more");
  more.open = Boolean(chooser.filtersOpen);
  more.addEventListener("toggle", () => {
    chooser.filtersOpen = more.open;
  });
  const chosen = Object.values(filters).filter(Boolean).length;
  more.append(
    el("summary", "dl-more-title", `Mais filtros e ordem${chosen ? ` (${chosen})` : ""}`)
  );
  for (const group of [
    ...filterGroups(rows, filters),
    {
      id: "sort",
      label: "Ordem",
      options: SORTS.map((sort) => ({ value: sort.id, label: sort.label }))
    }
  ]) {
    const line = el("div", "dl-filter-group");
    line.append(el("span", "dl-filter-label", group.label));
    const options =
      group.id === "sort" ? group.options : [{ value: "", label: "Todos" }, ...group.options];
    for (const option of options) {
      const button = el(
        "button",
        `dl-chip${(filters[group.id] || "") === option.value ? " is-on" : ""}`,
        option.label
      );
      button.type = "button";
      button.dataset.detailFilter = group.id;
      button.dataset.detailValue = option.value;
      button.setAttribute("aria-pressed", String((filters[group.id] || "") === option.value));
      line.append(button);
    }
    more.append(line);
  }
  if (items.length) chips.append(more);
  quick.hidden = defs.length < 3;
  chips.hidden = !items.length;
}

// "Mandar pro Drive" (docs/GOOGLE-DRIVE.md): TorBox uploads the file by itself.
const driveKey = (option) => itemKey(option.source, ui.chooser.context || {});

function driveButton(option) {
  if (!drive.enabled || !canSendToDrive(option.source)) return null;
  const sender = getDriveSender();
  const key = driveKey(option);
  const send = sender.find(key);
  const box = el("div", "dl-drive");
  const busy = sender.isStarting(key);
  const label = busy
    ? "Falando com o TorBox…"
    : isSending(send)
      ? "Enviando pro Drive…"
      : !drive.connected
        ? "Conectar meu Google Drive"
        : send?.status === "completed"
          ? "Mandar pro Drive de novo"
          : "Mandar pro Drive";
  const button = el("button", "dl-opt-btn dl-drive-btn", label);
  button.type = "button";
  button.disabled = busy || isSending(send);
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    if (!drive.connected) return void location.assign("/api/drive/connect");
    void sendToDrive(option, key);
  });
  box.append(button);
  const note = ui.chooser.driveErrors?.[key] || (send && !busy ? describeSend(send) : "");
  if (note) box.append(el("div", "dl-opt-file", note));
  return box;
}

async function sendToDrive(option, key) {
  const chooser = ui.chooser;
  chooser.driveErrors ||= {};
  delete chooser.driveErrors[key];
  const context = chooser.context || {};
  const episode = context.season != null ? `T${context.season} E${context.episode}` : "";
  const sending = getDriveSender().send({
    key,
    source: option.source,
    context,
    title: chooser.title || "Vídeo",
    detail: [episode, option.quality, option.size].filter(Boolean).join(" · ")
  });
  redrawDrive();
  try {
    await sending;
  } catch (error) {
    chooser.driveErrors[key] = error.message;
    drive = await getDriveSender().status();
  }
  redrawDrive();
}

// A progress step does not rebuild the list while a source is being tested.
function driveShape() {
  const sends = getDriveSender()
    .list()
    .map(
      (send) => `${send.key}:${send.status}:${ui.preview ? "" : Math.floor(send.progress * 100)}`
    );
  return `${drive.enabled}:${drive.connected}:${sends.join(",")}`;
}

async function refreshDrive() {
  drive = await getDriveSender().status();
  if (ui) render();
}

function redrawDrive() {
  if (!ui) return;
  ui.optionsShape = "";
  render();
}

function renderDriveSends() {
  const box = ui.parts.driveList;
  const sends = getDriveSender().list();
  box.hidden = !sends.length;
  box.replaceChildren(
    ...sends.map((send) => {
      const row = el("div", "dl-row");
      row.dataset.status = send.status;
      const bar = el("div", "dl-bar");
      const fill = el("div", "dl-bar-fill");
      fill.style.width = `${send.status === "completed" ? 100 : Math.floor(send.progress * 100)}%`;
      bar.append(fill);
      const actions = el("div", "dl-actions");
      if (/^https:\/\/(drive|docs)\.google\.com\//i.test(send.url || "")) {
        const open = el("a", "dl-btn dl-btn-primary", "Abrir no Drive ↗");
        open.href = send.url;
        open.target = "_blank";
        open.rel = "noopener noreferrer";
        actions.append(open);
      }
      if (!isSending(send)) {
        const forget = el("button", "dl-btn", "Tirar da lista");
        forget.type = "button";
        forget.addEventListener("click", (event) => {
          event.stopPropagation();
          getDriveSender().forget(send.jobId);
        });
        actions.append(forget);
      }
      row.append(
        el("div", "dl-row-title", send.title),
        el("div", "dl-row-sub", ["Google Drive", send.info].filter(Boolean).join(" · ")),
        bar,
        el("div", "dl-row-status", describeSend(send)),
        actions
      );
      return row;
    })
  );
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
    JSON.stringify(chooser.detailFilters || {}),
    chooser.seasonQuality,
    (chooser.items || [])
      .map((option) => `${option.url}:${optionButtonState(option).label}`)
      .join("|"),
    ui.preview?.url || "",
    driveShape(),
    seasonState() ? `${seasonState().queued}` : ""
  ].join("~");
  if (ui.optionsShape === shape) return;
  ui.optionsShape = shape;
  box.replaceChildren();
  if (chooser.seasonOnly) {
    if (!seasonState())
      box.append(el("div", "dl-state-text", "Nenhum episódio disponível nesta temporada."));
    else renderSeasonCard(box);
    return;
  }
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
  const visible = applyFilters(
    chooser.items.map((item) => ({ source: item.source, item })),
    chooser.detailFilters || {}
  )
    .map((row) => row.item)
    .filter((item) => {
      if (chooser.filter === "all") return true;
      if (chooser.filter === "pt-br") return item.isPtBr;
      return item.quality === chooser.filter;
    });
  const apple = isAppleMobile();
  if (!visible.length) {
    box.append(el("div", "dl-state-text", "Nenhuma fonte corresponde aos filtros escolhidos."));
  }
  if (apple) {
    box.append(
      el(
        "div",
        "dl-tip",
        "Baixar: fica aqui com progresso, pausar e retomar. Pelo Safari: usa o download do próprio iPhone, que segue com o app fechado e vai direto para Arquivos. Se o vídeo abrir em vez de baixar, use Baixar no VLC (app grátis), ou toque em Compartilhar e em Salvar em Arquivos."
      )
    );
  }
  renderSeasonCard(box);
  visible.forEach((option, index) => {
    const state = optionButtonState(option);
    const card = el("div", `dl-opt${index === 0 && chooser.filter === "all" ? " is-first" : ""}`);
    if (option.badge) card.append(el("div", "dl-opt-badge", option.badge));
    const title = el("div", "dl-opt-title", option.label);
    card.append(title);
    if (option.filename) card.append(el("div", "dl-opt-file", option.filename));
    const tags = streamTags(option.source);
    card.append(
      el(
        "div",
        "dl-opt-file",
        [
          tags.addon,
          tags.quality,
          tags.language,
          option.size,
          tags.picture,
          tags.sound,
          tags.codec,
          tags.origin
        ]
          .filter(Boolean)
          .join(" · ")
      )
    );
    const details = [option.source?.name, option.source?.title, option.source?.description]
      .filter(Boolean)
      .join(" · ");
    if (details) card.append(el("div", "dl-opt-file", details));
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
    const row = el("div", "dl-opt-actions");
    const previewing = ui.preview?.url === option.url;
    const test = el(
      "button",
      `dl-opt-test${previewing ? " is-on" : ""}`,
      previewing ? "■ Fechar" : "▶ Testar"
    );
    test.type = "button";
    test.dataset.test = String(chooser.items.indexOf(option));
    test.setAttribute(
      "aria-label",
      previewing ? "Fechar o teste" : "Testar este vídeo antes de baixar"
    );
    row.append(test, button);
    card.append(row);
    // The same player is moved into the new card, so it keeps playing.
    if (previewing) card.append(ui.preview.node);
    const toDrive = driveButton(option);
    if (toDrive) card.append(toDrive);
    if (refusesDownload(option.source, option.url)) {
      card.append(
        el(
          "div",
          "dl-opt-warn",
          "Esta fonte bloqueia downloads (FenixShield). Ao tocar em Baixar, o app procura outra fonte."
        )
      );
    } else if (apple && option.url && !state.done) {
      const safari = el("a", "dl-opt-alt", "Baixar em Arquivos pelo Safari (fora do app) ↗");
      safari.href = safariAddress(option.url);
      if (/^https?:/i.test(safari.href)) safari.target = "_blank";
      safari.rel = "noopener noreferrer";
      const name = downloadFilename({ ...chooser, filename: option.filename });
      safari.download = name;
      const ways = el("div", "dl-opt-ways");
      ways.append(
        ...otherWays(
          option.url,
          name,
          { title: chooser.title, total: option.sizeBytes },
          "dl-opt-alt"
        )
      );
      card.append(safari, ways);
    }
    box.append(card);
  });
  if (ui.preview && !ui.preview.node.isConnected) stopPreview();
}

function pick(option, resumeId) {
  const manager = getDownloadManager();
  // Inside the tap: the only moment a phone lets the keep-alive sound start.
  void requestStoragePersistence();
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
    sizeBytes: option.sizeBytes || 0,
    media: chooser.media || null
  });
}

function onChooseClick(event) {
  const chip = event.target.closest?.(".dl-chip");
  if (chip) {
    if (chip.dataset.detailFilter) {
      ui.chooser.detailFilters ||= {};
      ui.chooser.detailFilters[chip.dataset.detailFilter] = chip.dataset.detailValue;
      ui.optionsShape = "";
      renderChips();
      renderOptions();
      return;
    }
    if (chip.dataset.seasonQuality) {
      ui.chooser.seasonQuality = chip.dataset.seasonQuality;
      ui.optionsShape = "";
      renderOptions();
      return;
    }
    ui.chooser.filter = chip.dataset.filter;
    ui.optionsShape = "";
    renderChips();
    renderOptions();
    return;
  }
  const test = event.target.closest?.(".dl-opt-test");
  if (test) {
    const option = ui.chooser.items[Number(test.dataset.test)];
    if (ui.preview?.url === option?.url) stopPreview();
    else if (option) startPreview(option);
    ui.optionsShape = "";
    renderOptions();
    return;
  }
  const button = event.target.closest?.(".dl-opt-btn");
  if (!button || button.disabled) return;
  if (button.classList.contains("dl-season-btn")) return pickSeason();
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
    if (isAppleMobile()) {
      // Safari tells what a site may use, not what is free on the device (B401).
      text.replaceChildren(
        document.createTextNode("Guardado no app: "),
        el("strong", "", formatBytes(usage)),
        document.createTextNode(" · Espaço livre: veja em Ajustes → Geral → Armazenamento")
      );
      ui.parts.storageFill.style.width = "0%";
      ui.parts.storage.hidden = false;
      return;
    }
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
  if (view !== "choose") stopPreview();
  ui.view = view;
  ui.optionsShape = "";
  ui.root.dataset.view = view;
  ui.parts.chooseView.hidden = view !== "choose";
  ui.parts.queueView.hidden = view !== "queue";
  render();
  void refreshWatched();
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
  const listed = items.filter(isListed);
  const hiddenCount = items.filter((item) => item.hidden && isFinished(item)).length;
  parts.sub.textContent = listed.length ? `Na lista (${listed.length})` : "";
  parts.context.textContent = "";
  renderDriveSends();
  const list = parts.queueList;
  const seen = new Set();
  let before = null;
  for (const item of [...listed].reverse()) {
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
  parts.queueEmpty.hidden = listed.length > 0 || getDriveSender().list().length > 0;
  parts.queueEmpty.textContent = hiddenCount
    ? "A lista está limpa. Os vídeos que você tirou dela continuam no aparelho."
    : "Nenhum download ainda. Toque em Baixar num filme ou episódio.";
  const toHide = items.filter((item) => isFinished(item) && !item.hidden).length;
  parts.hideAll.hidden = !toHide;
  parts.hideAll.textContent = `Tirar os baixados da lista (${toHide})`;
  const erasable = deletable();
  parts.deleteAll.hidden = !erasable.length;
  parts.deleteAll.textContent = `Apagar os vídeos baixados (${erasable.length} · ${formatBytes(
    erasable.reduce((sum, item) => sum + (item.total || 0), 0)
  )})`;
  parts.showHidden.hidden = !hiddenCount;
  parts.showHidden.textContent = ui.showHidden
    ? "Esconder os que tirei da lista"
    : `Mostrar os que tirei da lista (${hiddenCount})`;
  const ready = getDownloadManager()
    .list()
    .filter((item) => isFinished(item) && item.storedLocally !== false && isListed(item)).length;
  // The installed app on iPhone/iPad cannot hand over a file this big (B400).
  parts.saveAll.hidden = (!ready && !preparedZip) || (isAppleMobile() && isInstalledApp());
  if (!preparedZip && !zipPreparing)
    parts.saveAll.textContent = `Preparar ZIP com downloads (${ready})`;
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
  const saveAllButton = el("button", "dl-btn dl-btn-primary dl-saveall", "");
  saveAllButton.type = "button";
  saveAllButton.dataset.action = "save-all";
  saveAllButton.hidden = true;
  const queueList = el("div", "dl-list");
  const queueEmpty = el(
    "div",
    "dl-empty",
    "Nenhum download ainda. Toque em Baixar num filme ou episódio."
  );
  const clean = el("div", "dl-clean");
  const cleanLabel = el("label", "dl-bg");
  const cleanToggle = el("input", "dl-bg-input");
  cleanToggle.type = "checkbox";
  cleanToggle.checked = autoCleanEnabled();
  const cleanText = el("span", "dl-bg-text");
  cleanText.append(
    el("strong", "", "Apagar sozinho o que já assisti"),
    el(
      "span",
      "dl-bg-hint",
      "Apaga a cópia do app depois que você assiste (aqui ou no player). O que já salvou no aparelho fica."
    )
  );
  cleanLabel.append(cleanToggle, cleanText);
  cleanToggle.addEventListener("change", () => {
    setAutoClean(cleanToggle.checked);
    setTimeout(() => void refreshWatched(), 400);
  });
  const cleanButton = el("button", "dl-btn", "");
  cleanButton.type = "button";
  cleanButton.dataset.action = "clean";
  cleanButton.hidden = true;
  clean.append(cleanLabel, cleanButton);
  const offlineLibrary = el("a", "dl-btn", "Abrir downloads offline");
  offlineLibrary.href = "./offline-downloads.html";
  offlineLibrary.target = "_blank";
  offlineLibrary.rel = "noopener";
  const hideAll = el("button", "dl-btn", "");
  hideAll.type = "button";
  hideAll.dataset.action = "hide-all";
  hideAll.hidden = true;
  const showHidden = el("button", "dl-btn", "");
  showHidden.type = "button";
  showHidden.dataset.action = "show-hidden";
  showHidden.hidden = true;
  const deleteAll = el("button", "dl-btn dl-btn-danger", "");
  deleteAll.type = "button";
  deleteAll.dataset.action = "delete-all";
  deleteAll.hidden = true;
  const tools = el("div", "dl-tools");
  tools.append(offlineLibrary, saveAllButton, hideAll, showHidden, deleteAll);
  const driveList = el("div", "dl-list dl-drive-list");
  driveList.hidden = true;
  queueView.append(note, tools, driveList, queueList, queueEmpty, clean);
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
    showHidden: false,
    rows: new Map(),
    parts: {
      heading,
      sub,
      context,
      chips,
      options,
      chooseView,
      queueView,
      driveList,
      queueList,
      queueEmpty,
      storage,
      storageText,
      storageFill,
      manage,
      cleanButton,
      hideAll,
      showHidden,
      deleteAll,
      saveAll: saveAllButton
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
  void refreshDrive();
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
  media = null,
  season = null,
  seasonOnly = false,
  load
}) {
  mount();
  stopPreview();
  ui.chooser?.controller?.abort();
  const controller = new AbortController();
  const chooser = {
    title,
    subtitle,
    poster,
    context,
    media,
    season,
    seasonOnly,
    seasonQuality: null,
    items: [],
    filter: "all",
    loading: !seasonOnly,
    status: "Buscando fontes…",
    error: "",
    controller
  };
  ui.chooser = chooser;
  ui.optionsShape = "";
  setView("choose");
  renderChips();
  if (seasonOnly) return;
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
  stopPreview();
  ui.chooser?.controller?.abort();
  const closing = ui;
  ui = null;
  document.removeEventListener("keydown", onKey);
  closing.backdrop.classList.remove("is-open");
  setTimeout(() => closing.backdrop.remove(), 220);
}

const DOWNLOAD_ICON =
  '<svg class="home-nav-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>';
let queued = [];

function togglePanel() {
  if (getDownloadManager().hasWork()) getKeepAlive().ensure();
  if (ui) closeDownloadsPanel();
  else openDownloadsPanel();
}

function visibleNavList() {
  return Array.from(document.querySelectorAll(".home-sidebar .home-nav-list")).find(
    (list) => list.getClientRects().length > 0
  );
}

// Keeps the "Downloads" button inside whichever navigation bar is on screen.
function syncNavDownloads(running, percent) {
  // On the phone it is a fixed button of the bar; elsewhere only with a queue.
  const phone = document.documentElement.getAttribute("data-layout") === "mobile";
  const list = phone || queued.length ? visibleNavList() : null;
  let button = document.querySelector(".nv-nav-dl");
  if (button && button.parentElement !== list) {
    button.remove();
    button = null;
  }
  if (!list) return false;
  if (!button) {
    button = el("button", "home-nav-item nv-nav-dl");
    button.type = "button";
    button.setAttribute("data-native-click", "");
    button.innerHTML = `<span class="home-nav-icon-wrap">${DOWNLOAD_ICON}</span><span class="home-nav-label"></span>`;
    button.addEventListener("click", togglePanel);
    list.appendChild(button);
  }
  const done = !running && queued.some((item) => item.status === "done");
  const label = running ? `${percent}%` : "Downloads";
  const text = button.querySelector(".home-nav-label");
  if (text.textContent !== label) text.textContent = label;
  button.setAttribute(
    "aria-label",
    running ? `Downloads, baixando ${percent}%` : done ? "Downloads prontos" : "Abrir downloads"
  );
  return true;
}

function renderPill(items) {
  if (!pill) return;
  queued = items;
  const running = items.find((item) => ["preparing", "downloading"].includes(item.status));
  const percent = running ? describeItem(running).percent : 0;
  const inNav = syncNavDownloads(Boolean(running), percent);
  pill.hidden = inNav || !running;
  if (pill.hidden) return;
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
  pill.addEventListener("click", togglePanel);
  // Screens are built and torn down: the button follows the bar on screen.
  setInterval(() => {
    if (!document.hidden) renderPill(queued);
  }, 500);
  document.body.appendChild(pill);
  unsubscribe?.();
  const stops = [getDownloadManager().subscribe(render), getDriveSender().subscribe(render)];
  unsubscribe = () => stops.forEach((stop) => stop?.());
}
