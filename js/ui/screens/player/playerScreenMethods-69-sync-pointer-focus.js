/* eslint-disable no-unused-vars */
import * as internals from "./playerScreenContext.js";
import { ratioForShell } from "./progressScrub.js";

export function createPlayerScreenMethods69() {
  const { SUBTITLE_LANGUAGE_OFF_KEY, clamp } = internals;

  return {
    syncPointerFocus(target) {
      const nextEpisodeNode = target?.closest?.("[data-player-pointer-action='nextEpisode']");
      if (nextEpisodeNode && this.isNextEpisodeCardFocusable()) {
        this.stickyProgressFocus = false;
        this.autoHideControlsAfterSeek = false;
        this.controlFocusZone = "nextEpisode";
        this.resetControlsAutoHide();
        this.renderControlButtons();
        this.syncNextEpisodeCardFocusState();
        return;
      }

      const skipIntroNode = target?.closest?.("[data-player-pointer-action='skipIntro']");
      if (skipIntroNode && this.isSkipIntroButtonFocusable()) {
        this.stickyProgressFocus = false;
        this.autoHideControlsAfterSeek = false;
        this.controlFocusZone = "skipIntro";
        this.resetControlsAutoHide();
        this.renderControlButtons();
        this.syncSkipIntroFocusState();
        return;
      }

      const controlButton = target?.closest?.(".player-control-btn[data-action]");
      if (controlButton) {
        const buttons = Array.from(this.uiRefs?.controlButtons?.querySelectorAll?.(".player-control-btn[data-action]") || []);
        const index = buttons.indexOf(controlButton);
        if (index >= 0) {
          this.stickyProgressFocus = false;
          this.autoHideControlsAfterSeek = false;
          this.controlFocusZone = "buttons";
          this.controlFocusIndex = index;
          this.resetControlsAutoHide();
        }
        return;
      }

      if (target?.closest?.(".player-progress-shell")) {
        this.stickyProgressFocus = true;
        this.controlFocusZone = "progress";
        this.resetControlsAutoHide();
        return;
      }

      const sourcesNode = target?.closest?.("[data-sources-zone]");
      if (sourcesNode && this.sourcesPanelVisible) {
        this.sourcesFocus = {
          zone: sourcesNode.dataset.sourcesZone || "filter",
          index: Number(sourcesNode.dataset.sourcesIndex || 0)
        };
        return;
      }

      const subtitleNode = target?.closest?.("[data-subtitle-rail]");
      if (subtitleNode && this.subtitleDialogVisible) {
        this.subtitleFocusedRail = subtitleNode.dataset.subtitleRail || "language";
        const index = Number(subtitleNode.dataset.subtitleIndex || 0);
        if (this.subtitleFocusedRail === "language") {
          this.subtitleLanguageRailIndex = index;
          this.subtitleFocusedLanguageKey = this.getSubtitleLanguageRailItems()[index]?.key || SUBTITLE_LANGUAGE_OFF_KEY;
          this.syncSubtitleOptionIndexForFocusedLanguage();
        } else if (this.subtitleFocusedRail === "options") {
          this.subtitleOptionRailIndex = index;
          this.rememberSubtitleOptionFocus(
            this.getSelectedSubtitleLanguageKey(),
            this.getSubtitleOptionsForLanguage(this.getSelectedSubtitleLanguageKey()),
            index
          );
        } else {
          this.subtitleStyleRailIndex = index;
          this.subtitleStyleControlSide =
            String(subtitleNode.dataset.subtitleStyleAction || "").toLowerCase() === "increase" ? "plus" : "minus";
        }
        return;
      }

      const audioNode = target?.closest?.("[data-audio-column]");
      if (audioNode && this.audioDialogVisible) {
        this.audioFocusedColumn = audioNode.dataset.audioColumn || "tracks";
        const index = Number(audioNode.dataset.audioIndex || 0);
        if (this.audioFocusedColumn === "tracks") {
          this.audioDialogIndex = index;
        } else {
          this.audioMixFocusIndex = index;
        }
        return;
      }

      const speedNode = target?.closest?.("[data-speed-index]");
      if (speedNode && this.speedDialogVisible) {
        this.speedDialogIndex = Number(speedNode.dataset.speedIndex || 0);
        return;
      }

      const episodeAction = target?.closest?.("[data-episode-action]");
      if (episodeAction && this.episodePanelVisible) {
        const zone = episodeAction.dataset.episodeAction;
        if (episodeAction.disabled) return;
        if (this.episodePanelMode === "streams") this.episodePanelStreamFocus = { zone: "close", index: 0 };
        else this.focusEpisodePanelPointer(episodeAction, zone);
        return;
      }

      const episodeStreamAction = target?.closest?.("[data-episode-stream-action]");
      if (episodeStreamAction && this.episodePanelVisible) {
        this.episodePanelStreamFocus = {
          zone: "actions",
          index: episodeStreamAction.dataset.episodeStreamAction === "reload" ? 1 : 0
        };
        return;
      }

      const episodeStreamFilter = target?.closest?.("[data-episode-stream-filter-index]");
      if (episodeStreamFilter && this.episodePanelVisible) {
        this.episodePanelStreamFocus = {
          zone: "filters",
          index: Number(episodeStreamFilter.dataset.episodeStreamFilterIndex || 0)
        };
        return;
      }

      const episodeStreamNode = target?.closest?.("[data-episode-stream-index]");
      if (episodeStreamNode && this.episodePanelVisible) {
        this.episodePanelStreamFocus = {
          zone: "streams",
          index: Number(episodeStreamNode.dataset.episodeStreamIndex || 0)
        };
        return;
      }

      const seasonToggle = target?.closest?.("[data-episode-season-toggle]");
      const seasonOption = target?.closest?.("[data-episode-season-option]");
      if ((seasonToggle || seasonOption) && this.episodePanelVisible) {
        if (seasonOption) this.episodeSeasonMenuIndex = Number(seasonOption.dataset.episodeSeasonOption);
        this.focusEpisodePanelPointer(seasonOption || seasonToggle, "seasons");
        return;
      }

      const episodeNode = target?.closest?.("[data-episode-index]");
      if (episodeNode && this.episodePanelVisible) {
        this.episodePanelIndex = Number(episodeNode.dataset.episodeIndex || 0);
        this.focusEpisodePanelPointer(episodeNode, "episodes");
      }
    },
    focusEpisodePanelPointer(node, zone) {
      this.episodePanelFocusZone = zone;
      const panel = this.uiRefs?.root?.querySelector("#episodeSidePanel");
      panel?.querySelectorAll(".focused").forEach((entry) => entry.classList.toggle("focused", entry === node));
      node.classList.add("focused");
    },
    seekProgressFromPointer(event, target) {
      if (!this.isSeekBarAvailable()) return false;
      const shell = target?.closest?.(".player-progress-shell") || this.uiRefs?.progressShell;
      const ratio = ratioForShell(shell, event?.clientX);
      if (ratio == null) {
        return false;
      }
      return this.seekProgressToRatio(ratio);
    },
    seekProgressToRatio(ratio) {
      if (!this.isSeekBarAvailable()) return false;
      const duration = this.getPlaybackDurationSeconds();
      if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(ratio)) {
        return false;
      }
      this.seekPreviewSeconds = null;
      this.seekRepeatCount = 0;
      if (!this.userSeekTo(duration * clamp(ratio, 0, 1))) return false;
      this.resetControlsAutoHide();
      return true;
    },
    /** Salto pedido pela pessoa (barra, capitulo, celular): vale a regra da watch party. */
    userSeekTo(seconds) {
      this.userSoughtDuringStartup = true;
      const requestedMs = Math.round(Number(seconds) * 1000);
      const targetMs = this.partyUserSeekTarget ? this.partyUserSeekTarget(requestedMs) : requestedMs;
      if (targetMs == null) return false;
      this.seekPlaybackSeconds(targetMs / 1000);
      this.publishPartyPlayback?.({ positionMs: targetMs });
      return true;
    },
    onPointerMove() {
      // Um toque gera um mousemove falso antes do click: os controles abriam
      // aqui e o click logo em seguida os fechava (B178).
      if (
        globalThis.document?.documentElement?.getAttribute?.("data-desktop-web") === "1" &&
        globalThis.matchMedia?.("(hover: none) and (pointer: coarse)")?.matches
      ) {
        return;
      }
      const now = Date.now();
      if (now - Number(this._lastPointerMoveAt || 0) < 120) {
        return;
      }
      this._lastPointerMoveAt = now;
      if (this.isExternalFrameMode() || this.isStartupErrorVisible() || this.isPostPlayVisible()) {
        return;
      }
      if (!this.controlsVisible && !this.isDialogOpen()) {
        this.setControlsVisible(true, { focus: false });
        return;
      }
      if (this.controlsVisible) {
        this.resetControlsAutoHide();
      }
    },
    onPointerSurfaceActivate(target) {
      if (!target || this.isExternalFrameMode()) {
        return false;
      }
      // So os botoes do aviso respondem, senao o timer de 60 s fecha o player depois.
      if (this.stillWatchingPromptVisible) {
        return true;
      }
      if (this.isDialogOpen() && target === this.uiRefs?.modalBackdrop) {
        this.consumeBackRequest();
        return true;
      }
      if (this.isDialogOpen() || this.isStartupErrorVisible() || this.isPostPlayVisible()) {
        return false;
      }
      // The control layer (#playerUiRoot) covers the video, so a tap on the
      // picture lands on it, not on the <video>. Any tap on the player that is
      // not on a button or panel counts as a tap on the picture (B28).
      const video = this.container?.querySelector?.("#videoPlayer");
      const onVideo = Boolean(video) && (target === video || target?.closest?.("#videoPlayer") === video);
      const onPlayer = onVideo || Boolean(target?.closest?.("#playerUiRoot"));
      if (!onPlayer) {
        return false;
      }
      const interactive = target.closest?.(
        "button, a, input, select, textarea, [data-action], .focusable, .player-modal, .player-sources-panel, .player-controls-bar, .player-progress-shell"
      );
      if (interactive) {
        return false;
      }
      // On desktop, clicking the video surface toggles Play/Pause.
      // On phones (data-layout="mobile"), tap toggles the controls (B28).
      const isPhoneLayout = globalThis?.document?.documentElement?.getAttribute("data-layout") === "mobile";
      if (!isPhoneLayout) {
        this.dismissPauseOverlay?.({ revealControls: false, focus: false });
        this.togglePause();
        this.renderControlButtons();
        this.setControlsVisible(true, { focus: false });
        this.resetControlsAutoHide();
        return true;
      }
      if (this.controlsVisible) {
        this.setControlsVisible(false, { focus: false });
        return true;
      }
      this.setControlsVisible(true, { focus: true });
      return true;
    },
    onPointerFocus(target) {
      if (this.isPostPlayVisible()) {
        const actionNode = target?.closest?.("[data-player-post-play-action]");
        if (actionNode && !actionNode.disabled) {
          this.postPlayFocusedAction = String(actionNode.dataset.playerPostPlayAction || "primary");
          this.uiRefs?.postPlay
            ?.querySelectorAll?.(".focusable.focused")
            ?.forEach((entry) => entry.classList.toggle("focused", entry === actionNode));
        }
        return;
      }
      if (this.subtitleTimingDialogVisible && target?.closest?.("#playerSubtitleTimingDialog")) {
        const cueNode = target.closest("[data-subtitle-timing-cue-index]");
        if (cueNode) {
          this.subtitleAutoSyncCueFocusIndex = Number(cueNode.dataset.subtitleTimingCueIndex || 0);
        }
        this.syncSubtitleTimingFocusDom({ focus: false, scroll: false });
        return;
      }
      if (this.subtitleDelayOverlayVisible && target?.closest?.("#playerSubtitleDelayOverlay")) {
        const delayNode = target.closest("[data-subtitle-delay-focus]");
        if (delayNode) {
          this.subtitleDelayFocusTarget = String(delayNode.dataset.subtitleDelayFocus || "slider");
          this.syncSubtitleDelayOverlayFocusDom({ focus: false });
        }
        return;
      }
      this.syncPointerFocus(target);
    }
  };
}
