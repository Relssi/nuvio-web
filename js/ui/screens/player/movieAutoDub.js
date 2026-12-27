import { endRemuxDub } from "./remuxDubExperiment.js";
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
import {
  AUTO_DUB_UNAVAILABLE,
  findMovieDubSources,
  stopDubAudio,
  toggleDubAudio
} from "./playerDubAudio.js";
import { getDubAudioContext } from "./dubAudioSync.js";
import { waitForRemuxServer, wakeRemuxServer } from "./remuxDubClient.js";
import { showDubStartNotice } from "./dubStartNotice.js";
import { DUB_STEP_LABELS } from "./dubStages.js";
import { logProblem } from "../../../core/diagnostics/problemLog.js";
import { isTvBrowser } from "../../../core/diagnostics/liteMode.js";

const WAIT_STEP_MS = 500;
const WAIT_STEPS = 40;
const MAX_BATCHES = 4;
// The message stays while the dub loads (B312: its steps say how far it is). A
// voice of another cut is measured and mapped for up to 3.5 min, then made.
const NOTICE_MAX_MS = 360000;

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
  screen.dubStartFailed = "";
  screen.dubOutcomeReason = "";
  wakeRemuxServer();
  // The window closes and a message in the middle says the dub is starting.
  // Where the sync server is needed (iPhone) it waits for the server to wake (B283).
  screen.closeSourcesPanel?.();
  const notice = showDubStartNotice("Configurando sua dublagem, aguarde…");
  const run = {};
  screen.dubStartRun = run;
  const cancelled = () =>
    screen.dubStartRun !== run || !isAutoDubOn() || Router.getCurrent() !== "player";
  // B355: every attempt ends said on the screen: the voice is on, or why not.
  let failure = "";
  void (async () => {
    try {
      const picture = PlayerController.video;
      if (picture && !canSyncMovieDub(picture)) {
        let waited = false;
        const up = await waitForRemuxServer({
          cancelled,
          onWaiting: () => {
            waited = true;
            notice.stages({
              steps: [
                {
                  key: "server",
                  state: "now",
                  label: DUB_STEP_LABELS.server.now,
                  detail: "pode levar até 1 minuto"
                }
              ]
            });
          }
        });
        if (cancelled()) return;
        if (!up) {
          screen.showAspectToast?.(AUTO_DUB_UNAVAILABLE, 5000);
          failure = "O servidor de dublagem não respondeu.";
          return;
        }
        if (waited) notice.keep({ key: "server", label: DUB_STEP_LABELS.server.done });
      }
      const pending = startMovieDub(screen, { manual: true });
      const attempt = screen.movieDubRun;
      await pending;
      // Stays until the voice is on or the attempt is over.
      const until = Date.now() + NOTICE_MAX_MS;
      while (!cancelled() && screen.dubAudioLoading && Date.now() < until)
        await new Promise((resolve) => setTimeout(resolve, 500));
      // Another source or sound track picked meanwhile is not a failure.
      const superseded =
        attempt &&
        (screen.audioChoiceToken !== attempt.choice || screen.sourceSwitchToken !== attempt.source);
      if (cancelled() || superseded || screen.dubAudio || screen.remuxDub) return;
      if (screen.dubAudioLoading) {
        screen.showAspectToast?.("A dublagem ainda está carregando", 5000);
      } else if (nativePortuguese(screen).index < 0) {
        const playing = screen.getCurrentStreamCandidate?.();
        if (playing && !nativePortuguese(screen).explicit && dubRank(playing) <= 1)
          screen.showAspectToast?.("Este vídeo já vem em português", 4000);
        else
          failure =
            screen.dubOutcomeReason || "Não achei uma fonte dublada em português que carregasse.";
      }
    } catch (error) {
      // B351: a failure is said on the screen, never just a notice that vanishes.
      logProblem("dublagem", String(error?.message || error));
      screen.showAspectToast?.(AUTO_DUB_UNAVAILABLE, 5000);
      failure = "Deu um erro ao preparar a dublagem.";
    } finally {
      if (!failure || cancelled()) notice.close();
      else {
        screen.dubStartFailed = failure;
        // The switch goes back off so one press tries again ("Sempre" stays).
        if (!isAutoDubAlways()) setAutoDubOn(false);
        screen.renderSourcesPanel?.();
        notice.fail(failure, {
          onRetry: isTvBrowser
            ? null
            : () => {
                setAutoDubOn(true);
                startAutoDubNow(screen);
                screen.renderSourcesPanel?.();
              }
        });
      }
    }
  })();
}

export function toggleAutoDub(screen) {
  const on = !isAutoDubOn();
  setAutoDubOn(on);
  screen.dubStartFailed = "";
  if (on) startAutoDubNow(screen);
  else {
    screen.movieDubRun = null;
    stopDubAudio(screen, {
      notify: Boolean(screen.dubAudio || screen.dubAudioLoading),
      byPerson: true
    });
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

// The picture is already playing at its selected resolution. Donor discovery
// and synchronization happen alongside it, without muting or gating Play.
export async function startMovieDub(screen, { manual = false } = {}) {
  if (!movieDubEnabledFor(screen) || !Environment.isBrowser()) return;
  // The server already joined the voice into the stream (B287): no second voice.
  if (screen.remuxDub) {
    if (manual) {
      await endRemuxDub(screen, { restore: true });
      screen.renderSourcesPanel?.();
    }
    return;
  }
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
  // A manual switch starts loading as soon as the picture has metadata. The
  // voice can buffer while the picture is paused; playback sync follows later.
  for (let step = 0; step < WAIT_STEPS; step += 1) {
    if (step > 0) await new Promise((resolve) => setTimeout(resolve, WAIT_STEP_MS));
    if (!current() || screen.dubAudio || screen.dubAudioLoading) return;
    if (manual ? picture.readyState < 1 : !playReady()) continue;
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
        if (!current() || screen.dubAudio || screen.dubAudioLoading) return;
        // Every round tried: the person is told, not left waiting (B308).
        if (batches >= MAX_BATCHES || !findMovieDubSources(screen).length) {
          if (batches > 0) screen.showAspectToast?.(AUTO_DUB_UNAVAILABLE, 5000);
          return;
        }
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
  // Asked by hand and no Portuguese source showed up in time: say so (B351).
  if ((manual || playReady()) && current() && !screen.dubAudio && !screen.dubAudioLoading)
    screen.showAspectToast?.(AUTO_DUB_UNAVAILABLE, 5000);
  // A start without metadata can try again when the picture becomes ready.
  if (current() && (manual ? picture.readyState < 1 : !playReady())) screen.movieDubRun = null;
}
