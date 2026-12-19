/* eslint-disable no-unused-vars */
import * as internals from "./playerScreenContext.js";
import { isDubPanelOpen, toggleDubPanel } from "./playerDubAudio.js";

export function createPlayerScreenMethods70() {
  const { PlayerController, Router, t } = internals;

  return {
    async onPointerActivate(target, event) {
      if (!target || this.isExternalFrameMode()) {
        return false;
      }
      this.syncPointerFocus(target);

      if (this.isPostPlayVisible() && this.handlePostPlayPointer(target, event)) {
        return true;
      }

      if (this.subtitleTimingDialogVisible && this.handleSubtitleTimingDialogPointer(target)) {
        return true;
      }

      if (this.subtitleDelayOverlayVisible && this.handleSubtitleDelayOverlayPointer(target)) {
        return true;
      }

      const errorAction = target.closest?.("[data-player-error-action]");
      if (errorAction && this.isStartupErrorVisible()) {
        const action = String(errorAction.dataset.playerErrorAction || "");
        if (action === "playWithoutAudio") {
          await this.playCurrentStreamWithoutAudio?.();
          return true;
        }
        if (action === "back") {
          this.navigateBackToStreamScreen();
          return true;
        }
        return false;
      }

      if (target.closest?.("[data-player-pointer-action='resumePause']")) {
        this.dismissPauseOverlay?.({ revealControls: false, focus: false });
        if (this.paused) {
          this.togglePause();
          this.renderControlButtons();
        }
        return true;
      }

      if (target.closest?.("[data-player-pointer-action='back']")) {
        if (!this.navigateBackToStreamScreen()) {
          Router.back();
        }
        return true;
      }

      if (target.closest?.("[data-player-pointer-action='home']")) {
        Router.navigate("home");
        return true;
      }

      if (target.closest?.("[data-player-pointer-action='tutorial']")) {
        const { startPlayerCoach } = await import("../../onboarding/playerCoachTour.js");
        startPlayerCoach(this, { force: true });
        return true;
      }

      if (target.closest?.("[data-player-pointer-action='skipIntro']")) {
        return this.skipActiveInterval();
      }

      if (target.closest?.("[data-player-pointer-action='nextEpisode']")) {
        this.nextEpisodeSkipCountdown = true;
        await this.playNextEpisode({ userInitiated: true });
        return true;
      }

      if (target.closest?.("[data-player-pointer-action='stillWatchingContinue']")) {
        await this.onStillWatchingContinue();
        return true;
      }

      if (target.closest?.("[data-player-pointer-action='stillWatchingExit']")) {
        this.onDismissStillWatchingPrompt();
        return true;
      }

      if (target.closest?.(".player-progress-shell")) {
        return this.seekProgressFromPointer(event, target);
      }

      const controlButton = target.closest?.(".player-control-btn[data-action]");
      if (controlButton) {
        if (controlButton.dataset.action !== "muteToggle") {
          this.volumePopupOpen = false;
          this.syncVolumePopup?.();
        }
        this.performControlAction(controlButton.dataset.action || "");
        this.resetControlsAutoHide();
        return true;
      }

      const sourcesNode = target.closest?.("[data-sources-zone]");
      if (sourcesNode && this.sourcesPanelVisible) {
        await this.activateSourcesFocus();
        return true;
      }

      const chaptersNode = target.closest?.("[data-chapters-action], [data-chapters-index]");
      if (chaptersNode && this.chaptersPanelVisible) {
        if (String(chaptersNode.dataset.chaptersAction || "") === "close") {
          this.closeChaptersPanel();
          return true;
        }
        const chapterIndex = Number(chaptersNode.dataset.chaptersIndex);
        if (Number.isFinite(chapterIndex)) {
          this.chaptersFocusIndex = chapterIndex;
          this.activateChaptersFocus();
        }
        return true;
      }

      const subtitleStep = target.closest?.("[data-subtitle-style-action]");
      if (subtitleStep && this.subtitleDialogVisible) {
        const styleItems = this.getSubtitleStyleControls();
        const styleIndex = Number(subtitleStep.dataset.subtitleIndex);
        const styleItem = styleItems[styleIndex];
        if (styleItem && !styleItem.disabled) {
          this.subtitleStyleRailIndex = styleIndex;
          const side = String(subtitleStep.dataset.subtitleStyleAction || "").toLowerCase() === "increase" ? "plus" : "minus";
          this.subtitleStyleControlSide = side;
          this.adjustSubtitleStyleControl(styleItem.id, this.getSubtitleStyleControlDelta(side));
        }
        return true;
      }

      const subtitleOffNode = target.closest?.("[data-subtitle-dialog-action='off']");
      if (subtitleOffNode && this.subtitleDialogVisible) {
        const offEntry = this.getSubtitleEntries("builtIn").find((entry) => entry.off || entry.id === "subtitle-off") || {
          id: "subtitle-off",
          trackIndex: -1
        };
        this.subtitleFocusedRail = "language";
        this.subtitleLanguageRailIndex = 0;
        this.subtitleFocusedLanguageKey = "__off__";
        this.applySubtitleEntry(offEntry);
        this.rememberSubtitleTrackSelection({
          sourceType: "off",
          languageKey: "__off__",
          entry: offEntry
        });
        this.closeSubtitleDialog();
        return true;
      }

      // "X" on the audio and speed menus (B44): phones have no Back key.
      const dialogCloseNode = target.closest?.("[data-player-dialog-close]");
      if (dialogCloseNode) {
        const kind = dialogCloseNode.getAttribute("data-player-dialog-close");
        if (kind === "audio" && this.audioDialogVisible) this.closeAudioDialog();
        if (kind === "speed" && this.speedDialogVisible) this.closeSpeedDialog();
        return true;
      }

      const subtitleCloseNode = target.closest?.("[data-subtitle-dialog-action='close']");
      if (subtitleCloseNode && this.subtitleDialogVisible) {
        this.closeSubtitleDialog();
        return true;
      }

      const subtitleDelayNode = target.closest?.("[data-subtitle-delay-action='open']");
      if (subtitleDelayNode && this.subtitleDialogVisible && subtitleDelayNode.getAttribute("aria-disabled") !== "true") {
        this.showSubtitleDelayOverlay();
        return true;
      }

      const subtitleNode = target.closest?.("[data-subtitle-rail]");
      if (subtitleNode && this.subtitleDialogVisible) {
        this.subtitleFocusedRail = subtitleNode.dataset.subtitleRail || "language";
        const index = Number(subtitleNode.dataset.subtitleIndex || 0);
        if (this.subtitleFocusedRail === "language") {
          this.subtitleLanguageRailIndex = index;
          this.subtitleFocusedLanguageKey = subtitleNode.dataset.subtitleKey || "__off__";
        } else if (this.subtitleFocusedRail === "options") {
          this.subtitleOptionRailIndex = index;
        } else {
          this.subtitleStyleRailIndex = index;
        }
        return this.handleSubtitleDialogKey({ keyCode: 13 });
      }

      const audioStep = target.closest?.("[data-audio-step]");
      if (audioStep && this.audioDialogVisible) {
        this.activateAudioControl(Number(audioStep.dataset.audioStep || 1));
        return true;
      }

      const audioNode = target.closest?.("[data-audio-column]");
      if (audioNode && this.audioDialogVisible) {
        const column = audioNode.dataset.audioColumn || this.audioFocusedColumn;
        this.audioFocusedColumn = column;
        if (column === "tracks") {
          const trackIndex = Number(audioNode.dataset.audioIndex);
          this.audioDialogIndex = Number.isFinite(trackIndex) ? trackIndex : this.audioDialogIndex;
          this.applyAudioTrack(this.audioDialogIndex, {
            rememberSelection: true
          });
        } else {
          this.activateAudioControl(this.audioMixFocusIndex === 0 ? 1 : 0);
        }
        return true;
      }

      const speedNode = target.closest?.("[data-speed-index]");
      if (speedNode && this.speedDialogVisible) {
        const speedOptions = this.getPlaybackSpeedOptions();
        this.applyPlaybackSpeed(speedOptions[this.speedDialogIndex] || 1);
        return true;
      }

      const seasonToggle = target.closest?.("[data-episode-season-toggle]");
      if (seasonToggle && this.episodePanelVisible) {
        this.toggleEpisodeSeasonMenu();
        return true;
      }
      const seasonOption = target.closest?.("[data-episode-season-option]");
      if (seasonOption && this.episodePanelVisible) {
        this.selectEpisodeSeason(Number(seasonOption.dataset.episodeSeasonOption));
        return true;
      }
      const episodeNavNode = target.closest?.("[data-episode-action='previous'], [data-episode-action='next']");
      if (episodeNavNode && this.episodePanelVisible) {
        this.moveEpisodePanel(episodeNavNode.dataset.episodeAction === "previous" ? -1 : 1);
        return true;
      }

      const episodeCloseNode = target.closest?.("[data-episode-action='close']");
      if (episodeCloseNode && this.episodePanelVisible) {
        this.hideEpisodePanel();
        return true;
      }

      const episodeStreamAction = target.closest?.("[data-episode-stream-action]");
      if (episodeStreamAction && this.episodePanelVisible) {
        await this.activateEpisodeStreamFocus();
        return true;
      }

      const episodeStreamFilter = target.closest?.("[data-episode-stream-filter-index]");
      if (episodeStreamFilter && this.episodePanelVisible) {
        await this.activateEpisodeStreamFocus();
        return true;
      }

      const episodeStreamNode = target.closest?.("[data-episode-stream-index]");
      if (episodeStreamNode && this.episodePanelVisible) {
        await this.activateEpisodeStreamFocus();
        return true;
      }

      const episodeSeasonNode = target.closest?.("[data-episode-season-index]");
      if (episodeSeasonNode && this.episodePanelVisible) {
        this.episodePanelFocusZone = "episodes";
        this.renderEpisodePanel();
        return true;
      }

      const episodeNode = target.closest?.("[data-episode-index]");
      if (episodeNode && this.episodePanelVisible) {
        await this.playEpisodeFromPanel();
        return true;
      }

      return false;
    },
    switchPlaybackEngine() {
      const targetEngine =
        typeof PlayerController.getAlternativePlaybackEngine === "function"
          ? PlayerController.getAlternativePlaybackEngine(this.activePlaybackUrl)
          : null;
      if (!targetEngine || !this.activePlaybackUrl) {
        this.showAspectToast(t("player_engine_switch_unavailable", {}, "No alternate player engine"));
        return;
      }
      this.showAspectToast(t("player_engine_switching_title", {}, "Switching player"));
      void this.playStreamByUrl(this.activePlaybackUrl, {
        preservePlaybackState: true,
        resetSilentAudioState: false,
        forceEngine: targetEngine
      });
    },
    hasBackDismissableOverlay() {
      return Boolean(
        this.postPlaySynopsisVisible ||
        this.postPlayManualDialogVisible ||
        this.stillWatchingPromptVisible ||
        this.seekOverlayVisible ||
        this.seekPreviewSeconds != null ||
        (!this.controlsVisible && this.isNextEpisodeCardVisible()) ||
        this.partyPanelVisible ||
        this.sourcesPanelVisible ||
        this.chaptersPanelVisible ||
        this.subtitleTimingDialogVisible ||
        this.subtitleDelayOverlayVisible ||
        this.subtitleDialogVisible ||
        this.audioDialogVisible ||
        this.speedDialogVisible ||
        this.episodePanelVisible ||
        this.moreActionsVisible ||
        this.pauseOverlayVisible ||
        this.pauseOverlayTimer
      );
    },
    consumeBackRequest() {
      // Back is routed here by the focus engine, never to onKeyDown.
      if (isDubPanelOpen()) {
        toggleDubPanel(this);
        return true;
      }
      if (this.streamInfoVisible) {
        this.closeStreamInfo();
        return true;
      }
      if (this.chaptersPanelVisible) {
        this.closeChaptersPanel();
        return true;
      }
      if (this.isStartupErrorVisible()) {
        const backResult = this.navigateBackToStreamScreen();
        if (backResult) {
          return backResult;
        }
        Router.back();
        return true;
      }

      const postPlayState = this.getPostPlayState();
      if (postPlayState.isTrailerPlaying) {
        this.postPlayRecommendationController?.onTrailerEnded?.();
        return true;
      }
      if (this.postPlayManualDialogVisible) {
        this.invokePostPlayAction("manualCancel");
        return true;
      }
      if (this.postPlaySynopsisVisible) {
        this.invokePostPlayAction("synopsisClose");
        return true;
      }
      if (postPlayState.isVisible && postPlayState.canReturnToPlayer && !this.postPlayPlaybackEnded) {
        return this.returnToPlayerFromPostPlay();
      }
      if (postPlayState.isVisible || postPlayState.isLoadingRecommendation) {
        this.postPlayNaturalEndPending = false;
        this.postPlayPlaybackEnded = false;
        this.postPlayRecommendationController?.stop?.();
        return this.navigateBackToStreamScreen();
      }

      if (this.stillWatchingPromptVisible) {
        return this.onDismissStillWatchingPrompt();
      }

      if (this.seekOverlayVisible || this.seekPreviewSeconds != null) {
        this.cancelSeekPreview({ commit: false });
        return true;
      }

      if (!this.controlsVisible && this.isNextEpisodeCardVisible()) {
        this.dismissNextEpisodeCard({ revealControls: true, armExitOnNextBack: true });
        return true;
      }

      if (!this.controlsVisible && this.activeSkipInterval && !this.skipIntervalDismissed) {
        this.skipIntervalDismissed = true;
        this.skipIntroAutoHidden = false;
        this.stopSkipIntroCountdownAnimation();
        this.renderSkipIntroButton();
        return true;
      }

      if (this.partyPanelVisible) {
        this.dismissPartyPanel();
        return true;
      }

      if (this.sourcesPanelVisible) {
        this.closeSourcesPanel();
        return true;
      }

      if (this.subtitleTimingDialogVisible) {
        this.dismissSubtitleTimingDialog();
        return true;
      }

      if (this.subtitleDelayOverlayVisible) {
        this.hideSubtitleDelayOverlay();
        return true;
      }

      if (this.subtitleDialogVisible) {
        if (this.subtitlePanelPage && this.subtitlePanelPage !== "languages") {
          this.subtitlePanelPage = "languages";
          this.renderSubtitleDialog();
          return true;
        }
        this.closeSubtitleDialog();
        return true;
      }

      if (this.audioDialogVisible) {
        this.closeAudioDialog();
        return true;
      }

      if (this.speedDialogVisible) {
        this.closeSpeedDialog();
        return true;
      }

      if (this.episodePanelVisible) {
        if (this.episodePanelMode === "streams") {
          this.closeEpisodeStreamsView();
        } else {
          this.hideEpisodePanel();
        }
        return true;
      }

      if (this.moreActionsVisible) {
        this.moreActionsVisible = false;
        this.renderControlButtons();
        this.focusFirstControl();
        return true;
      }

      if (this.pauseOverlayVisible || this.pauseOverlayTimer) {
        this.dismissPauseOverlay({ revealControls: false, focus: false });
      }

      if (this.loadingVisible && !this.hasPresentedPlaybackFrame) {
        return this.navigateBackToStreamScreen();
      }

      // Match Android TV: when the on screen controls are showing, Back hides
      // them and keeps the video playing. The player only leaves on a Back press
      // once the controls are already hidden.
      if (this.controlsVisible && !this.nextEpisodeBackExitArmed) {
        this.setControlsVisible(false, { focus: false });
        return true;
      }

      this.nextEpisodeBackExitArmed = false;
      return this.navigateBackToStreamScreen();
    }
  };
}
