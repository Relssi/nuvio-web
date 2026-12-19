import { handleListedStreamRedirect } from "./streamRedirectMetadata.js";
import { syncHtmlSubtitleClearance } from "./subtitleOverlayClearance.js";
import * as internals from "./playerScreenContext.js";
import { createPlayerVideoLifecycleHandlers } from "./playerVideoLifecycleHandlers.js";
import { createPlayerVideoEventHandlers } from "./playerVideoEventHandlers.js";
import { takeDownloadRequest } from "./pendingDownload.js";

export function createPlayerScreenMethods27() {
  return {
    bindVideoEvents() {
      const { PlayerController, Environment } = internals;
      const video = PlayerController.video;
      if (!video) {
        return;
      }
      // Idempotent bind: re-mounts/episode switches used to stack duplicate
      // timeupdate/subtitle/track handlers, multiplying per-frame work on
      // single-core Tizen. Unbind first; unbindVideoEvents is a no-op when empty.
      try {
        if (typeof this.unbindVideoEvents === "function") {
          this.unbindVideoEvents();
        }
      } catch (_) {}
      const isTizenAvPlayPlayback = () =>
        Boolean(Environment.isTizen() && typeof PlayerController.isUsingAvPlay === "function" && PlayerController.isUsingAvPlay());
      const lifecycleHandlers = createPlayerVideoLifecycleHandlers.call(this, video, isTizenAvPlayPlayback);
      const eventHandlers = createPlayerVideoEventHandlers.call(this, video, isTizenAvPlayPlayback);
      const {
        onWaiting,
        onAutoplayBlocked,
        onPlaying,
        onPause,
        onProgress,
        onTimeUpdate,
        onLoadedMetadata,
        onPlayable,
        onSeeked,
        onTrackListChanged
      } = lifecycleHandlers;
      const { onWebOsAudioTrackSelectionChanged, onAvPlaySubtitleChange, onError } = eventHandlers;
      const clearHdrAwaitingStreamStartIfReady = () => {
        if (
          this.hdrAwaitingStreamStart &&
          this.hdrAwaitingStreamStart !== "pending-bootstrap" &&
          !PlayerController.playbackTeardownPendingToken
        ) {
          this.hdrAwaitingStreamStart = false;
        }
      };
      const bindings = [
        [
          "webosexactseekvisual",
          (event) => {
            if (!Environment.isWebOS() || !this.seekLoading) return;
            this.seekLoadingVisualComplete = event.detail?.moving === true;
            this.updateLoadingVisibility();
          }
        ],
        ["streamredirect", (event) => handleListedStreamRedirect(this, PlayerController, event.detail)],
        ["waiting", onWaiting],
        ["playing", onPlaying],
        ["autoplayblocked", onAutoplayBlocked],
        // "Baixar" on the title page (phones).
        ["playing", () => takeDownloadRequest() && void this.downloadCurrentStream?.()],
        ["error", onError],
        ["pause", onPause],
        ["progress", onProgress],
        ["timeupdate", onTimeUpdate],
        ["loadedmetadata", onLoadedMetadata],
        [
          "loadedmetadata",
          () => {
            if (Environment.isBrowser()) this.renderControlButtons();
          }
        ],
        ["webkitpresentationmodechanged", () => this.renderControlButtons()],
        ["enterpictureinpicture", () => this.renderControlButtons()],
        ["leavepictureinpicture", () => this.renderControlButtons()],
        ["loadeddata", onPlayable],
        [
          "loadeddata",
          () => {
            if (Environment.isBrowser()) this.renderControlButtons();
          }
        ],
        ["canplay", onPlayable],
        ["seeked", onSeeked],
        [
          "avplaybufferingstart",
          () => {
            if (this.isStartupErrorVisible?.()) return;
            clearHdrAwaitingStreamStartIfReady();
            this.syncHdrPresentation?.({ recheck: false, deferSubtitleRefresh: true });
          }
        ],
        [
          "avplayprepared",
          () => {
            if (this.isStartupErrorVisible?.()) return;
            clearHdrAwaitingStreamStartIfReady();
            this.syncHdrPresentation?.({ recheck: true });
          }
        ],
        [
          "avplaybeforeplay",
          () => {
            if (this.isStartupErrorVisible?.()) return;
            clearHdrAwaitingStreamStartIfReady();
            this.syncHdrPresentation?.({ recheck: true, beforeAvPlayStart: true });
          }
        ],
        ["avplaytrackschanged", onTrackListChanged],
        ["avplaysubtitlechange", onAvPlaySubtitleChange],
        ["webosaudiotrackselectionchanged", onWebOsAudioTrackSelectionChanged],
        [
          "webosaudioconversionchanged",
          () => {
            this.invalidateTrackDialogCaches();
            this.renderAudioDialog();
            this.updateLoadingVisibility();
          }
        ],
        [
          "tizenaudioconversionchanged",
          () => {
            this.invalidateTrackDialogCaches();
            this.renderAudioDialog();
            this.updateLoadingVisibility();
          }
        ],
        ["hlstrackschanged", onTrackListChanged],
        ["dashtrackschanged", onTrackListChanged]
      ];

      bindings.forEach(([eventName, handler]) => {
        video.addEventListener(eventName, handler);
        this.videoListeners.push({ target: video, eventName, handler });
      });

      if (typeof window?.addEventListener === "function") {
        let lastPortrait = window.innerHeight >= window.innerWidth;
        const onViewportResize = () => {
          // Turning the phone with a panel open broke the layout on iPhone (B277):
          // close the open panels and put the player back in place; one tap on the
          // gear opens it again, laid out for the new orientation.
          const portrait = window.innerHeight >= window.innerWidth;
          if (portrait !== lastPortrait) {
            lastPortrait = portrait;
            if (this.sourcesPanelVisible) this.closeSourcesPanel?.();
            if (this.subtitleDialogVisible) this.closeSubtitleDialog?.();
            for (const id of ["player", "playerUiRoot"]) {
              const node = document.getElementById(id);
              if (node) {
                node.scrollLeft = 0;
                node.scrollTop = 0;
              }
            }
          }
          this.applyAspectMode({ showToast: false });
          // applyAspectMode() restores the playback surface. Invalidate the
          // post-play mode before re-applying the Android mini-window geometry.
          this.cancelPostPlayPlayerSurfaceAnimation();
          const viewport = PlayerController.getCssPlayerViewportSize?.() || {
            width: 1920,
            height: 1080
          };
          if (this.isPostPlayVisible()) {
            this.postPlayPlayerSurfaceStateKey = "";
            this.postPlayPlayerSurfaceRect = {
              x: 0,
              y: 0,
              width: Math.max(1, Math.round(Number(viewport.width || 1920))),
              height: Math.max(1, Math.round(Number(viewport.height || 1080)))
            };
          }
          this.syncPostPlayPlayerSurface(this.getPostPlayState());
          syncHtmlSubtitleClearance(this);
        };
        window.addEventListener("resize", onViewportResize);
        this.videoListeners.push({
          target: window,
          eventName: "resize",
          handler: onViewportResize
        });
      }

      const trackTargets = [this.getVideoTextTrackList(), this.getVideoAudioTrackList()].filter(Boolean);
      trackTargets.forEach((target) => {
        if (typeof target.addEventListener !== "function") {
          return;
        }
        ["addtrack", "removetrack", "change"].forEach((eventName) => {
          target.addEventListener(eventName, onTrackListChanged);
          this.videoListeners.push({ target, eventName, handler: onTrackListChanged });
        });
      });
    }
  };
}
