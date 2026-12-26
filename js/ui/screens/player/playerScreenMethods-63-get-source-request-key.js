import { inspectVisibleSources } from "./sourceAudioProbe.js";
import { audioColumnMarkup, audioRows, chooseAudioRow, isAudioMenuOn } from "./playerAudioMenu.js";
import { chooseSoundLevel, soundLevelMarkup } from "./playerSoundLevel.js";
import { addonAvatarMarkup, addonChipsMarkup, friendlySoundCardMarkup } from "./friendlySourceCard.js";
import { webIcon } from "./playerWebIcons.js";
import { morphChildren } from "./domMorph.js";
import { bindSourceScrollRail } from "./sourceScrollRail.js";
import { searchPortuguese } from "./portugueseSearch.js";
import { AUTO_DUB_ENABLED } from "./autoDubEnabled.js";
import { autoDubSwitchFor, startMovieDub, toggleAutoDub, toggleAutoDubAlways } from "./movieAutoDub.js";
import { cinemaSwitchMarkup, toggleCinemaFix, toggleCinemaSound } from "./cinemaEnhance.js";
import { resolutionId } from "../../../core/streams/playerQualityMenu.js";
import { autoDubButtonMarkup, autoDubTargetFor, lacksPortuguese, startAutoDub } from "./playerAutoDub.js";
import { languageLabel, resolutionLabel } from "../../../core/streams/playerQualityMenu.js";
import { clearBrokenStreamsForScope } from "../../../core/streams/brokenStreamStore.js";
import { resetSourceVerdicts } from "./playableSources.js";
/* eslint-disable no-unused-vars */
import { sameAddon } from "./sourcesPanelPage.js";
import * as internals from "./playerScreenContext.js";

export function createPlayerScreenMethods63() {
  const {
    ensureWebOsImageProxyReady,
    preloadAddonLogoImages,
    streamRepository,
    StreamBadgeSettingsStore,
    Environment,
    contentTextDirection,
    t,
    normalizeItemType,
    escapeHtml,
    escapeAttribute,
    getPlayerSourceLogoDisplayUrl,
    renderPlayerSourceBadges,
    resolvePlayerSourceBadgePlacement,
    flattenStreamGroups,
    mergeStreamItems,
    streamMergeKey
  } = internals;

  return {
    getSourceRequestKey() {
      const type = normalizeItemType(this.params?.itemType || "movie");
      const videoId = String(this.params?.videoId || this.params?.itemId || "").trim();
      if (!videoId) {
        return "";
      }
      return [type, videoId, this.params?.season ?? "", this.params?.episode ?? ""].join("|");
    },
    cancelSourceLoad() {
      this.sourceLoadAbortController?.abort?.();
      this.sourceLoadAbortController = null;
      this.sourceLoadToken = Number(this.sourceLoadToken || 0) + 1;
      this.sourcesLoading = false;
    },
    closeSourcesPanel() {
      this.cancelSourceLoad();
      streamRepository.setLocalPluginSearchPaused(true);
      this.sourcesPanelVisible = false;
      this.sourcesLastNavigationRepeatAt = 0;
      this.soundNavKey = "";
      this.soundSwapKey = "";
      this.soundSegIndex = null;
      this.sourcesError = "";
      this.renderSourcesPanel();
      this.updateModalBackdrop();
      this.resetControlsAutoHide();
    },
    async reloadSources({ forceRefresh = false, clearBroken = false } = {}) {
      streamRepository.setLocalPluginSearchPaused(false);
      if (this.sourcesLoading) {
        return;
      }
      if (clearBroken) {
        clearBrokenStreamsForScope(
          {
            itemId: this.params?.itemId,
            videoId: this.params?.videoId,
            itemType: this.params?.itemType,
            season: this.params?.season ?? null,
            episode: this.params?.episode ?? null
          },
          this.streamCandidates || []
        );
        resetSourceVerdicts();
      }

      const type = normalizeItemType(this.params?.itemType || "movie");
      const videoId = String(this.params?.videoId || this.params?.itemId || "");
      if (!videoId) {
        return;
      }
      const sourceRequestKey = this.getSourceRequestKey();

      const token = this.sourceLoadToken + 1;
      this.sourceLoadToken = token;
      const loadAbortController = typeof AbortController === "function" ? new AbortController() : null;
      this.sourceLoadAbortController = loadAbortController;
      this.sourcesLoading = true;
      this.sourcesError = "";
      if (this.params?.playerPreview) this.previewQueriedAddons = [];
      this.renderSourcesPanel();

      const options = {
        itemId: String(this.params?.itemId || ""),
        season: this.params?.season ?? null,
        episode: this.params?.episode ?? null,
        forceRefresh,
        signal: loadAbortController?.signal || null,
        onAddon: this.params?.playerPreview
          ? (addon) => {
              if (token !== this.sourceLoadToken) return;
              const name = String(addon.displayName || addon.name || "").trim();
              if (name && !this.previewQueriedAddons.includes(name)) {
                this.previewQueriedAddons.push(name);
                this.scheduleSourcesPanelRender();
              }
            }
          : undefined,
        onChunk: (chunkResult) => {
          if (token !== this.sourceLoadToken) {
            return;
          }
          const chunkItems = flattenStreamGroups(chunkResult, this.params, { includeBroken: true });
          if (!chunkItems.length) {
            return;
          }
          this.streamCandidates = mergeStreamItems(this.streamCandidates, chunkItems);
          this.focusPlayingSourceIfUntouched?.({ allowFirstResult: this.sourcesFocus?.zone === "filter" });
          this.scheduleSourcesPanelRender();
          void this.preloadPlayerSourceLogos();
        }
      };

      try {
        const result = await streamRepository.getStreamsFromAllAddons(type, videoId, options);
        if (token !== this.sourceLoadToken) {
          return;
        }
        const merged = mergeStreamItems(this.streamCandidates, flattenStreamGroups(result, this.params, { includeBroken: true }));
        if (merged.length) {
          this.streamCandidates = merged;
          this.focusPlayingSourceIfUntouched?.({ allowFirstResult: this.sourcesFocus?.zone === "filter" });
        }
      } catch (error) {
        if (token === this.sourceLoadToken) {
          this.sourcesError = this.formatPlaybackErrorForSources(t("panel_failed_load_streams", {}, "Failed to load streams"), {
            error,
            streamCandidate: this.getCurrentStreamCandidate(),
            playbackUrl: this.activePlaybackUrl,
            reason: "reload-sources"
          });
        }
      } finally {
        if (this.sourceLoadAbortController === loadAbortController) {
          this.sourceLoadAbortController = null;
        }
        if (token === this.sourceLoadToken) {
          this.completedSourceRequestKey = sourceRequestKey;
          this.sourcesLoading = false;
          this.renderSourcesPanel();
          void this.preloadPlayerSourceLogos();
          // Links that arrived just now still have to be tried (B96).
          this.checkListedSources?.();
        }
      }
    },
    async preloadPlayerSourceLogos(streams = this.getFilteredSources()) {
      if (StreamBadgeSettingsStore.snapshot().showAddonLogo !== true || !Environment.isWebOS()) {
        return;
      }
      try {
        await ensureWebOsImageProxyReady();
        await preloadAddonLogoImages(streams || []);
        this.scheduleSourceLogoRender();
      } catch (_) {
        // Logo cache warmup is best-effort; stream cards still render without logos.
      }
    },
    scheduleSourceLogoRender() {
      if (this.sourceLogoRenderTimer) {
        return;
      }
      this.sourceLogoRenderTimer = setTimeout(() => {
        this.sourceLogoRenderTimer = null;
        if (this.sourcesPanelVisible) {
          this.renderSourcesPanel();
        }
        if (this.episodePanelVisible && this.episodePanelMode === "streams") {
          this.renderEpisodePanel();
        }
      }, 120);
    },
    scrollSourcesCardIntoView(target, padding = 12) {
      const list = target?.closest?.(".player-sound-sources") || target?.closest?.(".player-sources-list");
      if (!list || typeof list.getBoundingClientRect !== "function" || typeof target?.getBoundingClientRect !== "function") {
        return;
      }

      // Keep scrolling inside the source list. Native scrollIntoView() can pick
      // the wrong ancestor on old Chromium after a full panel DOM replacement,
      // leaving virtual focus on one card while the list runs to its end.
      const listRect = list.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      if (targetRect.top < listRect.top + padding) {
        list.scrollTop -= listRect.top + padding - targetRect.top;
      } else if (targetRect.bottom > listRect.bottom - padding) {
        list.scrollTop += targetRect.bottom - (listRect.bottom - padding);
      }
    },
    renderSourcesPanel() {
      this.cancelScheduledSourcesPanelRender();
      const panel = this.uiRefs?.sourcesPanel;
      if (!panel) {
        return;
      }

      panel.classList.toggle("hidden", !this.sourcesPanelVisible);
      if (!this.sourcesPanelVisible) {
        // The next opening replaces the markup after the exit animation.
        this.renderedSourcesMarkup = null;
        return;
      }

      const orderedSources = this.getOrderedStreamCandidates({ includeBroken: true });
      const filters = this.getSourceFilters(orderedSources);
      const resolutionSources = this.getResolutionSources(orderedSources);
      if (this.soundAddon && !resolutionSources.some((stream) => sameAddon(stream, this.soundAddon))) {
        // The chosen add-on has nothing in this picture quality: back to all.
        this.soundAddon = "";
      }
      const filtered = this.getFilteredSources(orderedSources);
      const total = this.soundAddon
        ? resolutionSources.filter((stream) => sameAddon(stream, this.soundAddon)).length
        : resolutionSources.length;
      const more =
        this.soundAddon && filtered.length < total
          ? `<button type="button" class="player-source-more focusable" data-source-more data-native-click>Ver mais (${total - filtered.length})</button>`
          : "";
      const badgeSettings = StreamBadgeSettingsStore.snapshot();
      const showAddonLogo = badgeSettings.showAddonLogo === true;
      const badgePlacement = resolvePlayerSourceBadgePlacement(badgeSettings);
      // Keep the focused source by key: a chunk that inserts a source at the top must not
      // move the selection to another stream.
      if (this.sourcesFocus?.zone === "list" && this.sourcesFocus.key) {
        const keyedIndex = filtered.findIndex((stream) => streamMergeKey(stream) === this.sourcesFocus.key);
        if (keyedIndex >= 0) {
          this.sourcesFocus = { ...this.sourcesFocus, index: keyedIndex };
        }
      }
      this.ensureSourcesFocus(filters, filtered);

      // No Portuguese audio in this resolution: offer the borrowed voice (B69).
      const autoDub = autoDubTargetFor(this, filtered);
      // The names say nothing: ask TorBox for the real tracks first (B76).
      void (AUTO_DUB_ENABLED && lacksPortuguese(filtered) && searchPortuguese(this, resolutionId(filtered[0])));
      // Website: picture on the left, every usable sound on the right (B80).
      const soundMenu = isAudioMenuOn();
      // B349: the styles hang on a class; the TV browser (Chrome 63) has no :has().
      panel.classList?.toggle("has-sound", soundMenu);
      if (soundMenu) inspectVisibleSources(filtered, this, streamRepository);
      const segIndex = Math.max(
        0,
        filters.findIndex((filter) => this.getSourceResolution(orderedSources) === filter)
      );
      const segPrev = this.soundSegIndex ?? segIndex;
      this.soundSegIndex = segIndex;
      const swapKey = `${segIndex}|${this.soundAddon || ""}`;
      const swapping = soundMenu && this.soundSwapKey !== swapKey;
      this.soundSwapKey = swapKey;
      const sounds = soundMenu ? audioRows(this) : [];
      let nextMarkup = `
          <div class="player-sources-header">
            <div class="player-sources-title">Qualidade e idioma</div>
            <div class="player-sources-actions">
              <button class="player-sources-top-btn focusable${this.sourcesFocus.zone === "top" && this.sourcesFocus.index === 0 ? " focused" : ""}" data-top-action="reload" data-sources-zone="top" data-sources-index="0" title="${escapeHtml(t("sources_reload", {}, "Reload"))}" aria-label="${escapeHtml(t("sources_reload", {}, "Reload"))}">${soundMenu ? webIcon("reload") : escapeHtml(t("sources_reload", {}, "Reload"))}</button>
              <button class="player-sources-top-btn focusable${this.sourcesFocus.zone === "top" && this.sourcesFocus.index === 1 ? " focused" : ""}" data-top-action="close" data-sources-zone="top" data-sources-index="1" title="${escapeHtml(t("sources_close", {}, "Close"))}" aria-label="${escapeHtml(t("sources_close", {}, "Close"))}">${soundMenu ? webIcon("close") : escapeHtml(t("sources_close", {}, "Close"))}</button>
              ${this.canPlayWithoutAudio() ? `<button class="player-sources-top-btn focusable${this.sourcesFocus.zone === "top" && this.sourcesFocus.index === 2 ? " focused" : ""}" data-top-action="playWithoutAudio" data-sources-zone="top" data-sources-index="2">${escapeHtml(t("player_play_without_audio", {}, "Play anyway without audio"))}</button>` : ""}
            </div>
          </div>

          <div class="player-source-current-meta">
            ${escapeHtml(
              this.params?.season != null && this.params?.episode != null
                ? `S${this.params.season}${soundMenu ? "" : " "}E${this.params.episode}${this.params.playerSubtitle ? (soundMenu ? " · " : " • ") + this.params.playerSubtitle : ""}`
                : this.params?.playerTitle || this.params?.itemId || ""
            )}
            ${this.params?.playerPreview && this.previewAddonStatus ? `<div role="status">${escapeHtml(this.previewAddonStatus)}</div>` : ""}
            ${this.params?.playerPreview && this.previewQueriedAddons?.length ? `<div>Consultados: ${escapeHtml(this.previewQueriedAddons.join(", "))}</div>` : ""}
          </div>

          ${soundMenu ? `<div class="player-sound-label">Vídeo</div>` : ""}
          <div class="player-sources-filters"${soundMenu ? ` style="--seg-n:${filters.length};--seg-idx:${segIndex};--seg-prev:${segPrev}"` : ""}>
            ${filters
              .map((filter, index) => {
                const selected = this.getSourceResolution(orderedSources) === filter;
                const focused = this.sourcesFocus.zone === "filter" && this.sourcesFocus.index === index;
                return `
                <div class="player-sources-filter focusable${selected ? " selected" : ""}${focused ? " focused" : ""}" data-sources-zone="filter" data-sources-index="${index}">
                  ${escapeHtml(resolutionLabel(filter))}
                </div>
              `;
              })
              .join("")}
          </div>

          <div class="player-sources-list${soundMenu ? " is-sound" : ""}">
            ${!soundMenu ? addonChipsMarkup(resolutionSources, this.soundAddon || "") + `<div class="player-filter-count">${filtered.length} de ${total} fontes</div>` : ""}
            ${
              soundMenu
                ? `<div class="player-sound-swap${swapping ? " is-swap" : ""}">` +
                  addonChipsMarkup(resolutionSources, this.soundAddon || "") +
                  `<div class="player-sound-label">Fontes disponíveis (${
                    this.soundAddon ? `${escapeHtml(this.soundAddon)} - ` : ""
                  }${escapeHtml(resolutionLabel(this.getSourceResolution(orderedSources)))}) · ${filtered.length} de ${total} fontes</div>` +
                  `<div class="player-sound-scroll"><div class="player-sound-sources">` +
                  filtered
                    .map((stream, index) => {
                      const isCurrent = this.streamCandidates[this.currentStreamIndex]?.url === stream.url;
                      const focused = this.sourcesFocus.zone === "list" && this.sourcesFocus.index === index;
                      return `<article class="player-source-card player-sound-source focusable${focused ? " focused" : ""}${isCurrent ? " selected" : ""}${this.sourceSwitchKey && this.sourceSwitchKey === streamMergeKey(stream) ? " is-switching" : ""}"${isCurrent ? ' aria-current="true"' : ""} data-sources-zone="list" data-sources-index="${index}" data-source-key="${escapeAttribute(streamMergeKey(stream))}">${friendlySoundCardMarkup(
                        stream,
                        {
                          showSize: badgeSettings.showFileSizeBadges !== false,
                          logoUrl: stream.addonLogo
                            ? getPlayerSourceLogoDisplayUrl(stream.addonLogo, () => this.scheduleSourceLogoRender()) || ""
                            : ""
                        }
                      )}</article>`;
                    })
                    .join("") +
                  more +
                  `</div><div class="player-source-scroll-rail" aria-hidden="true"><span class="player-source-scroll-thumb"></span></div></div></div><div class="player-sound-label">Áudio</div>` +
                  autoDubSwitchFor(this) +
                  cinemaSwitchMarkup(this) +
                  soundLevelMarkup(this) +
                  audioColumnMarkup(sounds)
                : ""
            }
            ${
              this.sourcesLoading && !filtered.length
                ? `<div class="player-sources-empty">${escapeHtml(t("stream_finding_source", {}, "Finding stream source"))}</div>`
                : ""
            }
            ${this.sourcesError ? `<div class="player-sources-empty">${escapeHtml(this.sourcesError)}</div>` : ""}
            ${
              soundMenu
                ? ""
                : !this.sourcesLoading && !filtered.length && !this.sourcesError
                  ? `<div class="player-sources-empty">${escapeHtml(t("sources_no_streams", {}, "No streams found"))}</div>`
                  : filtered
                      .map((stream, index) => {
                        const focused = this.sourcesFocus.zone === "list" && this.sourcesFocus.index === index;
                        const isCurrent = this.streamCandidates[this.currentStreamIndex]?.url === stream.url;
                        const badges = renderPlayerSourceBadges(stream, badgeSettings);
                        const topBadges = "";
                        const bottomBadges = "";
                        const addonLogoUrl = showAddonLogo
                          ? getPlayerSourceLogoDisplayUrl(stream.addonLogo, () => this.scheduleSourceLogoRender())
                          : "";
                        const playingMarker = isCurrent
                          ? `<div class="player-source-playing">${escapeHtml(t("sources_playing", {}, "Playing"))}</div>`
                          : "";
                        const sourceLabel = languageLabel(stream);
                        const sourceDescription = stream.addonName || "";
                        const sourceAddonName = stream.addonName || t("nav_addons", {}, "Addon");
                        const sourceTitle = `<div class="player-source-title" dir="${contentTextDirection(sourceLabel)}">${escapeHtml(sourceLabel)}</div>`;
                        const mainTitle =
                          !showAddonLogo && playingMarker
                            ? `<div class="player-source-title-row">${sourceTitle}${playingMarker}</div>`
                            : sourceTitle;
                        const sourceSide = showAddonLogo
                          ? `<div class="player-source-side">
                      <div class="player-source-addon player-source-addon-identity" dir="${contentTextDirection(sourceAddonName)}">${addonAvatarMarkup(stream, addonLogoUrl)}${escapeHtml(sourceAddonName)}</div>
                      ${playingMarker}
                    </div>`
                          : "";
                        return `
                  <article class="player-source-card${sourceSide ? "" : " no-side"} focusable${focused ? " focused" : ""}${isCurrent ? " selected" : ""}" data-sources-zone="list" data-sources-index="${index}" data-source-key="${escapeAttribute(streamMergeKey(stream))}">
                    <div class="player-source-main">
                      ${topBadges}
                      ${mainTitle}
                      <div class="player-source-desc" dir="${contentTextDirection(sourceDescription)}">${escapeHtml(sourceDescription)}</div>
                      ${bottomBadges}
                    </div>
                    ${sourceSide}
                  </article>
                `;
                      })
                      .join("") + more
            }
            ${
              this.sourcesLoading && filtered.length
                ? `<div class="player-sources-empty player-sources-loading-more">${escapeHtml(t("stream_finding_source", {}, "Finding stream source"))}</div>`
                : ""
            }
          </div>
        `;

      // Addon responses and logo hydration can request several renders in one
      // frame. Retain the exact generated markup when nothing visible changed so
      // TV browsers do not repeatedly parse/layout/paint every source card.
      const panelMounted = Boolean(panel.querySelector(".player-sources-header"));
      const markupUnchanged = panelMounted && this.renderedSourcesMarkup === nextMarkup;
      if (!markupUnchanged) {
        // Redrawing the window must not look like a new window: keep the scroll
        // place, and play the opening motion only when it really opens (B226).
        const opening = !panelMounted;
        const listNode = panel.querySelector(".player-sources-list");
        const keepScroll = listNode ? listNode.scrollTop : 0;
        if (panelMounted && soundMenu && typeof document !== "undefined") {
          // Only what changed is touched: the quality tabs, the add-on chips and
          // the cards keep their nodes, so nothing blinks (B229).
          const template = document.createElement("template");
          template.innerHTML = nextMarkup;
          morphChildren(panel, template.content);
        } else {
          panel.innerHTML = nextMarkup;
        }
        this.renderedSourcesMarkup = nextMarkup;
        const newList = panel.querySelector(".player-sources-list");
        if (newList && keepScroll && !opening) newList.scrollTop = keepScroll;
        if (opening && soundMenu) {
          panel.classList.add("qs-opening");
          clearTimeout(this.qsOpeningTimer);
          this.qsOpeningTimer = setTimeout(() => panel.classList.remove("qs-opening"), 600);
        }
      }

      this.reapplySoundNav?.();
      const autoDubButton = panel.querySelector("[data-auto-dub]");
      if (autoDubButton) {
        autoDubButton.onclick = (event) => {
          event.stopPropagation();
          void startAutoDub(this, autoDub);
        };
      }

      panel.querySelectorAll("[data-audio-row]").forEach((button) => {
        button.onclick = (event) => {
          event.stopPropagation();
          void chooseAudioRow(this, sounds[Number(button.dataset.audioRow)]);
        };
      });

      panel.querySelectorAll("[data-addon-chip]").forEach((button) => {
        button.onclick = (event) => {
          event.stopPropagation();
          this.soundAddon = button.dataset.addonChip || "";
          this.sourceVisibleLimit = 4;
          this.sourcesFocus = { zone: "list", index: 0 };
          this.renderSourcesPanel();
          const sourceList = panel.querySelector(".player-sound-sources");
          if (sourceList) sourceList.scrollTop = 0;
          this.checkListedSources?.();
        };
      });

      const moreButton = panel.querySelector("[data-source-more]");
      if (moreButton) {
        moreButton.onclick = (event) => {
          event.stopPropagation();
          const firstNew = filtered.length;
          this.sourceVisibleLimit = (this.sourceVisibleLimit || 4) + 4;
          this.renderSourcesPanel();
          const card = panel.querySelector(`[data-sources-zone="list"][data-sources-index="${firstNew}"]`);
          if (card && this.soundNavKey === "more") this.markSoundNav(card);
          this.checkListedSources?.();
        };
      }
      const autoDubSwitch = panel.querySelector("[data-auto-dub-switch]");
      if (autoDubSwitch)
        autoDubSwitch.onclick = (event) => {
          event.stopPropagation();
          toggleAutoDub(this);
        };
      const cinemaSwitch = panel.querySelector("[data-cinema-fix-switch]");
      if (cinemaSwitch)
        cinemaSwitch.onclick = (event) => {
          event.stopPropagation();
          toggleCinemaFix(this);
        };
      const cinemaSound = panel.querySelector("[data-cinema-sound-switch]");
      if (cinemaSound)
        cinemaSound.onclick = (event) => {
          event.stopPropagation();
          toggleCinemaSound(this);
        };
      const autoDubAlways = panel.querySelector("[data-auto-dub-always]");
      if (autoDubAlways)
        autoDubAlways.onclick = (event) => {
          event.stopPropagation();
          toggleAutoDubAlways(this);
        };

      panel.querySelectorAll("[data-sound-level]").forEach((button) => {
        button.onclick = (event) => {
          event.stopPropagation();
          void chooseSoundLevel(this, button.dataset.soundLevel);
        };
      });

      const focusedCard = panel.querySelector(".player-source-card.focused");
      if (focusedCard && !this.soundNavKey) {
        this.scrollSourcesCardIntoView(focusedCard);
      }
      bindSourceScrollRail(panel);
      // A full render resets the chip row to its start; keep the selected quality chip in view, like Android.
      const chipRow = panel.querySelector(".player-sources-filters");
      const selectedChip = chipRow?.querySelector(".player-sources-filter.selected");
      if (selectedChip && chipRow.scrollWidth > chipRow.clientWidth) {
        const rowRect = chipRow.getBoundingClientRect();
        const chipRect = selectedChip.getBoundingClientRect();
        if (chipRect.left < rowRect.left) {
          chipRow.scrollLeft -= rowRect.left - chipRect.left;
        } else if (chipRect.right > rowRect.right) {
          chipRow.scrollLeft += chipRect.right - rowRect.right;
        }
      }
    },
    syncSourcesFocusDom() {
      const panel = this.uiRefs?.sourcesPanel;
      if (!panel || !this.sourcesPanelVisible) {
        return;
      }

      const zone = String(this.sourcesFocus?.zone || "filter");
      const index = Number(this.sourcesFocus?.index || 0);
      if (zone === "list") {
        const focusedStream = this.getFilteredSources(this.getOrderedStreamCandidates({ includeBroken: true }))[index];
        if (focusedStream) {
          this.sourcesFocus.key = streamMergeKey(focusedStream);
        }
      }
      const focusedNode = panel.querySelector(`[data-sources-zone="${zone}"][data-sources-index="${index}"]`);
      // Source/filter data can change asynchronously while the panel is open.
      // If the live DOM no longer represents the state, retain the existing full
      // render path so content and focus cannot become misaligned.
      if (!focusedNode) {
        this.renderSourcesPanel();
        return;
      }

      panel.querySelectorAll("[data-sources-zone].focused").forEach((node) => {
        if (node !== focusedNode) {
          node.classList.remove("focused");
        }
      });
      focusedNode.classList.add("focused");
      if (focusedNode.classList.contains("player-source-card")) {
        this.scrollSourcesCardIntoView(focusedNode);
      }
    }
  };
}
