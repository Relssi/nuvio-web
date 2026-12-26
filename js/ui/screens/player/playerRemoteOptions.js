// Tudo o que se faz à mão no player da TV e o controle do celular também faz
// (B350). Aqui fica o lado da TV: o que mandar para o celular e o que fazer
// quando ele pede.
import { DeviceLocalPlayerPreferences } from "../../../data/local/deviceLocalPlayerPreferences.js";
import { isAutoDubAlways, isAutoDubOn } from "./autoDubSwitch.js";
import { PlayerSettingsStore } from "../../../data/local/playerSettingsStore.js";
import { serverMediaEnabled } from "../../../core/player/serverMedia.js";
import { refreshServerAudio } from "./playerServerAudio.js";
import { stopDubAudio } from "./playerDubAudio.js";
import { autoDubSwitchFor, toggleAutoDub, toggleAutoDubAlways } from "./movieAutoDub.js";
import {
  isCinemaFixOn,
  isCinemaRecording,
  isCinemaSoundOn,
  toggleCinemaFix,
  toggleCinemaSound
} from "./cinemaEnhance.js";

const DELAY_STEP_MS = 250;

function dubState(screen) {
  const markup = autoDubSwitchFor(screen);
  if (!markup) return null;
  if (!markup.includes("data-auto-dub-switch")) return { series: true };
  return { on: isAutoDubOn(), always: isAutoDubAlways(), failed: screen.dubStartFailed || "" };
}

// "Converter áudio" (Dolby, DTS): the setting of Ajustes, from the sofa (B359).
function convertState(screen) {
  return {
    on: PlayerSettingsStore.get().serverAacEnabled === true,
    available: serverMediaEnabled() && Boolean(globalThis.__NUVIO_HF_MEDIA__),
    active: Boolean(screen.serverAudioSync && screen.dubAudio === screen.serverAudioSync)
  };
}

function toggleConvert(screen) {
  if (!convertState(screen).available) return;
  const on = !PlayerSettingsStore.get().serverAacEnabled;
  PlayerSettingsStore.set({ serverAacEnabled: on });
  if (!on) {
    screen.serverAudioRequest?.abort();
    if (screen.serverAudioSync && screen.dubAudio === screen.serverAudioSync) stopDubAudio(screen);
    screen.showAspectToast?.("Conversão de áudio desligada", 2200);
    return;
  }
  const candidate = screen.getCurrentStreamCandidate?.() || null;
  const context = screen.serverMediaAudio?.context || {
    itemType: screen.params?.itemType,
    videoId: screen.params?.videoId,
    requestHeaders: screen.getCurrentStreamRequestHeaders?.(candidate) || {}
  };
  screen.showAspectToast?.("Preparando o áudio no servidor…", 4000);
  void refreshServerAudio(screen, screen.activePlaybackUrl, context, candidate, { force: true });
}

function row(id, title, extra) {
  return { id, title, detail: "", section: "", selected: false, ...extra };
}

function clock(ms) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

function imageRows(screen) {
  const current = screen.aspectModes?.[screen.aspectModeIndex]?.id;
  const rows = (screen.aspectModes || []).map((mode) =>
    row(`aspect:${mode.id}`, mode.label || mode.fallbackLabel || mode.id, {
      section: "Formato da imagem",
      selected: mode.id === current
    })
  );
  if (isCinemaRecording(screen.getCurrentStreamCandidate?.())) {
    const section = "Gravação de cinema";
    rows.push(
      row("cinemaPicture", "Melhorar imagem da gravação", { section, selected: isCinemaFixOn() }),
      row("cinemaSound", "Melhorar som da gravação", { section, selected: isCinemaSoundOn() })
    );
  }
  return rows;
}

function tuneRows(screen) {
  const rows = [];
  const delay = Number(screen.subtitleDelayMs || 0) / 1000;
  rows.push({
    id: "subDelay",
    title: "Sincronia da legenda",
    value: `${delay > 0 ? "+" : ""}${delay.toFixed(2).replace(".", ",")} s`,
    detail: "Menos adianta a legenda, mais atrasa.",
    reset: true
  });
  const size = screen.getSubtitleStyleControls?.().find((item) => item.id === "fontSize");
  if (size && !size.disabled) {
    rows.push({ id: "subSize", title: "Tamanho da legenda", value: size.value, detail: "" });
  }
  return rows;
}

function chapterRows(screen) {
  const now = Number(screen.getPlaybackCurrentSeconds?.() || 0) * 1000;
  const chapters = screen.playerChapters || [];
  return chapters.map((chapter, index) => {
    const next = chapters[index + 1]?.startMs ?? Infinity;
    return row(
      `chapter:${chapter.startMs}`,
      String(chapter.title || "").trim() || `Capítulo ${index + 1}`,
      { detail: clock(chapter.startMs), selected: now >= chapter.startMs && now < next }
    );
  });
}

function episodeRows(screen) {
  const current = String(screen.params?.videoId || "");
  return (screen.episodes || []).map((episode) => {
    const season = episode.season;
    const title = String(episode.title || episode.name || "").trim();
    return row(
      `episode:${episode.id}`,
      [episode.episode != null ? `${episode.episode}.` : "", title || "Episódio"]
        .filter(Boolean)
        .join(" "),
      {
        section: season == null ? "" : Number(season) === 0 ? "Especiais" : `Temporada ${season}`,
        selected: String(episode.id) === current
      }
    );
  });
}

/** What the phone needs: cheap flags always, the lists only while a sheet asks. */
export function readRemoteExtras(screen, { wantOptions = false, kind = "" } = {}) {
  const extras = {
    dub: dubState(screen),
    convert: convertState(screen),
    hasEpisodes: (screen.episodes || []).length > 1,
    hasChapters: (screen.playerChapters || []).length > 1
  };
  if (!wantOptions) return extras;
  if (kind === "image") extras.image = imageRows(screen);
  if (kind === "tune") extras.tune = tuneRows(screen);
  if (kind === "chapters") extras.chapters = chapterRows(screen);
  if (kind === "episodes") extras.episodes = episodeRows(screen);
  return extras;
}

/** One request from the phone, as "name" or "name:argument". */
export function runRemoteExtra(screen, command) {
  const text = String(command || "");
  const cut = text.indexOf(":");
  const name = cut < 0 ? text : text.slice(0, cut);
  const arg = cut < 0 ? "" : text.slice(cut + 1);
  if (name === "dub") {
    if (dubState(screen)?.on !== undefined) toggleAutoDub(screen);
  } else if (name === "convert") {
    toggleConvert(screen);
  } else if (name === "dubAlways") {
    if (dubState(screen)?.on !== undefined) toggleAutoDubAlways(screen);
  } else if (name === "cinemaPicture") {
    toggleCinemaFix(screen);
  } else if (name === "cinemaSound") {
    toggleCinemaSound(screen);
  } else if (name === "aspect") {
    const index = (screen.aspectModes || []).findIndex((mode) => mode.id === arg);
    if (index < 0) return;
    screen.aspectModeIndex = index;
    DeviceLocalPlayerPreferences.setAspectMode(arg);
    screen.applyAspectMode({ showToast: true });
  } else if (name === "subDelay") {
    const step = Math.sign(Number(arg)) * DELAY_STEP_MS;
    screen.setSubtitleDelayValue?.(step ? Number(screen.subtitleDelayMs || 0) + step : 0, {
      showOverlay: true
    });
  } else if (name === "subSize") {
    screen.adjustSubtitleStyleControl?.("fontSize", Math.sign(Number(arg)));
  } else if (name === "chapter") {
    const seconds = Number(arg) / 1000;
    if (!Number.isFinite(seconds)) return;
    if (typeof screen.userSeekTo === "function") screen.userSeekTo(seconds);
    else screen.seekPlaybackSeconds?.(seconds);
  } else if (name === "episode") {
    if (!arg || arg === String(screen.params?.videoId || "")) return;
    void screen.playNextEpisode?.({ userInitiated: true, targetVideoId: arg });
  }
}
