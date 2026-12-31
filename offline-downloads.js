import { forgetRecord, readDownloadRecords } from "./js/core/downloads/downloadQueueStore.js";
import { readOpfsFile, removeOpfsFile } from "./js/core/downloads/opfsSink.js";
import {
  downloadFilename,
  namedDownloadFile,
  subtitleNameFor,
  srtToVtt
} from "./js/core/downloads/downloadFile.js";
import {
  canShareFile,
  downloadFile,
  isAppleMobile,
  shareFile
} from "./js/core/downloads/saveToDevice.js";

export async function localDownloads(records = readDownloadRecords(), readFile = readOpfsFile) {
  const available = await Promise.all(
    records.map(async (item) => {
      if (!item.fileId || item.storedLocally === false || !["done", "saved"].includes(item.status))
        return null;
      try {
        const file = await readFile(item.fileId);
        if (!file?.size || (item.total > 0 && file.size !== item.total)) return null;
        return { item, file };
      } catch (_) {
        return null;
      }
    })
  );
  return available.filter(Boolean);
}

async function start() {
  const list = document.querySelector("#downloads");
  const status = document.querySelector("#status");
  const player = document.querySelector("#player");
  const video = player.querySelector("video");
  const error = document.querySelector("#play-error");
  let playUrls = [];
  let active = null;
  function closePlayer() {
    active = null;
    video.pause();
    video.removeAttribute("src");
    video.replaceChildren();
    video.load();
    for (const url of playUrls) URL.revokeObjectURL(url);
    playUrls = [];
    player.hidden = true;
  }
  async function save(file, name) {
    if (!isAppleMobile()) return downloadFile(file, name);
    if (canShareFile(file)) {
      try {
        return void (await shareFile(file));
      } catch (_) {}
    }
    // A film is too big for the share sheet, and Safari needs the internet (B400).
    alert(
      "Este arquivo é grande demais para sair direto do app. Com internet, abra o app, vá em Downloads e toque em Salvar no aparelho. Sem internet, use ▶ Assistir."
    );
  }
  const button = (text, action, primary = false) => {
    const el = document.createElement("button");
    el.textContent = text;
    if (primary) el.className = "primary";
    el.addEventListener("click", async () => {
      try {
        await action();
      } catch (_) {
        status.textContent = "Não foi possível abrir este arquivo local.";
      }
    });
    return el;
  };
  document.querySelector("#close-player").addEventListener("click", closePlayer);
  video.addEventListener("error", () => {
    if (active)
      error.textContent =
        "O leitor deste aparelho não suporta este vídeo. Use Salvar no aparelho para abrir com outro leitor.";
  });
  const downloads = await localDownloads();
  status.textContent = downloads.length
    ? `${downloads.length} vídeo(s) disponíveis offline`
    : "Nenhum vídeo concluído no armazenamento deste app.";
  for (const { item, file } of downloads) {
    const prepared = await namedDownloadFile(file, item);
    const name = prepared.name || downloadFilename(item);
    const card = document.createElement("article");
    const title = document.createElement("h2");
    title.textContent = name;
    const detail = document.createElement("p");
    detail.textContent = `${(file.size / 1048576).toFixed(1)} MB`;
    const actions = document.createElement("div");
    actions.className = "actions";
    const caption = item.captions?.state === "ready" && item.captions.fileId;
    actions.append(
      button(
        "▶ Assistir",
        async () => {
          closePlayer();
          active = item.id;
          const named = prepared;
          if (active !== item.id) return;
          const url = URL.createObjectURL(named);
          playUrls.push(url);
          document.querySelector("#playing").textContent = named.name;
          error.textContent = "";
          player.hidden = false;
          video.src = url;
          if (caption) {
            try {
              const text = await (await readOpfsFile(caption)).text();
              if (active !== item.id) return;
              const track = document.createElement("track");
              track.kind = "subtitles";
              track.label = "Português";
              track.srclang = "pt-BR";
              track.default = true;
              track.src = URL.createObjectURL(new Blob([srtToVtt(text)], { type: "text/vtt" }));
              playUrls.push(track.src);
              video.append(track);
            } catch (_) {}
          }
          if (active !== item.id) return;
          player.scrollIntoView({ block: "start" });
          await video.play().catch(() => {});
        },
        true
      ),
      button("Salvar no aparelho", async () => {
        await save(prepared, prepared.name);
      })
    );
    if (caption)
      actions.append(
        button("Salvar legenda", async () =>
          save(
            new File([await readOpfsFile(caption)], subtitleNameFor(name), { type: "text/plain" }),
            subtitleNameFor(name)
          )
        )
      );
    const erase = button("Apagar vídeo", async () => {
      if (
        !confirm(
          `Apagar "${name}" do app? Não dá para desfazer. O que você salvou em Arquivos continua lá.`
        )
      )
        return;
      if (active === item.id) closePlayer();
      await removeOpfsFile(item.fileId);
      if (item.captions?.fileId) await removeOpfsFile(item.captions.fileId).catch(() => {});
      forgetRecord(item.id);
      card.remove();
      const left = list.childElementCount;
      status.textContent = left
        ? `${left} vídeo(s) disponíveis offline`
        : "Nenhum vídeo concluído no armazenamento deste app.";
    });
    erase.className = "danger";
    actions.append(erase);
    card.append(title, detail, actions);
    list.append(card);
  }
}

if (typeof document !== "undefined") void start();
