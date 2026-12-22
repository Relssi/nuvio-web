/* eslint-disable no-unused-vars */
import * as internals from "./playerScreenContext.js";
import { toggleBrowserFullscreen } from "./browserFullscreen.js";
import { togglePictureInPicture } from "./playerPictureInPicture.js";
import { buildDownloadOptions } from "./downloadOptions.js";
import { downloadFilename } from "../../../core/downloads/downloadFile.js";
import { toggleDubAudio, toggleDubPanel } from "./playerDubAudio.js";
import { computeOpenSubtitlesHash } from "../../../core/player/openSubtitlesHash.js";
import { openStreamWindow } from "./playerStreamWindow.js";

export function createPlayerScreenMethods68() {
  const {
    PlayerController,
    Environment,
    DirectDebridResolver,
    subtitleRepository,
    PlayerSettingsStore,
    subtitleLabel,
    normalizeTrackLanguageCode,
    clamp,
    normalizeSubtitleLanguageKey
  } = internals;

  return {
    async loadSubtitles() {
      const requestToken = (this.subtitleLoadToken || 0) + 1;
      this.subtitleLoadToken = requestToken;
      this.subtitleLoading = true;

      const sidecarSubtitles = this.collectStreamSidecarSubtitles();
      let subtitleLookup = this.buildSubtitleLookupContext();
      const playbackUrl = String(this.activePlaybackUrl || "").trim();
      const currentCandidate = typeof this.getCurrentStreamCandidate === "function" ? this.getCurrentStreamCandidate() : null;
      // Android TV computes the OpenSubtitles hash only when the stream did not carry one,
      // and sends it with the same subtitle request.
      if (
        subtitleLookup.id &&
        subtitleLookup.type &&
        !subtitleLookup.videoHash &&
        playbackUrl &&
        !this.isCurrentSourceLikelyHls?.(playbackUrl, currentCandidate) &&
        !this.isCurrentSourceLikelyDash?.(playbackUrl, currentCandidate)
      ) {
        const computed = await computeOpenSubtitlesHash(
          playbackUrl,
          typeof this.getCurrentStreamRequestHeaders === "function" ? this.getCurrentStreamRequestHeaders(currentCandidate) : {}
        );
        if (requestToken === this.subtitleLoadToken && computed) {
          this.subtitleLookupHash = { url: playbackUrl, ...computed };
          subtitleLookup = this.buildSubtitleLookupContext();
        }
      }
      if (requestToken !== this.subtitleLoadToken) {
        return;
      }
      try {
        this.subtitles = this.mergeSubtitleCandidates(sidecarSubtitles, []);
        this.refreshTrackDialogs();

        let repositorySubtitles = [];

        try {
          if (subtitleLookup.id && subtitleLookup.type) {
            repositorySubtitles = await subtitleRepository.getSubtitles(
              subtitleLookup.type,
              subtitleLookup.id,
              subtitleLookup.videoId || null,
              {
                season: subtitleLookup.season,
                episode: subtitleLookup.episode,
                title: subtitleLookup.title,
                year: subtitleLookup.year,
                videoHash: subtitleLookup.videoHash || null,
                videoSize: subtitleLookup.videoSize || null,
                filename: subtitleLookup.filename || null
              }
            );
          }
        } catch (error) {
          console.error("Subtitle fetch failed", error);
        }

        if (requestToken !== this.subtitleLoadToken) {
          return;
        }

        const subtitleSettings = PlayerSettingsStore.get();
        const preferredOnly = Boolean(subtitleSettings.subtitleStyle?.showOnlyPreferredLanguages);
        if (preferredOnly) {
          const preferredTargets = new Set(this.getStartupPreferredSubtitleLanguageTargets());
          repositorySubtitles = repositorySubtitles.filter((entry) => {
            const language = normalizeSubtitleLanguageKey(entry?.lang || entry?.language || entry?.languageCode || "");
            return Array.from(preferredTargets).some((target) => {
              if (language === target) return true;
              if (target === "pt" || target === "es") return false;
              return language.startsWith(`${target}-`);
            });
          });
        }

        this.subtitles = this.mergeSubtitleCandidates(sidecarSubtitles, repositorySubtitles);
        if (this.subtitleDialogVisible && this.subtitleDialogTab === "builtIn") {
          const builtInBoundary = this.resolveBuiltInSubtitleBoundary(this.getTextTracks());
          if (builtInBoundary <= 0 && this.subtitles.length > 0) {
            this.subtitleDialogTab = "addons";
            this.subtitleDialogIndex = 0;
          }
        }
        this.refreshTrackDialogs();
      } catch (error) {
        console.error("Subtitle attach failed", error);
        this.subtitles = this.mergeSubtitleCandidates(sidecarSubtitles, []);
        this.refreshTrackDialogs();
      } finally {
        if (requestToken === this.subtitleLoadToken) {
          this.subtitleLoading = false;
          this.refreshTrackDialogs();
          this.reapplyPendingWebOsAddonSubtitle?.();
        }
      }
    },
    attachExternalSubtitles() {
      const video = PlayerController.video;
      if (!video) {
        return;
      }

      this.clearMountedExternalSubtitleTracks();

      this.builtInSubtitleCount = this.getTextTracks().length;
      const usingAvPlay = typeof PlayerController.isUsingAvPlay === "function" ? PlayerController.isUsingAvPlay() : false;
      if (usingAvPlay) {
        return;
      }

      this.subtitles.forEach((subtitle, index) => {
        if (!subtitle.url) {
          return;
        }
        const subtitleId = subtitle.id || subtitle.url || `subtitle-${index}`;
        const track = document.createElement("track");
        track.kind = "subtitles";
        track.label = subtitle.lang || subtitleLabel(index);
        track.srclang = normalizeTrackLanguageCode(subtitle.lang) || "und";
        track.src = subtitle.url;
        track.default = false;
        track.setAttribute("data-addon-subtitle-id", subtitleId);
        video.appendChild(track);
        this.externalTrackNodes.push(track);
      });
    },
    moveControlFocus(delta) {
      const controls = this.getControlDefinitions();
      if (!controls.length) {
        return;
      }
      this.stickyProgressFocus = false;
      this.autoHideControlsAfterSeek = false;
      if (this.controlFocusZone === "progress") {
        this.controlFocusZone = "buttons";
        this.controlFocusIndex = delta < 0 ? 0 : 0;
        this.syncControlFocusDom();
        return;
      }
      const nextIndex = clamp(this.controlFocusIndex + delta, 0, controls.length - 1);
      this.controlFocusZone = "buttons";
      this.controlFocusIndex = nextIndex;
      this.volumePopupOpen = controls[nextIndex]?.action === "muteToggle";
      this.syncControlFocusDom();
      this.syncVolumePopup?.();
      this.resetControlsAutoHide();
    },
    performFocusedControl() {
      if (this.controlFocusZone === "progress") {
        this.cancelSeekPreview({ commit: true });
        this.resetControlsAutoHide();
        return;
      }
      if (this.controlFocusZone === "nextEpisode") {
        void this.playNextEpisode({ userInitiated: true });
        return;
      }
      const controls = this.getControlDefinitions();
      const current = controls[this.controlFocusIndex] || null;
      if (!current) {
        return;
      }
      this.performControlAction(current.action || "");
      this.resetControlsAutoHide();
    },
    performControlAction(action) {
      if (action === "playPreviousEpisode") {
        if (this.isPartyControlLocked?.()) {
          this.partyBlocksControl?.();
          return;
        }
        const current = this.episodes.find((episode) => this.isEpisodePanelCurrentEpisode(episode));
        const specials = current?.season != null && Number(current.season) === 0;
        const sequence = this.episodes.filter((episode) => (specials ? Number(episode?.season) === 0 : Number(episode?.season) > 0));
        const position = sequence.indexOf(current);
        const previousIndex = position > 0 ? this.episodes.indexOf(sequence[position - 1]) : -1;
        if (previousIndex >= 0) void this.playEpisodeFromPanel(null, { episodeIndex: previousIndex, fromControl: true });
        else this.userSeekTo?.(0);
        return;
      }
      if (action === "playPause") {
        this.togglePause();
        this.renderControlButtons();
        return;
      }

      if (action === "playNextEpisode") {
        void this.playNextEpisode({ userInitiated: true });
        return;
      }

      if (action === "stillWatchingContinue") {
        void this.onStillWatchingContinue();
        return;
      }

      if (action === "stillWatchingExit") {
        this.onDismissStillWatchingPrompt();
        return;
      }

      if (action === "subtitleDialog") {
        if (this.subtitleDialogVisible) {
          this.closeSubtitleDialog();
        } else {
          if (this.episodePanelVisible) this.hideEpisodePanel();
          this.openSubtitleDialog();
        }
        return;
      }

      if (action === "audioTrack") {
        if (this.audioDialogVisible) {
          this.closeAudioDialog();
        } else {
          this.openAudioDialog();
        }
        return;
      }

      if (action === "source") {
        if (this.sourcesPanelVisible) {
          this.closeSourcesPanel();
          return;
        }
        this.openSourcesPanel();
        return;
      }

      // The stream button opens the same window Episodes does (B99).
      if (action === "streamList") {
        void openStreamWindow(this);
        return;
      }

      if (action === "switchEngine") {
        this.switchPlaybackEngine();
        return;
      }

      if (action === "episodes") {
        this.toggleEpisodePanel();
        return;
      }

      if (action === "chapters") {
        this.toggleChaptersPanel();
        return;
      }

      if (action === "party") {
        this.togglePartyPanel();
        return;
      }

      if (action === "pictureInPicture") {
        void togglePictureInPicture(PlayerController.video).catch(() => {
          this.showAspectToast?.("A janela flutuante não está disponível para este vídeo.", 4000);
        });
        return;
      }

      if (action === "fullscreen") {
        void toggleBrowserFullscreen(PlayerController?.video || null);
        return;
      }

      if (action === "dubAudio") {
        void toggleDubAudio(this, PlayerController?.video || null);
        return;
      }

      if (action === "dubSettings") {
        toggleDubPanel(this);
        return;
      }

      if (action === "muteToggle") {
        this.volumePopupOpen = !this.volumePopupOpen;
        this.syncVolumePopup?.();
        return;
      }

      if (action === "download") {
        void this.downloadCurrentStream();
        return;
      }

      if (action === "streamInfo") {
        this.showStreamInfo();
        return;
      }
      if (action === "more") {
        this.stickyProgressFocus = false;
        this.moreActionsVisible = true;
        this.controlFocusZone = "buttons";
        this.controlFocusIndex = Math.max(
          0,
          this.getControlDefinitions().findIndex((entry) => ["speed", "aspect", "streamInfo"].includes(entry.action))
        );
        this.renderControlButtons();
        return;
      }

      if (action === "backFromMore") {
        this.stickyProgressFocus = false;
        this.moreActionsVisible = false;
        this.controlFocusZone = "buttons";
        this.controlFocusIndex = 0;
        this.renderControlButtons();
        return;
      }

      if (action === "speed") {
        this.openSpeedDialog();
        return;
      }

      if (action === "aspect") {
        this.cycleAspectMode();
        return;
      }
    },
    // Opens the downloads sheet for what is playing (B326/B327). The tap on a
    // download is the user's own, so the browser never blocks it.
    async downloadCurrentStream() {
      const candidate = this.getCurrentStreamCandidate?.() || (this.activePlaybackUrl ? { url: this.activePlaybackUrl } : null);
      if (!candidate) {
        this.showAspectToast?.("Nenhuma fonte ativa para download", 2200);
        return;
      }
      const context = {
        season: this.params?.season == null ? null : Number(this.params.season),
        episode: this.params?.episode == null ? null : Number(this.params.episode)
      };
      const streams = this.streamCandidates || [];
      const pool = streams.includes(candidate) ? streams : [candidate, ...streams];
      const load = ({ setStatus }) => buildDownloadOptions({ streams: pool, playing: candidate, context, onStatus: setStatus });
      try {
        if (Environment.isBrowser()) {
          const panel = await import("../../components/downloadsPanel.js");
          panel.installDownloadsPill();
          panel.openDownloadChooser({
            title: this.getPostPlayCurrentTitle?.() || "Download",
            subtitle: context.season != null && context.episode != null ? `T${context.season} E${context.episode}` : "",
            poster: this.params?.playerPosterUrl || this.params?.poster || "",
            context,
            media: {
              itemType: this.params?.itemType || (context.season != null ? "series" : "movie"),
              itemId: this.params?.itemId || "",
              videoId: this.params?.videoId || this.params?.itemId || "",
              title: this.params?.playerTitle || "",
              year: this.params?.playerReleaseYear || "",
              episodeTitle: this.params?.playerEpisodeTitle || ""
            },
            season:
              context.season != null && Array.isArray(this.params?.episodes)
                ? { number: context.season, episodes: this.params.episodes }
                : null,
            load
          });
          return;
        }
        this.showAspectToast?.("Verificando downloads disponíveis...", 1800);
        const { items, sawUnsupportedHls } = await load({ setStatus() {} });
        const first = items[0];
        if (!first) {
          this.showAspectToast?.(
            sawUnsupportedHls ? "Nenhuma fonte possui download direto (apenas HLS)" : "Nenhum download disponível encontrado",
            2600
          );
          return;
        }
        const anchor = document.createElement("a");
        anchor.href = first.url;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        anchor.download = downloadFilename({
          filename: first.filename,
          title: this.getPostPlayCurrentTitle?.(),
          context,
          media: { title: this.params?.playerTitle, year: this.params?.playerReleaseYear, episodeTitle: this.params?.playerEpisodeTitle }
        });
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        this.showAspectToast?.("Download iniciado", 2000);
      } catch (_) {
        this.showAspectToast?.("Erro ao verificar downloads", 2400);
      }
    }
  };
}
