/* eslint-disable no-unused-vars */
import * as internals from "./playerScreenContext.js";
import { isAudioMenuOn } from "./playerAudioMenu.js";
import { morphChildren } from "./domMorph.js";
import { animateEpisodeSeasonChange } from "./episodeSeasonMotion.js";
import { loadEpisodeProviderStreams } from "./episodeProvider.js";
import { saveSeriesChoice } from "../../../core/streams/seriesPreference.js";
import { episodeResumeParams } from "./episodeResume.js";
import { addonAvatarMarkup, friendlySourceMarkup } from "./friendlySourceCard.js";
import { bindWindowFilters, isPlayingTarget, playWindowStream, streamWindowTarget, windowFilterMarkup } from "./playerStreamWindow.js";

export function createPlayerScreenMethods67() {
  const {
    PlayerController,
    PlayerSettingsStore,
    streamRepository,
    StreamBadgeSettingsStore,
    Router,
    contentTextDirection,
    ENGINEFS_NAVIGATION_CLEANUP_GRACE_MS,
    EPISODE_PANEL_TRANSITION_MS,
    t,
    escapeHtml,
    escapeAttribute,
    episodeDisplayCode,
    episodeThumbnailUrl,
    getPlayerSourceLogoDisplayUrl,
    renderPlayerSourceBadges,
    resolvePlayerSourceBadgePlacement,
    streamMergeKey,
    streamDirectPlaybackUrl
  } = internals;

  return {
    renderEpisodeStreamsView() {
      const selectedEpisode = streamWindowTarget(this);
      const filters = this.getEpisodePanelStreamFilters();
      const streams = this.getFilteredEpisodePanelStreams();
      const focus = this.episodePanelStreamFocus || { zone: "actions", index: 0 };
      const badgeSettings = StreamBadgeSettingsStore.snapshot();
      const showAddonLogo = badgeSettings.showAddonLogo === true;
      const badgePlacement = resolvePlayerSourceBadgePlacement(badgeSettings);
      const episodeCode = selectedEpisode?.season == null ? "" : episodeDisplayCode(selectedEpisode);
      const episodeTitle = String(selectedEpisode?.title || t("episodes_episode", {}, "Episode")).trim();

      return `
          <div class="player-episode-stream-actions">
            <button type="button"
                    class="player-episode-stream-action focusable${focus.zone === "actions" && focus.index === 0 ? " focused" : ""}"
                    data-episode-stream-action="back">
              ${escapeHtml(t("episodes_panel_back", {}, "Back"))}
            </button>
            <button type="button"
                    class="player-episode-stream-action focusable${focus.zone === "actions" && focus.index === 1 ? " focused" : ""}"
                    data-episode-stream-action="reload">
              ${escapeHtml(t("episodes_panel_reload", {}, "Reload"))}
            </button>
            <div class="player-episode-stream-meta">
              ${escapeHtml([episodeCode, episodeTitle].filter(Boolean).join(" • "))}${this.episodePanelStreamsRefreshing ? " · atualizando…" : ""}
            </div>
          </div>

          ${
            !this.episodePanelStreamsLoading && filters.length > 1
              ? `<div class="player-episode-stream-filters">
                  ${filters
                    .map((filter, index) => {
                      const selected = this.episodePanelStreamFilter === filter;
                      const focused = focus.zone === "filters" && focus.index === index;
                      return `
                        <button type="button"
                                class="player-episode-stream-filter focusable${selected ? " selected" : ""}${focused ? " focused" : ""}"
                                data-episode-stream-filter-index="${index}">
                          ${escapeHtml(filter === "all" ? t("subtitle_all", {}, "All") : filter)}
                        </button>
                      `;
                    })
                    .join("")}
                </div>`
              : ""
          }

          <div class="player-episode-stream-list">
            ${isAudioMenuOn() ? windowFilterMarkup(this, this.episodePanelStreams) : ""}
            ${
              this.episodePanelStreamsLoading
                ? `<div class="player-episode-stream-empty">${escapeHtml(t("stream_finding_source", {}, "Finding stream source"))}</div>`
                : ""
            }
            ${
              this.episodePanelStreamsError
                ? `<div class="player-episode-stream-empty">${escapeHtml(this.episodePanelStreamsError)}</div>`
                : ""
            }
            ${
              !this.episodePanelStreamsLoading && !this.episodePanelStreamsError && !streams.length
                ? `<div class="player-episode-stream-empty">${escapeHtml(t("episodes_panel_no_streams", {}, "No streams found"))}</div>`
                : streams
                    .map((stream, index) => {
                      const focused = focus.zone === "streams" && focus.index === index;
                      const badges = renderPlayerSourceBadges(stream, { ...badgeSettings, showFileSizeBadges: false });
                      const topBadges = badgePlacement === "TOP" ? badges : "";
                      const bottomBadges = badgePlacement === "BOTTOM" ? badges : "";
                      const addonLogoUrl = showAddonLogo
                        ? getPlayerSourceLogoDisplayUrl(stream.addonLogo, () => this.scheduleSourceLogoRender())
                        : "";
                      const sourceAddonName = stream.addonName || t("nav_addons", {}, "Addon");
                      const sourceSide = showAddonLogo
                        ? `<div class="player-source-side">
                            <div class="player-source-addon player-source-addon-identity" dir="${contentTextDirection(sourceAddonName)}">${addonAvatarMarkup(stream, addonLogoUrl)}${escapeHtml(sourceAddonName)}</div>
                          </div>`
                        : "";
                      return `
                        <article class="player-source-card player-episode-stream-card friendly-source-card${sourceSide ? "" : " no-side"} focusable${focused ? " focused" : ""}"
                                 data-episode-stream-index="${index}" data-source-key="${escapeAttribute(streamMergeKey(stream) || stream.id || "")}">
                          <div class="player-source-main">
                            ${topBadges}
                            ${friendlySourceMarkup(stream, { showSize: badgeSettings.showFileSizeBadges !== false, showAddon: !showAddonLogo })}
                            ${bottomBadges}
                          </div>
                          ${sourceSide}
                        </article>
                      `;
                    })
                    .join("")
            }
          </div>
        `;
    },
    renderEpisodePanel() {
      if (this.episodePanelExitTimer) {
        clearTimeout(this.episodePanelExitTimer);
        this.episodePanelExitTimer = null;
      }
      const panelHost = this.uiRefs?.root;
      if (!panelHost) {
        return;
      }
      const existingPanel = panelHost.querySelector("#episodeSidePanel");
      const shouldAnimateEntry = !existingPanel || existingPanel.classList.contains("is-exiting");
      // Results keep arriving: do not throw the person back to the top.
      const isStreamsView = this.episodePanelMode === "streams";
      const listScroll = existingPanel?.querySelector(".player-episode-stream-list")?.scrollTop || 0;
      const openSourceKeys = new Set(
        Array.from(
          existingPanel?.querySelectorAll(".friendly-source-details[open]") || [],
          (details) => details.closest("[data-source-key]")?.dataset.sourceKey
        ).filter(Boolean)
      );
      if (!this.episodePanelVisible) {
        existingPanel?.remove();
        return;
      }
      let panel = document.createElement("div");
      panel.id = "episodeSidePanel";
      panel.className = isStreamsView ? "player-episode-panel" : "player-episode-panel is-episode-rail";
      panelHost.classList?.toggle("episode-rail-open", !isStreamsView);

      this.syncEpisodePanelSeasonToIndex();
      const seasons = this.getEpisodePanelSeasons();
      const hasSeasonTabs = seasons.length > 0;
      panel.classList.toggle("has-season-tabs", hasSeasonTabs);
      const focusedZone = this.episodePanelFocusZone || "episodes";
      const seasonIndex = Math.max(0, seasons.indexOf(Number(this.episodePanelSeason)));
      const seasonTabs = hasSeasonTabs
        ? `<div class="player-episode-season-picker">
              <button type="button" class="player-episode-season-tab focusable${focusedZone === "seasons" && !this.episodeSeasonMenuOpen ? " focused" : ""}"
                data-episode-season-toggle aria-expanded="${Boolean(this.episodeSeasonMenuOpen)}" tabindex="-1">
                <span class="player-episode-season-label" aria-live="polite">${escapeHtml(this.getEpisodePanelSeasonLabel(seasons[seasonIndex]))}</span>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </button>
              ${
                this.episodeSeasonMenuOpen
                  ? `<div class="player-episode-season-menu" role="menu">${seasons
                      .map(
                        (season, index) =>
                          `<button type="button" role="menuitemradio" aria-checked="${index === seasonIndex}" tabindex="-1" class="player-episode-season-option focusable${index === this.episodeSeasonMenuIndex ? " focused" : ""}" data-episode-season-option="${index}"><span>${escapeHtml(this.getEpisodePanelSeasonLabel(season))}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8 3 3 7-7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`
                      )
                      .join("")}</div>`
                  : ""
              }
            </div>`
        : "";
      const entries = this.getEpisodePanelEntries();
      const position = Math.max(
        0,
        entries.findIndex((entry) => entry.index === this.episodePanelIndex)
      );
      const duration = Number(this.getPlaybackDurationSeconds?.()) || 0;
      const currentTime = Number(this.getPlaybackCurrentSeconds?.()) || 0;
      const percent = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;
      const cards = entries
        .map(({ episode, index }) => {
          const selected = index === this.episodePanelIndex;
          const focused = focusedZone === "episodes" && selected;
          const selectedClass = `${selected ? " selected" : ""}${focused ? " focused" : ""}`;
          const current = this.isEpisodePanelCurrentEpisode(episode);
          const code = Number(episode?.episode) > 0 ? `E${Number(episode.episode)}` : episodeDisplayCode(episode);
          const thumbnail = episodeThumbnailUrl(episode);
          const runtime = Number.parseInt(episode.runtimeMinutes || episode.runtime || episode.durationMinutes || "", 10);
          return `
            <div class="player-episode-item focusable${selectedClass}" tabindex="-1" data-episode-index="${index}">
              <div class="player-episode-thumb-wrap">
                ${thumbnail ? `<img class="player-episode-thumb" src="${escapeAttribute(thumbnail)}" alt="" />` : `<div class="player-episode-thumb-fallback"></div>`}
                ${current ? `<div class="player-episode-current"><svg viewBox="0 0 12 12" aria-hidden="true"><path fill="currentColor" d="M3 1.5 10 6 3 10.5Z"/></svg>REPRODUZINDO</div><div class="player-episode-current-progress"><span style="width:${percent}%"></span></div>` : code ? `<div class="player-episode-code">${escapeHtml(code)}</div>` : ""}
              </div>
              <div class="player-episode-copy">
                <div class="player-episode-item-title" dir="${contentTextDirection(episode.title || t("episodes_episode", {}, "Episode"))}"><span class="player-episode-title-text">${escapeHtml([current ? "" : code, episode.title || t("episodes_episode", {}, "Episode")].filter(Boolean).join(" · "))}</span>${!current && runtime > 0 ? ` <span class="player-episode-runtime">${runtime} min</span>` : ""}</div>
              </div>
            </div>
          `;
        })
        .join("");

      const streamFocus = this.episodePanelStreamFocus || { zone: "actions", index: 0 };
      panel.innerHTML = `
          <div class="player-episode-panel-header">
            <div class="player-episode-panel-title">${escapeHtml(isStreamsView ? t("episodes_panel_streams_title", {}, "Streams") : t("episodes_panel_title", {}, "Episodes"))}</div>
            ${!isStreamsView ? seasonTabs + `<div class="player-episode-rail-navigation"><button type="button" class="player-episode-rail-arrow focusable${focusedZone === "previous" ? " focused" : ""}" tabindex="-1" data-episode-action="previous" aria-label="Episódio anterior"${position <= 0 ? " disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button><span class="player-episode-rail-count">${entries.length ? position + 1 : 0}/${entries.length}</span><button type="button" class="player-episode-rail-arrow focusable${focusedZone === "next" ? " focused" : ""}" tabindex="-1" data-episode-action="next" aria-label="Próximo episódio"${position >= entries.length - 1 ? " disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>` : ""}
            <button type="button" aria-label="${escapeAttribute(t("episodes_panel_close", {}, "Close"))}" class="player-episode-close-btn focusable${isStreamsView ? (streamFocus.zone === "close" ? " focused" : "") : focusedZone === "close" ? " focused" : ""}" tabindex="-1" data-episode-action="close">
              ${isStreamsView ? escapeHtml(t("episodes_panel_close", {}, "Close")) : `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`}
            </button>
          </div>
          ${isStreamsView ? this.renderEpisodeStreamsView() : `<div class="player-episode-list">${cards}</div>`}
        `;
      if (openSourceKeys.size) {
        panel.querySelectorAll("[data-source-key]").forEach((card) => {
          if (openSourceKeys.has(card.dataset.sourceKey)) {
            const details = card.querySelector(".friendly-source-details");
            if (details) details.open = true;
          }
        });
      }
      const seasonKey = String(this.episodePanelSeason ?? seasons[0] ?? "");
      if (!isStreamsView && existingPanel?.classList.contains("is-episode-rail") && !shouldAnimateEntry) {
        const sameSeason = existingPanel.dataset.episodeSeason === seasonKey;
        const previousSeasonIndex = seasons.indexOf(Number(existingPanel.dataset.episodeSeason));
        morphChildren(existingPanel, panel);
        panel = existingPanel;
        const rail = panel.querySelector(".player-episode-list");
        if (rail && !sameSeason) rail.scrollLeft = 0;
        if (!sameSeason && previousSeasonIndex >= 0) {
          animateEpisodeSeasonChange(panel, seasonIndex < previousSeasonIndex ? -1 : 1);
        }
      } else {
        existingPanel?.remove();
        const stack = !isStreamsView && panelHost.querySelector(".player-bottom-stack");
        const controls = stack?.querySelector(".player-controls-bottom");
        if (controls) stack.insertBefore(panel, controls);
        else panelHost.appendChild(panel);
      }
      if (!isStreamsView) {
        panel.dataset.episodeSeason = seasonKey;
        const runtimeLabels = Array.from(panel.querySelectorAll(".player-episode-runtime")).map((runtime) => ({
          runtime,
          singleLine: runtime.previousElementSibling?.getClientRects?.().length === 1
        }));
        runtimeLabels.forEach(({ runtime, singleLine }) => runtime.classList.toggle("is-next-line", singleLine));
      }
      bindWindowFilters(this, panel);
      if (!panel.dataset.episodeScrollBound) {
        panel.dataset.episodeScrollBound = "true";
        const onUserScroll = () => {
          this.episodePanelUserScrolling = true;
        };
        panel.addEventListener("pointerdown", onUserScroll, { passive: true });
        panel.addEventListener("touchstart", onUserScroll, { passive: true });
        panel.addEventListener("wheel", onUserScroll, { passive: true });
      }
      if (shouldAnimateEntry) this.episodePanelUserScrolling = false;
      if (shouldAnimateEntry) {
        panel.classList.add("is-entering");
        const finishEntry = () => {
          panel.classList.remove("is-entering");
          this.scrollEpisodePanelIntoView();
        };
        if (typeof requestAnimationFrame === "function") {
          requestAnimationFrame(() => requestAnimationFrame(finishEntry));
        } else {
          setTimeout(finishEntry, 32);
        }
        return;
      }
      this.scrollEpisodePanelIntoView();
      const list = panel.querySelector(".player-episode-stream-list");
      if (list && listScroll && isAudioMenuOn()) list.scrollTop = listScroll;
    },
    hideEpisodePanel() {
      this.episodeSeasonMenuOpen = false;
      streamRepository.setLocalPluginSearchPaused(true);
      this.clearEpisodePanelLongPressTimer?.();
      this.episodePanelPendingSelect = false;
      this.closeEpisodeOptionsDialog?.();
      this.episodePanelVisible = false;
      this.uiRefs?.root?.classList?.remove("episode-rail-open");
      this.episodePanelStreamLoadToken = Number(this.episodePanelStreamLoadToken || 0) + 1;
      const panel = this.uiRefs?.root?.querySelector("#episodeSidePanel");
      panel?.classList.add("is-exiting");
      if (this.episodePanelExitTimer) {
        clearTimeout(this.episodePanelExitTimer);
      }
      this.episodePanelExitTimer = setTimeout(() => {
        panel?.remove();
        this.episodePanelExitTimer = null;
      }, EPISODE_PANEL_TRANSITION_MS);
      this.updateModalBackdrop();
      this.resetControlsAutoHide();
    },
    /**
     * Android isEpisodeAutoPlaySearching: while an episode picked in the panel finds its
     * source, the loading overlay ("Finding stream source") replaces the panel. Without
     * the loading overlay the panel stays, as on Android.
     */
    setEpisodeAutoPlaySearching(searching) {
      const active = Boolean(searching) && PlayerSettingsStore.get().loadingOverlayEnabled !== false;
      if (!active && !this.episodeAutoPlaySearching) {
        return;
      }
      this.episodeAutoPlaySearching = active;
      this.uiRefs?.root?.querySelector("#episodeSidePanel")?.classList.toggle("is-autoplay-searching", active);
      this.loadingTorrentStatus = active ? t("stream_finding_source", {}, "Finding stream source") : "";
      this.updateLoadingVisibility();
      this.syncLoadingOverlayStatus();
    },
    async playEpisodeFromPanel(selectedStream = null, { episodeIndex = this.episodePanelIndex, fromControl = false } = {}) {
      // Website: another source for what is playing swaps it in place (B99).
      if (selectedStream && isAudioMenuOn() && isPlayingTarget(this, streamWindowTarget(this))) {
        await playWindowStream(this, selectedStream);
        return;
      }
      if (this.switchingEpisode || !this.episodes.length) {
        return;
      }
      const selected = this.episodes[episodeIndex];
      if (!selected?.id) {
        return;
      }
      if (!selectedStream && this.isEpisodePanelCurrentEpisode(selected)) {
        this.hideEpisodePanel();
        return;
      }
      const currentProvider = this.getPlaybackSourceContext(this.getCurrentStreamCandidate()) || this.getPlaybackSourceContext();
      const providerName = currentProvider?.addonName || "addon atual";
      if (!selectedStream && selected.available === false) {
        this.showAspectToast?.("Este episódio ainda não está disponível.", 4000);
        return;
      }
      streamRepository.setLocalPluginSearchPaused(false);
      const settings = PlayerSettingsStore.get() || {};
      // Se a pessoa sai do player durante a busca, nao puxar de volta (B184).
      const startMountToken = this.playerMountToken;
      const leftPlayer = () => this.playerMountToken !== startMountToken || (!fromControl && !this.episodePanelVisible);
      this.switchingEpisode = true;
      if (!selectedStream) {
        this.setEpisodeAutoPlaySearching(true);
      }
      try {
        const itemType = this.params?.itemType || "series";
        const streamItems = selectedStream
          ? this.episodePanelStreams
          : await loadEpisodeProviderStreams(this, selected, itemType, currentProvider);
        if (leftPlayer()) {
          return;
        }
        if (!streamItems.length) {
          this.showAspectToast?.(`Nenhuma fonte disponível em ${providerName} para este episódio.`, 5000);
          return;
        }
        const bestStreamCandidate =
          selectedStream ||
          (await this.selectNextEpisodeStreamByAutoPlayPolicy?.(streamItems, settings, {
            nextEpisode: selected
          })) ||
          this.selectBestStreamCandidate(streamItems) ||
          streamItems[0];
        // Keep the chosen provider for following episodes.
        if (bestStreamCandidate?.addonName) saveSeriesChoice(this.params?.itemId, { addon: bestStreamCandidate.addonName });
        const bestStream = streamDirectPlaybackUrl(bestStreamCandidate) || null;
        const nextEpisode = this.getNextEpisodeInSequence(selected);
        await PlayerController.flushCurrentProgress({ allowCloudSync: false });
        void PlayerController.pushProgressIfDue?.(true);
        const resumeParams = await episodeResumeParams(this.params?.itemId, {
          videoId: selected.id,
          season: selected.season,
          episode: selected.episode
        });
        if (leftPlayer()) {
          return;
        }
        this.releaseCurrentEngineFsStreamBestEffort("episode-change", {
          removeTorrent: true,
          deferRemoveMs: ENGINEFS_NAVIGATION_CLEANUP_GRACE_MS
        });
        await Router.navigate(
          "player",
          {
            streamUrl: bestStream,
            itemId: this.params?.itemId,
            itemType,
            imdbId: this.params?.imdbId || null,
            tmdbId: this.params?.tmdbId || this.params?.tmdb_id || null,
            traktId: this.params?.traktId || this.params?.trakt_id || null,
            contentLanguage: this.contentLanguage || null,
            videoId: selected.id,
            ...resumeParams,
            season: selected.season ?? null,
            episode: selected.episode ?? null,
            episodeLabel: `S${selected.season}E${selected.episode}`,
            playerTitle: this.params?.playerTitle || this.params?.itemId,
            playerReleaseYear: this.params?.playerReleaseYear || this.params?.year || "",
            playerSubtitle: `${selected.title || ""}`.trim() || `S${selected.season}E${selected.episode}`,
            playerBackdropUrl: this.params?.playerBackdropUrl || null,
            playerLogoUrl: this.params?.playerLogoUrl || null,
            episodes: this.episodes,
            streamCandidates: streamItems,
            preferredStreamId: bestStreamCandidate.id || null,
            playbackSourceContext: this.getPlaybackSourceContext(bestStreamCandidate),
            // Only a source auto selection picked falls back; a stream picked in the panel does not.
            autoPlayNav: !selectedStream,
            returnToStreamOnBack: false,
            returnHomeOnBack: this.buildDetailRouteParamsFromPlayer().returnHomeOnBack,
            nextEpisodeVideoId: nextEpisode?.id || null,
            nextEpisodeLabel: nextEpisode ? `S${nextEpisode.season}E${nextEpisode.episode}` : null,
            nextEpisodeSeason: nextEpisode?.season ?? null,
            nextEpisodeEpisode: nextEpisode?.episode ?? null,
            nextEpisodeTitle: nextEpisode?.title || "",
            nextEpisodeReleased: nextEpisode?.released || ""
          },
          {
            replaceHistory: true
          }
        );
      } catch (error) {
        if (!leftPlayer()) this.showAspectToast?.(`Não foi possível abrir este episódio em ${providerName}.`, 5000);
      } finally {
        this.switchingEpisode = false;
        this.setEpisodeAutoPlaySearching(false);
        if (!leftPlayer()) streamRepository.setLocalPluginSearchPaused(true);
      }
    }
  };
}
