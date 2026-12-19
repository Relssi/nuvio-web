import { movieDubEnabledFor } from "./autoDubEnabled.js";
import {
  autoDubSeriesNoteMarkup,
  autoDubSwitchMarkup,
  isAutoDubAlways,
  isAutoDubOn,
  setAutoDubAlways,
  setAutoDubOn
} from "./autoDubSwitch.js";
import { canSyncMovieDub, choosePortugueseTrack } from "./movieDubSync.js";
import { PlayerController } from "../../../core/player/playerController.js";
import { Environment } from "../../../platform/environment.js";
import { Router } from "../../navigation/routerState.js";
import { dubRank, prefersPortugueseAudio } from "../../../core/streams/streamOrdering.js";
import { findMovieDubSources, stopDubAudio, toggleDubAudio } from "./playerDubAudio.js";
import { getDubAudioContext } from "./dubAudioSync.js";

const WAIT_STEP_MS = 500;
const WAIT_STEPS = 40;
const MAX_BATCHES = 4;

function nativePortuguese(screen) {
  return choosePortugueseTrack(
    (screen.getAudioEntries?.() || []).map((entry) => ({
      language: entry.track?.language || entry.languageText || "",
      title: entry.label || ""
    }))
  );
}

function explicitlyOriginal(screen) {
  return (
    screen.audioIntentMount === screen.playerMountToken && screen.audioIntent?.kind === "original"
  );
}

// The gear's switch: shown for movies on the website, off by default (B214).
export function autoDubSwitchFor(screen) {
  if (!Environment.isBrowser()) return "";
  if (movieDubEnabledFor(screen)) return autoDubSwitchMarkup();
  return screen?.params?.season != null && !screen.params?.playerPreview
    ? autoDubSeriesNoteMarkup()
    : "";
}

function startAutoDubNow(screen) {
  // The track picked by hand stays; "original" would keep the voice away.
  if (screen.audioIntent?.kind === "original") screen.audioIntent = null;
  screen.movieDubRun = null;
  void startMovieDub(screen);
}

export function toggleAutoDub(screen) {
  const on = !isAutoDubOn();
  setAutoDubOn(on);
  if (on) startAutoDubNow(screen);
  else if (screen.dubAudio || screen.dubAudioLoading) {
    stopDubAudio(screen, { notify: true });
  }
  screen.renderSourcesPanel?.();
  return on;
}

// "Sempre" (B260): keeps the dub on for every movie. Checking it also turns it on now.
export function toggleAutoDubAlways(screen) {
  const next = !isAutoDubAlways();
  const wasOn = isAutoDubOn();
  setAutoDubAlways(next);
  if (next) {
    setAutoDubOn(true);
    if (!wasOn) startAutoDubNow(screen);
  }
  screen.renderSourcesPanel?.();
  return next;
}

export function movieDubButtonMarkup(screen) {
  if (!movieDubEnabledFor(screen) || !Environment.isBrowser()) return "";
  const active = Boolean(screen.dubAudio || screen.dubAudioLoading);
  const native = nativePortuguese(screen);
  if (
    !active &&
    (!PlayerController.video ||
      native.index >= 0 ||
      (!native.explicit && dubRank(screen.getCurrentStreamCandidate?.() || {}) <= 1))
  )
    return "";
  return `<button type="button" class="player-auto-dub-btn" data-movie-dub data-native-click>${active ? "Desligar dublagem automática" : "Dublar em português"}</button>`;
}

// The picture is already playing at its selected resolution. Donor discovery
// and synchronization happen alongside it, without muting or gating Play.
export async function startMovieDub(screen, { manual = false } = {}) {
  if (!movieDubEnabledFor(screen) || !Environment.isBrowser()) return;
  if (screen.dubAudio || screen.dubAudioLoading) {
    if (manual) {
      stopDubAudio(screen, { notify: true });
      screen.renderSourcesPanel?.();
    }
    return;
  }
  if (!manual && (!isAutoDubOn() || !prefersPortugueseAudio() || explicitlyOriginal(screen)))
    return;
  const picture = PlayerController.video;
  // Where the page cannot hear the sound (iPhone, iPad) the sync server gives
  // the delay (B215): the dub is offered there too.
  if (!picture) return;
  if (manual) {
    screen.audioIntent = { kind: "pt" };
    screen.audioIntentMount = screen.playerMountToken;
    screen.audioChoiceToken = {};
    screen.dubFailed?.clear();
    void getDubAudioContext()
      ?.resume?.()
      .catch(() => {});
  }
  const mount = screen.playerMountToken;
  const source = screen.sourceSwitchToken;
  const choice = screen.audioChoiceToken;
  const previous = screen.movieDubRun;
  if (
    !manual &&
    previous?.mount === mount &&
    previous.source === source &&
    previous.choice === choice
  )
    return;
  const run = { mount, source, choice };
  screen.movieDubRun = run;
  const current = () =>
    screen.movieDubRun === run &&
    screen.playerMountToken === mount &&
    screen.sourceSwitchToken === source &&
    screen.audioChoiceToken === choice &&
    PlayerController.video === picture &&
    Router.getCurrent() === "player";
  const playReady = () =>
    !picture.paused &&
    picture.readyState >= 3 &&
    picture.currentTime > 0 &&
    !PlayerController.startupAudioGateActive &&
    !PlayerController.startupPresentationAudioMuted &&
    !PlayerController.dubCoverMuted;
  let requestedSources = false;
  // Let native track discovery and the progressive add-on list finish first.
  for (let step = 0; step < WAIT_STEPS; step += 1) {
    await new Promise((resolve) => setTimeout(resolve, WAIT_STEP_MS));
    if (!current() || screen.dubAudio || screen.dubAudioLoading) return;
    if (!playReady()) continue;
    const playing = screen.getCurrentStreamCandidate?.();
    if (!playing) continue;
    const native = nativePortuguese(screen);
    if (native.index >= 0) {
      if (!screen.getAudioEntries()[native.index]?.selected)
        screen.applyAudioTrack?.(native.index, { rememberSelection: true });
      return;
    }
    // A confirmed/dubbed picture needs no second stream. A dual/unknown file
    // may use a verified Portuguese donor if none of its own tracks match.
    if (!native.explicit && dubRank(playing) <= 1) return;
    if (findMovieDubSources(screen, playing).length) {
      if (manual) screen.closeSourcesPanel?.();
      let batches = 0;
      const attempt = async () => {
        if (
          !current() ||
          screen.dubAudio ||
          screen.dubAudioLoading ||
          batches >= MAX_BATCHES ||
          !findMovieDubSources(screen).length
        )
          return;
        batches += 1;
        await toggleDubAudio(screen, picture, {
          movieAuto: true,
          skipFailed: true,
          onGiveUp: () => {
            if (current()) void attempt();
          }
        });
      };
      await attempt();
      return;
    }
    if (!requestedSources && !screen.sourcesLoading) {
      requestedSources = true;
      void screen.reloadSources?.({ forceRefresh: false });
    }
  }
  // A paused/buffering start can try again when the picture resumes.
  if (current() && !playReady()) screen.movieDubRun = null;
}
