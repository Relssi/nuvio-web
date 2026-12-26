// Tudo o que se faz à mão no player da TV e o controle do celular também faz
// (B350). Aqui fica o lado da TV: o que mandar para o celular e o que fazer
// quando ele pede.
import { PlayerController } from "../../../core/player/playerController.js";
import { Environment } from "../../../platform/environment.js";
import { DebridSettingsStore } from "../../../data/local/debridSettingsStore.js";
import { DEBRID_PROVIDER_IDS, DebridProviders } from "../../../core/debrid/debridProviders.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import { DeviceLocalPlayerPreferences } from "../../../data/local/deviceLocalPlayerPreferences.js";
import { isAutoDubAlways, isAutoDubOn } from "./autoDubSwitch.js";
import { autoDubSwitchFor, toggleAutoDub, toggleAutoDubAlways } from "./movieAutoDub.js";
import {
  isCinemaFixOn,
  isCinemaRecording,
  isCinemaSoundOn,
  toggleCinemaFix,
  toggleCinemaSound
} from "./cinemaEnhance.js";
import { soundLevelState } from "./playerSoundLevel.js";

const DELAY_STEP_MS = 250;

function dubState(screen) {
  const markup = autoDubSwitchFor(screen);
  if (!markup) return null;
  if (!markup.includes("data-auto-dub-switch")) return { series: true };
  return { on: isAutoDubOn(), always: isAutoDubAlways(), failed: screen.dubStartFailed || "" };
}

// "Converter" (B371): this same file with its sound converted by TorBox, for a
// screen that plays the picture mute. Only when the person asks.
function convertState(screen) {
  const candidate = screen.getCurrentStreamCandidate?.() || null;
  const on = Boolean(candidate && screen.convertedFrom?.candidate === candidate);
  return {
    on,
    available:
      on ||
      Boolean(
        candidate &&
        Environment.isBrowser() &&
        screen.isLivePlayback?.() !== true &&
        DebridProviders.apiKeyFor(DebridSettingsStore.get(), DEBRID_PROVIDER_IDS.TORBOX)
      ),
    busy: screen.convertBusy === true
  };
}

async function toggleConvert(screen) {
  const current = convertState(screen);
  if (!current.available || current.busy) return;
  const candidate = screen.getCurrentStreamCandidate?.() || null;
  if (screen.dubAudio) {
    screen.showAspectToast?.("Desligue a dublagem para converter o som", 3000);
    return;
  }
  const play = () =>
    screen.playStreamByUrl(candidate.url, {
      preservePlaybackState: true,
      sourceCandidate: candidate
    });
  if (current.on) {
    const { url, mimeType } = screen.convertedFrom;
    screen.convertedFrom = null;
    Object.assign(candidate, { url, mimeType });
    screen.showAspectToast?.("Som original", 2200);
    await play();
    return;
  }
  const meta = candidate.torboxStreamMeta || candidate.raw?.torboxStreamMeta || null;
  const original = {
    candidate,
    url: screen.activePlaybackUrl || candidate.url,
    mimeType: candidate.mimeType
  };
  screen.convertBusy = true;
  screen.showAspectToast?.("Pedindo o som convertido ao TorBox…", 4000);
  const result = await (
    meta
      ? DirectDebridResolver.switchTorboxAudioTrack(meta, Number(meta.selectedAudioIndex) || 0)
      : DirectDebridResolver.adoptTorboxStream(candidate, {
          addIfMissing: true,
          season: screen.params?.season ?? null,
          episode: screen.params?.episode ?? null
        })
  ).catch(() => null);
  screen.convertBusy = false;
  // The person may have changed source or left while TorBox answered.
  if (screen.getCurrentStreamCandidate?.() !== candidate) return;
  if (result?.status !== "success" || !result.url) {
    screen.showAspectToast?.("O TorBox não converteu este vídeo. Tente outra fonte.", 4000);
    return;
  }
  screen.convertedFrom = original;
  if (result.meta) candidate.torboxStreamMeta = result.meta;
  candidate.url = result.url;
  candidate.mimeType = result.mimeType;
  await play();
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

// Which keys of the phone are red (B376): only what is really working.
function litState(screen, levelText) {
  const off = screen.getSubtitleEntries?.("builtIn")?.find((entry) => entry?.id === "subtitle-off");
  return {
    level: levelText.startsWith("✓"),
    subs: Boolean(off) && !off.selected,
    image:
      Number(screen.aspectModeIndex || 0) > 0 ||
      (isCinemaRecording(screen.getCurrentStreamCandidate?.()) &&
        (isCinemaFixOn() || isCinemaSoundOn())),
    fullscreen: Boolean(
      globalThis.document?.fullscreenElement || globalThis.document?.webkitFullscreenElement
    )
  };
}

/** What the phone needs: cheap flags always, the lists only while a sheet asks. */
// The size of the picture the TV is playing, for the phone's remote (B386).
export function resolutionLabel(video) {
  const width = Number(video?.videoWidth || 0);
  const height = Number(video?.videoHeight || 0);
  if (!width || !height) return "";
  if (width >= 3200) return "4K";
  if (width >= 2200) return "1440p";
  if (width >= 1700) return "1080p";
  if (width >= 1200) return "720p";
  return `${height}p`;
}

export function readRemoteExtras(screen, { wantOptions = false, kind = "" } = {}) {
  const levelText = soundLevelState(screen);
  const extras = {
    lit: litState(screen, levelText),
    levelNote: levelText.startsWith("✓") ? "" : levelText,
    dub: dubState(screen),
    resolution: resolutionLabel(PlayerController.video),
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
