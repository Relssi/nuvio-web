import { AUTO_DUB_ENABLED } from "./autoDubEnabled.js";
import { startPortugueseSearch } from "./portugueseSearch.js";
import { startSmartDub } from "./smartPlayDub.js";
import { startMovieDub } from "./movieAutoDub.js";
import { startCinemaFix } from "./cinemaEnhance.js";
import { announceDubDownload, applySeriesChoice, watchDubDownloads } from "./playerAudioMenu.js";
import { applySoundLevel } from "./playerSoundLevel.js";
import { addTorboxIntro } from "./torboxExtras.js";
import { isFakeVideo } from "../../../core/streams/fakeVideo.js";
import { forgetBrokenStream } from "../../../core/streams/brokenStreamStore.js";
import { loadSeriesChoice, saveSeriesChoice } from "../../../core/streams/seriesPreference.js";
/* eslint-disable no-unused-vars */
import * as internals from "./playerScreenContext.js";

export function createPlayerVideoLifecycleHandlers(video, isTizenAvPlayPlayback) {
  const { PlayerController, PlayerSettingsStore, Environment, TrackingScrobbleService, getUsableAudioTrackLanguageValue } = internals;
  const clearHdrAwaitingStreamStartIfReady = () => {
    if (
      this.hdrAwaitingStreamStart &&
      this.hdrAwaitingStreamStart !== "pending-bootstrap" &&
      !PlayerController.playbackTeardownPendingToken
    ) {
      this.hdrAwaitingStreamStart = false;
    }
  };
  const onWaiting = () => {
    this.seekLoadingVisualComplete = false;
    if (this.isStartupErrorVisible()) {
      return;
    }
    if (this.hasPresentedPlaybackFrame && !this.playbackEngineValidated) {
      this.resetPlaybackEngineValidation();
    } else if (this.postValidationRecoveryValidationActive) {
      this.resetPostValidationRecoveryValidationWindow();
    }
    const currentSeconds = this.getPlaybackCurrentSeconds();
    const continuingBuffering = this.bufferingActive && Boolean(this.playbackStallTimer);
    this.dismissPauseOverlay();
    // Match Android's post-first-frame buffering state: keep the startup
    // overlay closed and preserve the user's current controls visibility.
    if (
      this.hasPresentedPlaybackFrame &&
      this.startupPlaybackHasAdvanced &&
      !this.seekLoading &&
      !this.sourcesPanelVisible &&
      !this.isSeekOverlaySuppressingControls()
    ) {
      if (!this.bufferingActive) {
        this.bufferingSpinnerBaselineSeconds = currentSeconds;
        this.lastPlaybackProgressAt = Date.now();
      }
      this.bufferingActive = true;
      this.loadingVisible = false;
      this.updateLoadingVisibility();
      this.scheduleBufferingSpinnerRefresh();
    } else {
      this.loadingVisible = true;
      this.bufferingActive = false;
      this.updateLoadingVisibility();
      if (!this.sourcesPanelVisible && !this.isSeekOverlaySuppressingControls()) {
        this.setControlsVisible(true, { focus: false });
      }
    }
    // Repeated waiting events are part of the same interruption. Do not move
    // its deadline forward without actual playback progress.
    if (!continuingBuffering) this.schedulePlaybackStallGuard();
    this.updateUiTick();
  };

  // The browser refused play() (iPhone in Low Power Mode): only a tap can start it.
  const onAutoplayBlocked = () => {
    if (this.isStartupErrorVisible() || !video.paused) {
      return;
    }
    this.autoplayBlocked = true;
    this.paused = true;
    this.loadingVisible = false;
    this.bufferingActive = false;
    this.clearLoadingCompletionTimer?.();
    this.clearPlaybackStallGuard();
    PlayerController.setStartupPresentationAudioMuted?.(false);
    this.updateLoadingVisibility();
    this.updateMediaSessionPlaybackState();
    this.setControlsVisible(true, { focus: false });
    this.renderControlButtons();
    this.showAspectToast?.("Toque em Play para assistir.", 6000);
  };

  const onPlaying = () => {
    if (this.autoplayBlocked) {
      // Back to the normal startup path, which confirms the first frame.
      this.autoplayBlocked = false;
      if (!this.hasPresentedPlaybackFrame) this.loadingVisible = true;
    }
    if (this.isStartupErrorVisible()) {
      if (!Environment.isWebOS()) {
        return;
      }
      console.info("webOS playback recovered after the startup stall guard", {
        url: this.activePlaybackUrl,
        engine: PlayerController.playbackEngine
      });
      this.clearStartupError();
      this.failedPlaybackUrls?.delete?.(String(this.activePlaybackUrl || "").trim());
      const currentStreamId = String(this.getCurrentStreamCandidate()?.id || "").trim();
      if (currentStreamId) {
        this.failedPlaybackStreamIds?.delete?.(currentStreamId);
      }
      this.loadingVisible = true;
    }
    if (!isFakeVideo({ duration: video?.duration, itemType: this.params?.itemType, url: this.activePlaybackUrl })) {
      forgetBrokenStream(this.getCurrentStreamCandidate());
    }
    // Look for Portuguese audio as soon as the film plays (B84).
    if (AUTO_DUB_ENABLED) {
      startPortugueseSearch(this);
      startSmartDub(this);
    }
    void startMovieDub(this);
    // B318: a film recorded in a cinema gets its picture and sound treated.
    if (Environment.isBrowser()) void startCinemaFix(this);
    // Follow dubbed downloads asked for, and say when one can be asked (B89).
    if (Environment.isBrowser()) {
      watchDubDownloads(this);
      announceDubDownload(this);
      // The next episodes stay on the add-on being watched (B100).
      const addon = this.getCurrentStreamCandidate()?.addonName;
      if (addon && this.params?.season != null && !loadSeriesChoice(this.params.itemId)?.addon) {
        saveSeriesChoice(this.params.itemId, { addon });
      }
      // Volume leveling after the sound is chosen: both may reload the stream.
      void applySeriesChoice(this).finally(() => applySoundLevel(this));
      if (PlayerSettingsStore.get().skipIntroEnabled) addTorboxIntro(this);
    }
    this.playbackRecoveryActive = false;
    this.playbackRecoveryAttempts = 0;
    this.beginPlaybackEngineValidation();
    if (this.bufferingActive) this.recordPlaybackStall?.({ recovered: true });
    this.bufferingActive = false;
    this.clearBufferingSpinnerTimer();
    if (this.seekLoading) {
      this.completeSeekLoadingIfReady();
    }
    clearHdrAwaitingStreamStartIfReady();
    this.syncHdrPresentation?.({ recheck: true });
    if (isTizenAvPlayPlayback()) {
      this.lastPlaybackErrorAt = 0;
      this.sourcesError = "";
      if (this.currentEngineFsStream && !this.isEngineFsStartupReady()) {
        this.loadingVisible = true;
        this.updateLoadingVisibility();
        this.updateUiTick();
        this.schedulePlaybackStallGuard({ timeoutMs: 12000 });
        this.scheduleLoadingCompletionCheck(250);
        return;
      }
      // AVPlay returns from this platform-specific branch before the shared
      // browser playback path below. Keep the Android start-scrobble event at
      // the first real playing state on Tizen as well.
      if (TrackingScrobbleService.isEnabled()) {
        TrackingScrobbleService.start(this.buildScrobbleContext());
      }
      this.markPlaybackProgress();
      this.paused = false;
      this.scheduleTizenAvPlayConnectionRetryBudgetReset?.();
      this.seekOverlaySuppressControlsUntil = 0;
      this.startupTrackPreferenceReady = true;
      this.dismissPauseOverlay();
      this.updateMediaSessionPlaybackState();
      this.refreshTrackDialogs();
      this.applyAudioAmplification();
      this.applySubtitlePresentationSettings();
      this.applyAspectMode({ showToast: false });
      this.attemptPendingPlaybackRestore();
      this.setLoadingLogoFillTarget(1);
      this.markPlaybackPresentedAfterAdvance();
      this.updateLoadingVisibility();
      this.scheduleLoadingCompletionCheck(250);
      this.updateUiTick();
      this.resetControlsAutoHide();
      this.maybeShowParentalGuideOverlay();
      return;
    }
    if (this.currentEngineFsStream && !this.hasPresentedPlaybackFrame) {
      this.lastPlaybackErrorAt = 0;
      this.engineFsStartupErrorRetries = 0;
      this.lastEngineFsStartupErrorStats = null;
      this.sourcesError = "";
      this.paused = false;
      this.updateMediaSessionPlaybackState();
      this.schedulePlaybackStallGuard({ timeoutMs: 12000 });
      this.scheduleLoadingCompletionCheck(250);
      this.updateUiTick();
      return;
    }
    if (this.startupAudioGateActive && !this.startupAudioGateAllowsNativePlayback) {
      this.paused = false;
      this.startupTrackPreferenceReady = true;
      this.refreshTrackDialogs();
      this.applyAudioAmplification();
      this.applySubtitlePresentationSettings();
      this.applyAspectMode({ showToast: false });
      this.scheduleLoadingCompletionCheck(250);
      return;
    }
    // Fire-and-forget scrobble start (debounced internally)
    if (TrackingScrobbleService.isEnabled()) {
      TrackingScrobbleService.start(this.buildScrobbleContext());
    }
    this.lastPlaybackErrorAt = 0;
    this.sourcesError = "";
    this.markPlaybackProgress();
    this.paused = false;
    this.seekOverlaySuppressControlsUntil = 0;
    this.startupTrackPreferenceReady = true;
    this.dismissPauseOverlay();
    this.updateMediaSessionPlaybackState();
    this.refreshTrackDialogs();
    this.applyAudioAmplification();
    this.applySubtitlePresentationSettings();
    this.applyAspectMode({ showToast: false });
    this.attemptPendingPlaybackRestore();
    this.setLoadingLogoFillTarget(1);
    this.markPlaybackPresentedAfterAdvance();
    this.updateLoadingVisibility();
    this.updateUiTick();
    this.scheduleLoadingCompletionCheck(900);
    if (this.stickyProgressFocus && this.controlsVisible) {
      this.focusProgressBar();
    }
    this.resetControlsAutoHide();
    this.maybeShowParentalGuideOverlay();
    setTimeout(() => {
      this.attemptSilentAudioRecovery("playing");
    }, 700);
  };

  const onPause = () => {
    // O pause do proprio aviso "ainda esta ai?" chega depois dele (B180).
    if (this.stillWatchingPromptVisible) {
      this.paused = true;
      this.updateMediaSessionPlaybackState();
      return;
    }
    if (this.startupAudioGateActive) {
      this.paused = false;
      this.updateMediaSessionPlaybackState();
      return;
    }
    const ended = typeof PlayerController.isPlaybackEnded === "function" ? PlayerController.isPlaybackEnded() : Boolean(video.ended);
    if (ended) {
      return;
    }
    if (PlayerController.isLivePlaybackItemType?.() && PlayerController.isPlaying) {
      return;
    }
    // Ja ha imagem suficiente: a pausa nao pode herdar o spinner (B188).
    if (this.bufferingActive && !isTizenAvPlayPlayback() && video.paused && Number(video.readyState) >= 3) {
      this.bufferingActive = false;
      this.clearBufferingSpinnerTimer?.();
      this.updateLoadingVisibility();
    }
    if (this.isBufferingForPauseOverlay()) {
      this.dismissPauseOverlay();
      this.updateLoadingVisibility();
      return;
    }
    // TV media pipelines can report a pause while a track reload keeps the
    // controller playing (AVPlay is not tied to the <video> element; webOS can
    // leave it paused). This is not a user pause.
    if (typeof this.isTvPlaybackIntentActive === "function" && this.isTvPlaybackIntentActive()) {
      if (this.paused) {
        this.paused = false;
        this.dismissPauseOverlay();
        this.renderControlButtons();
      }
      this.updateMediaSessionPlaybackState();
      return;
    }
    if (this.hasPresentedPlaybackFrame && !this.playbackEngineValidated) {
      this.resetPlaybackEngineValidation();
    } else if (this.postValidationRecoveryValidationActive) {
      this.resetPostValidationRecoveryValidationWindow();
    }
    if (isTizenAvPlayPlayback()) {
      this.cancelTizenAvPlayConnectionRetryBudgetReset?.();
    }
    // Immediate scrobble pause
    if (TrackingScrobbleService.isEnabled()) {
      TrackingScrobbleService.pause(this.buildScrobbleContext());
    }
    this.clearPlaybackStallGuard();
    this.paused = true;
    // Pausado nao ha mais timeupdate para encerrar o carregamento do salto (B187).
    if (this.seekLoading) {
      this.completeSeekLoadingIfReady?.();
    }
    this.updateMediaSessionPlaybackState();
    this.setControlsVisible(true, { focus: false });
    this.updateUiTick();
    this.renderControlButtons();
    this.schedulePauseOverlay();
  };

  // High-frequency sources coalesce; one-shot lifecycle events keep the direct tick.
  const requestCoalescedUiTick = () => {
    if (typeof this.requestUiTick === "function") {
      this.requestUiTick();
    } else {
      this.updateUiTick();
    }
  };

  const onTimeUpdate = () => {
    if (this.isStartupErrorVisible()) {
      return;
    }
    if (isTizenAvPlayPlayback() && this.loadingVisible && (!this.currentEngineFsStream || this.isEngineFsStartupReady())) {
      this.setLoadingLogoFillTarget(1);
      const playbackPresented = this.markPlaybackPresentedAfterAdvance();
      this.updateLoadingVisibility();
      this.scheduleLoadingCompletionCheck(playbackPresented ? 0 : 180);
    }
    if (this.currentEngineFsStream && !this.hasPresentedPlaybackFrame && this.isEngineFsStartupReady()) {
      this.setLoadingLogoFillTarget(1);
      const playbackPresented = this.markPlaybackPresentedAfterAdvance();
      this.updateLoadingVisibility();
      this.scheduleLoadingCompletionCheck(playbackPresented ? 0 : 180);
    }
    if (this.loadingVisible && !this.hasPresentedPlaybackFrame) {
      const playbackPresented = this.markPlaybackPresentedAfterAdvance();
      this.updateLoadingVisibility();
      this.scheduleLoadingCompletionCheck(playbackPresented ? 0 : 120);
    }
    this.markPlaybackProgress();
    this.attemptPendingPlaybackRestore();
    this.renderWebOsEmbeddedTextSubtitleAtCurrentTime();
    this.refreshWebOsEmbeddedHtmlSubtitleOverlayIfNeeded();
    this.renderHtmlSubtitleOverlayAtCurrentTime();
    this.updateMediaSessionPositionState();
    requestCoalescedUiTick();
  };

  const onProgress = () => {
    requestCoalescedUiTick();
  };

  const onLoadedMetadata = () => {
    if (this.isStartupErrorVisible()) {
      return;
    }
    this.markStartupStage?.("metadata");
    // A short clip in place of the title: drop it and move on (B72).
    if (this.rejectFakeVideo(video?.duration)) {
      return;
    }
    clearHdrAwaitingStreamStartIfReady();
    this.syncHdrPresentation?.({ recheck: true });
    PlayerController.reapplyWebOsNativeTrackSelections?.();
    this.reapplyPendingWebOsAddonSubtitle?.(true);
    this.attemptPendingPlaybackRestore({ force: true });

    // Tizen can publish AVPlay's audio list before the header metadata is
    // loaded. Start that read before the startup preference pass so the first
    // AVPlay track is not latched while the languages are still missing.
    if (Environment.isTizen()) {
      const avplayAudioTracks = typeof PlayerController.getAvPlayAudioTracks === "function" ? PlayerController.getAvPlayAudioTracks() : [];
      const needsEmbeddedAudioMetadata =
        !avplayAudioTracks.length || avplayAudioTracks.some((track) => !getUsableAudioTrackLanguageValue(track));
      if (needsEmbeddedAudioMetadata) {
        void this.loadEmbeddedSubtitleTracks();
      }
    }
    this.startupTrackPreferenceReady = true;
    this.refreshTrackDialogs();
    this.updateUiTick();
    this.markPlaybackProgress();
    this.applyAudioAmplification();
    this.applySubtitlePresentationSettings();
    this.applyAspectMode({ showToast: false });
    this.ensureTrackDataWarmup();
    this.updateMediaSessionPositionState();
    if (this.paused) {
      this.schedulePauseOverlay();
    }
    this.startTrackDiscoveryWindow({ durationMs: 5000, intervalMs: 300 });
    this.scheduleLoadingCompletionCheck(900);
    setTimeout(() => {
      this.attemptSilentAudioRecovery("metadata");
    }, 500);
  };

  const onPlayable = () => {
    if (this.isStartupErrorVisible()) {
      return;
    }
    clearHdrAwaitingStreamStartIfReady();
    this.syncHdrPresentation?.({ recheck: true });
    if (
      this.bufferingActive &&
      this.hasPresentedPlaybackFrame &&
      (isTizenAvPlayPlayback() ? this.getPlaybackCurrentSeconds() > 0 : Boolean(video.paused) && !video.seeking)
    ) {
      this.bufferingActive = false;
      this.clearBufferingSpinnerTimer();
      this.updateLoadingVisibility();
    }
    this.reapplyPendingWebOsAddonSubtitle?.(true);
    this.attemptPendingPlaybackRestore();
    this.completeSeekLoadingIfReady();
    this.startupTrackPreferenceReady = true;
    this.refreshTrackDialogs();
    this.applySubtitlePresentationSettings();
    this.applyAspectMode({ showToast: false });
    this.scheduleLoadingCompletionCheck(120);
    this.updateUiTick();
  };

  const onSeeked = (event) => {
    if (this.isStartupErrorVisible()) {
      return;
    }
    if (this.seekLoading) {
      this.seekLoadingSettled = true;
      this.seekLoadingProgressSeconds = null;
      // The webOS adapter already confirmed real decode progress at the target.
      // Hide only the spinner; Party readiness keeps its existing checks.
      if (Environment.isWebOS() && event?.detail?.exactNativeSeek === true) {
        this.seekLoadingVisualComplete = true;
        this.updateLoadingVisibility();
      }
    }
    if (this.hasPresentedPlaybackFrame && !this.playbackEngineValidated) {
      this.resetPlaybackEngineValidation();
    } else if (this.postValidationRecoveryValidationActive) {
      this.resetPostValidationRecoveryValidationWindow();
    }
    this.attemptPendingPlaybackRestore();
    this.completeSeekLoadingIfReady();
    this.markPlaybackProgress();
    this.renderWebOsEmbeddedTextSubtitleAtCurrentTime();
    this.renderBitmapSubtitleAtCurrentTime({ force: true });
    // The overlay no longer polls every 120 ms, so a seek must render it here
    // instead of waiting for the next timeupdate or idle wake-up.
    this.renderHtmlSubtitleOverlayAtCurrentTime();
    this.updateMediaSessionPositionState();
    this.updateUiTick();
  };

  const onTrackListChanged = () => {
    this.syncHdrPresentation?.({ recheck: true });
    this.applyAspectMode({ showToast: false });
    this.refreshTrackDialogs();
    if (this.refreshSubtitleCueStyles()) {
      this.refreshWebOsEmbeddedSubtitleAfterCueMutation();
    }
    const embeddedAudioDiscoveryPending = this.canDiscoverEmbeddedAudioTracks() && this.embeddedAudioTracks.length <= 0;
    if (
      this.trackDiscoveryInProgress &&
      !embeddedAudioDiscoveryPending &&
      this.hasAudioTracksAvailable({ includeImplicit: false }) &&
      this.hasSubtitleTracksAvailable() &&
      !this.isWebOsEngineFsEmbeddedTrackDiscoveryPending()
    ) {
      this.trackDiscoveryInProgress = false;
      this.clearTrackDiscoveryTimer();
      this.refreshTrackDialogs();
    }
  };

  return {
    onWaiting,
    onAutoplayBlocked,
    onPlaying,
    onPause,
    onTimeUpdate,
    onProgress,
    onLoadedMetadata,
    onPlayable,
    onSeeked,
    onTrackListChanged
  };
}
