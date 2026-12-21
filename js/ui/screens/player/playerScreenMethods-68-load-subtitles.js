/* eslint-disable no-unused-vars */
import * as internals from "./playerScreenContext.js";
import { toggleBrowserFullscreen } from "./browserFullscreen.js";
import { togglePictureInPicture } from "./playerPictureInPicture.js";
import { showDownloadLink } from "./playerDownloadLink.js";
import { offeredSources } from "./playableSources.js";
import { formatDownloadSize, pickLightDownload } from "../../../core/streams/lightDownload.js";
import { dubRank, getStreamSizeBytes, isStreamPtBrAvailable, streamResolutionScore } from "../../../core/streams/streamOrdering.js";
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
    // Adds a chosen download to the queue and opens the downloads window (B326).
    async queueDownload(picked, context) {
      try {
        const [{ getDownloadManager }, panel] = await Promise.all([
          import("../../../core/downloads/downloadsService.js"),
          import("../../components/downloadsPanel.js")
        ]);
        const episode = context.season != null && context.episode != null ? `T${context.season} E${context.episode}` : "";
        const { existed } = getDownloadManager().enqueue({
          title: this.getPostPlayCurrentTitle?.() || "Download",
          subtitle: [episode, picked.quality, picked.size].filter(Boolean).join(" · "),
          poster: this.params?.playerPosterUrl || this.params?.poster || "",
          filename: picked.filename,
          source: picked.source,
          context,
          sizeBytes: getStreamSizeBytes(picked.source) || 0
        });
        panel.installDownloadsPill();
        panel.openDownloadsPanel();
        this.showAspectToast?.(existed ? "Já está na lista de downloads" : "Adicionado aos downloads", 2200);
      } catch (_) {
        this.showAspectToast?.("Não consegui adicionar à fila", 2400);
      }
    },
    async downloadCurrentStream() {
      const candidate = this.getCurrentStreamCandidate?.() || (this.activePlaybackUrl ? { url: this.activePlaybackUrl } : null);
      if (!candidate) {
        this.showAspectToast?.("Nenhuma fonte ativa para download", 2200);
        return;
      }

      try {
        const context = {
          season: this.params?.season == null ? null : Number(this.params.season),
          episode: this.params?.episode == null ? null : Number(this.params.episode)
        };
        const pool = offeredSources(this.streamCandidates || [], candidate);
        const allCandidates = pool.includes(candidate) ? pool : [candidate, ...pool];
        const lightChoice = Environment.isBrowser()
          ? pickLightDownload(allCandidates, candidate, { isSeries: context.season != null })
          : null;

        const ordered = [];
        const pushUnique = (entry) => {
          if (entry && !ordered.includes(entry)) ordered.push(entry);
        };
        pushUnique(lightChoice);
        pushUnique(candidate);
        const remaining = allCandidates
          .filter((entry) => entry && entry !== lightChoice && entry !== candidate)
          .slice()
          .sort(
            (left, right) => (getStreamSizeBytes(left) ?? Number.MAX_SAFE_INTEGER) - (getStreamSizeBytes(right) ?? Number.MAX_SAFE_INTEGER)
          );
        for (const entry of remaining) {
          pushUnique(entry);
        }
        const toCheck = ordered.slice(0, 10);

        if (Environment.isBrowser()) {
          showDownloadLink(this, { loading: true, total: toCheck.length });
        } else {
          this.showAspectToast?.("Verificando downloads disponíveis...", 1800);
        }

        const resolvedResults = await Promise.allSettled(
          toCheck.map(async (source) => {
            const res = await DirectDebridResolver.resolveDownloadUrl(source, context);
            return { source, res };
          })
        );

        const seenUrls = new Set();
        const availableItems = [];
        let sawUnsupportedHls = false;
        for (const settled of resolvedResults) {
          if (settled.status !== "fulfilled") continue;
          const { source, res } = settled.value || {};
          if (res?.status === "unsupported_hls") {
            sawUnsupportedHls = true;
            continue;
          }
          if (res?.status !== "success" || !res.url || seenUrls.has(res.url)) {
            continue;
          }
          seenUrls.add(res.url);
          const resolution = streamResolutionScore(source);
          const resKey = resolution >= 2160 ? "4K" : resolution >= 1080 ? "1080p" : resolution >= 720 ? "720p" : "";
          const rank = dubRank(source);
          const isPtBr = rank === 0 || isStreamPtBrAvailable(source);
          const langLabel = rank === 0 ? "PT-BR" : isPtBr ? "Dual / PT-BR" : "Original";
          const size = formatDownloadSize(getStreamSizeBytes(source));
          const addon = String(source.addonName || source.pluginSourceName || "")
            .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "")
            .trim();
          const labelParts = [resKey, langLabel, size, addon].filter(Boolean);
          const badge = source === lightChoice ? "Mais leve" : source === candidate ? "Stream atual" : "";
          const rawFilename = String(res.filename || source.behaviorHints?.filename || source.filename || "").trim();
          const cleanFilename = /\.m3u8$/i.test(rawFilename) ? rawFilename.replace(/\.m3u8$/i, ".mp4") : rawFilename;
          availableItems.push({
            url: res.url,
            filename: cleanFilename,
            size,
            quality: resKey,
            isPtBr,
            label: labelParts.join(" • ") || "Baixar arquivo",
            badge,
            source
          });
        }

        if (availableItems.length > 0) {
          const onPick = (picked) => void this.queueDownload?.(picked, context);
          if (Environment.isBrowser() && showDownloadLink(this, { items: availableItems, onPick })) {
            return;
          }
          const first = availableItems[0];
          const anchor = document.createElement("a");
          anchor.href = first.url;
          anchor.target = "_blank";
          anchor.rel = "noopener noreferrer";
          if (first.filename) {
            anchor.download = first.filename;
          }
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          this.showAspectToast?.("Download iniciado", 2000);
          return;
        }

        this.uiRefs?.aspectToast?.parentElement?.querySelector(".player-download-box")?.remove();
        if (sawUnsupportedHls) {
          this.showAspectToast?.("Nenhuma fonte possui download direto (apenas HLS)", 2600);
          return;
        }
        this.showAspectToast?.("Nenhum download disponível encontrado", 2400);
      } catch (_) {
        this.uiRefs?.aspectToast?.parentElement?.querySelector(".player-download-box")?.remove();
        this.showAspectToast?.("Erro ao verificar downloads", 2400);
      }
    }
  };
}
