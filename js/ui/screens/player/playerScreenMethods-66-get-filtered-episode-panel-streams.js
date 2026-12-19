/* eslint-disable no-unused-vars */
import * as internals from "./playerScreenContext.js";
import { focusWithoutScroll } from "../../navigation/focusWithoutScroll.js";
import { preferDubbedStreams } from "../../../core/streams/streamOrdering.js";
import { isAudioMenuOn } from "./playerAudioMenu.js";
import { filterWindowStreams, knownStreams, streamWindowTarget } from "./playerStreamWindow.js";

export function createPlayerScreenMethods66() {
  const { streamRepository, sortStreamsBySizeAscending, isSelectKeyCode, t, clamp, normalizeItemType, streamMergeKey, mergeStreamItems } =
    internals;

  return {
    getFilteredEpisodePanelStreams() {
      const streams = Array.isArray(this.episodePanelStreams) ? this.episodePanelStreams : [];
      const filtered =
        this.episodePanelStreamFilter === "all"
          ? streams
          : streams.filter((stream) => String(stream?.addonName || "") === this.episodePanelStreamFilter);
      const ordered = preferDubbedStreams(sortStreamsBySizeAscending(filtered));
      return isAudioMenuOn() ? filterWindowStreams(this, ordered) : ordered;
    },
    closeEpisodeStreamsView() {
      // A movie has no episode list to go back to.
      if (!this.episodes.length) {
        this.hideEpisodePanel();
        return;
      }
      streamRepository.setLocalPluginSearchPaused(true);
      this.episodePanelStreamLoadToken = Number(this.episodePanelStreamLoadToken || 0) + 1;
      this.episodePanelMode = "episodes";
      this.episodePanelStreamsLoading = false;
      this.episodePanelStreamsError = "";
      this.episodePanelFocusZone = "episodes";
      this.renderEpisodePanel();
    },
    async openEpisodeStreamsView({ forceReload = false } = {}) {
      streamRepository.setLocalPluginSearchPaused(false);
      const selected = streamWindowTarget(this);
      if (!selected?.id) {
        return;
      }
      this.episodePanelMode = "streams";
      this.episodePanelStreamVideoId = String(selected.id);
      this.episodePanelStreamFilter = "all";
      this.episodePanelStreamFocus = { zone: "actions", index: 0 };
      this.episodePanelStreamsError = "";
      this.episodePanelStreamsLoading = true;
      this.episodePanelStreams = [];
      this.renderEpisodePanel();

      const itemType = this.params?.itemType || (this.episodes.length ? "series" : "movie");
      const cacheKey = this.getStreamCacheKey(selected.id, normalizeItemType(itemType), selected.season, selected.episode);
      if (forceReload) {
        this.streamCandidatesByVideoId?.delete?.(cacheKey);
      }
      const token = Number(this.episodePanelStreamLoadToken || 0) + 1;
      this.episodePanelStreamLoadToken = token;
      const isCurrentRequest = () =>
        token === this.episodePanelStreamLoadToken &&
        this.episodePanelVisible &&
        this.episodePanelMode === "streams" &&
        !this.switchingEpisode &&
        String(this.episodePanelStreamVideoId || "") === String(selected.id);
      const applyStreams = (streams) => {
        if (!isCurrentRequest()) return;
        const previousStreams = this.getFilteredEpisodePanelStreams();
        const focus = this.episodePanelStreamFocus;
        const previousStream = focus?.zone === "streams" ? previousStreams[focus.index] : null;
        const previousFilter = this.getEpisodePanelStreamFilters()[focus?.index];
        const firstResults = this.episodePanelStreamsLoading && streams.length > 0;
        // A new search arrives in pieces: the list only grows meanwhile.
        if (streams.length) this.episodePanelStreams = mergeStreamItems(this.episodePanelStreams, streams);
        if (streams.length) this.episodePanelStreamsLoading = false;
        if (previousStream) {
          const key = streamMergeKey(previousStream);
          const filtered = this.getFilteredEpisodePanelStreams();
          const index = filtered.findIndex((stream) => stream === previousStream || (key && streamMergeKey(stream) === key));
          this.episodePanelStreamFocus = {
            zone: "streams",
            index: index >= 0 ? index : clamp(focus.index, 0, Math.max(0, filtered.length - 1))
          };
        } else if (focus?.zone === "filters") {
          this.episodePanelStreamFocus = {
            zone: "filters",
            index: Math.max(0, this.getEpisodePanelStreamFilters().indexOf(previousFilter))
          };
        } else if (firstResults && focus?.zone === "actions" && focus.index === 0) {
          this.episodePanelStreamFocus = { zone: "streams", index: 0 };
        }
        this.renderEpisodePanel();
      };
      // Website (B99): show what is already known and search again every time,
      // so nobody has to press Reload.
      const web = isAudioMenuOn();
      if (web && !forceReload) applyStreams(knownStreams(this, selected, cacheKey));
      this.episodePanelStreamsRefreshing = web;
      try {
        const streams = await this.getPlayableStreamsForVideo(selected.id, itemType, {
          season: selected.season,
          episode: selected.episode,
          forceRefresh: forceReload || web,
          onChunk: applyStreams
        });
        if (!isCurrentRequest()) return;
        this.episodePanelStreamsRefreshing = false;
        applyStreams(streams);
        if (this.episodePanelStreamsLoading || web) {
          this.episodePanelStreamsLoading = false;
          this.renderEpisodePanel();
        }
      } catch (_error) {
        if (!isCurrentRequest()) return;
        this.episodePanelStreamsRefreshing = false;
        this.episodePanelStreamsLoading = false;
        // With a list already on screen, a failed new search is not an error.
        if (this.episodePanelStreams.length) {
          this.renderEpisodePanel();
          return;
        }
        this.episodePanelStreamsError = t("panel_failed_load_streams", {}, "Failed to load streams");
        this.renderEpisodePanel();
      }
    },
    updateEpisodeStreamFocus() {
      const panel = this.uiRefs?.root?.querySelector("#episodeSidePanel");
      if (!panel || !this.episodePanelVisible || this.episodePanelMode !== "streams") return;
      const focus = this.episodePanelStreamFocus || { zone: "actions", index: 0 };
      const selectors = {
        close: "[data-episode-action='close']",
        actions: `[data-episode-stream-action='${focus.index === 1 ? "reload" : "back"}']`,
        filters: `[data-episode-stream-filter-index="${Number(focus.index) || 0}"]`,
        streams: `[data-episode-stream-index="${Number(focus.index) || 0}"]`
      };
      const target = panel.querySelector(selectors[focus.zone] || selectors.actions);
      panel.querySelectorAll(".focused").forEach((node) => node.classList.remove("focused"));
      target?.classList.add("focused");
      this.scrollEpisodePanelIntoView();
    },
    moveEpisodeStreamFocus(direction) {
      const filters = this.getEpisodePanelStreamFilters();
      const streams = this.getFilteredEpisodePanelStreams();
      const focus = this.episodePanelStreamFocus || { zone: "actions", index: 0 };
      let index = Number(focus.index || 0);

      if (focus.zone === "close") {
        if (direction === "down") {
          this.episodePanelStreamFocus = { zone: "actions", index: 0 };
        }
        return;
      }
      if (focus.zone === "actions") {
        if (direction === "left" || direction === "right") {
          this.episodePanelStreamFocus = {
            zone: "actions",
            index: clamp(index + (direction === "right" ? 1 : -1), 0, 1)
          };
        } else if (direction === "up") {
          this.episodePanelStreamFocus = { zone: "close", index: 0 };
        } else if (direction === "down") {
          this.episodePanelStreamFocus = filters.length
            ? {
                zone: "filters",
                index: clamp(filters.indexOf(this.episodePanelStreamFilter), 0, filters.length - 1)
              }
            : { zone: "streams", index: 0 };
        }
        return;
      }
      if (focus.zone === "filters") {
        if (direction === "left" || direction === "right") {
          // Android: focusing an addon chip selects its filter.
          const next = filters[index + (direction === "right" ? 1 : -1)];
          if (next) {
            this.episodePanelStreamFilter = next;
            this.episodePanelStreamFocus = { zone: "filters", index: filters.indexOf(next) };
            this.renderEpisodePanel();
          }
        } else if (direction === "up") {
          this.episodePanelStreamFocus = { zone: "actions", index: 0 };
        } else if (direction === "down" && streams.length) {
          this.episodePanelStreamFocus = { zone: "streams", index: 0 };
        }
        return;
      }
      if (focus.zone === "streams") {
        if (direction === "left" || direction === "right") {
          // Android: Left/Right in the stream list switch to the previous/next addon filter.
          const current = filters.indexOf(this.episodePanelStreamFilter);
          const next = filters[current + (direction === "right" ? 1 : -1)];
          if (current >= 0 && next) {
            this.episodePanelStreamFilter = next;
            this.episodePanelStreamFocus = { zone: "filters", index: filters.indexOf(next) };
            this.renderEpisodePanel();
          }
          return;
        }
        if (direction === "up") {
          this.episodePanelStreamFocus =
            index > 0
              ? { zone: "streams", index: index - 1 }
              : {
                  zone: "filters",
                  index: clamp(filters.indexOf(this.episodePanelStreamFilter), 0, Math.max(0, filters.length - 1))
                };
        } else if (direction === "down") {
          this.episodePanelStreamFocus = {
            zone: "streams",
            index: clamp(index + 1, 0, Math.max(0, streams.length - 1))
          };
        }
      }
    },
    async activateEpisodeStreamFocus() {
      const focus = this.episodePanelStreamFocus || { zone: "actions", index: 0 };
      if (focus.zone === "close") {
        this.hideEpisodePanel();
        return;
      }
      if (focus.zone === "actions") {
        if (Number(focus.index || 0) === 0) {
          this.closeEpisodeStreamsView();
        } else {
          await this.openEpisodeStreamsView({ forceReload: true });
        }
        return;
      }
      if (focus.zone === "filters") {
        const filters = this.getEpisodePanelStreamFilters();
        this.episodePanelStreamFilter = filters[clamp(Number(focus.index || 0), 0, Math.max(0, filters.length - 1))] || "all";
        this.episodePanelStreamFocus = {
          zone: "filters",
          index: Math.max(0, filters.indexOf(this.episodePanelStreamFilter))
        };
        this.renderEpisodePanel();
        return;
      }
      const streams = this.getFilteredEpisodePanelStreams();
      const selectedStream = streams[clamp(Number(focus.index || 0), 0, Math.max(0, streams.length - 1))] || null;
      if (selectedStream) {
        await this.playEpisodeFromPanel(selectedStream);
      }
    },
    handleEpisodePanelKey(event) {
      if (!this.episodePanelVisible) {
        return false;
      }
      const keyCode = Number(event?.keyCode || event?.which || event?.originalKeyCode || 0);
      const isNavigationKey = keyCode === 37 || keyCode === 38 || keyCode === 39 || keyCode === 40 || isSelectKeyCode(keyCode);
      if (!isNavigationKey) {
        return false;
      }
      event?.preventDefault?.();
      event?.stopPropagation?.();
      event?.stopImmediatePropagation?.();

      if (this.episodePanelMode === "streams") {
        if (keyCode === 37) {
          this.moveEpisodeStreamFocus("left");
        } else if (keyCode === 38) {
          this.moveEpisodeStreamFocus("up");
        } else if (keyCode === 39) {
          this.moveEpisodeStreamFocus("right");
        } else if (keyCode === 40) {
          this.moveEpisodeStreamFocus("down");
        } else if (isSelectKeyCode(keyCode)) {
          void this.activateEpisodeStreamFocus();
          return true;
        }
        this.updateEpisodeStreamFocus();
        return true;
      }

      if (this.episodeSeasonMenuOpen) {
        const seasons = this.getEpisodePanelSeasons();
        if (isSelectKeyCode(keyCode)) {
          this.selectEpisodeSeason(this.episodeSeasonMenuIndex);
        } else {
          const delta = keyCode === 37 || keyCode === 38 ? -1 : 1;
          this.episodeSeasonMenuIndex = clamp(Number(this.episodeSeasonMenuIndex || 0) + delta, 0, Math.max(0, seasons.length - 1));
          this.renderEpisodePanel();
        }
        return true;
      }

      const seasons = this.getEpisodePanelSeasons();
      const hasSeasonTabs = seasons.length > 0;
      const zone = this.episodePanelFocusZone || "episodes";

      if (keyCode === 38) {
        if (zone === "episodes") {
          this.episodePanelFocusZone = hasSeasonTabs ? "seasons" : "close";
          this.renderEpisodePanel();
        } else if (zone === "seasons") {
          this.episodePanelFocusZone = "close";
          this.renderEpisodePanel();
        }
        return true;
      }

      if (keyCode === 40) {
        if (zone === "close" || zone === "seasons") {
          this.episodePanelFocusZone = "episodes";
          this.renderEpisodePanel();
        }
        return true;
      }

      if (keyCode === 37 || keyCode === 39) {
        const delta = keyCode === 37 ? -1 : 1;
        if (zone === "episodes") {
          this.moveEpisodePanel(delta);
        } else if (zone === "seasons") {
          const seasonIndex = Math.max(0, seasons.indexOf(Number(this.episodePanelSeason)));
          if (delta > 0 && seasonIndex === seasons.length - 1) {
            this.episodePanelFocusZone = "close";
            this.renderEpisodePanel();
          } else {
            this.moveEpisodePanelSeason(delta);
          }
        } else if (zone === "close" && delta < 0 && hasSeasonTabs) {
          this.episodePanelFocusZone = "seasons";
          this.renderEpisodePanel();
        }
        return true;
      }

      if (isSelectKeyCode(keyCode)) {
        if (this.episodePanelFocusZone === "close") {
          this.hideEpisodePanel();
          return true;
        }
        if (this.episodePanelFocusZone === "seasons") {
          this.toggleEpisodeSeasonMenu();
          return true;
        }
        // Commit once on key-up. The episode uses the playing provider directly.
        if (!event?.repeat) this.episodePanelPendingSelect = true;
        return true;
      }

      return true;
    },
    scrollEpisodePanelIntoView() {
      const panel = this.uiRefs?.root?.querySelector("#episodeSidePanel");
      if (!panel || !this.episodePanelVisible) {
        return;
      }

      const scrollVerticallyWithin = (container, target, padding = 12) => {
        if (!container || !target) {
          return;
        }
        const containerRect = container.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        if (targetRect.top < containerRect.top + padding) {
          container.scrollTop -= containerRect.top + padding - targetRect.top;
        } else if (targetRect.bottom > containerRect.bottom - padding) {
          container.scrollTop += targetRect.bottom - (containerRect.bottom - padding);
        }
      };

      const scrollHorizontallyWithin = (container, target, padding = 8) => {
        if (!container || !target) {
          return;
        }
        const containerRect = container.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        if (targetRect.left < containerRect.left + padding) {
          const left = container.scrollLeft - (containerRect.left + padding - targetRect.left);
          if (container.scrollTo)
            container.scrollTo({
              left,
              behavior: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "auto" : "smooth"
            });
          else container.scrollLeft = left;
        } else if (targetRect.right > containerRect.right - padding) {
          const left = container.scrollLeft + targetRect.right - (containerRect.right - padding);
          if (container.scrollTo)
            container.scrollTo({
              left,
              behavior: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "auto" : "smooth"
            });
          else container.scrollLeft = left;
        }
      };

      const selected = panel.querySelector(".player-episode-item.focused") || panel.querySelector(".player-episode-item.selected");
      scrollHorizontallyWithin(panel.querySelector(".player-episode-list"), selected, 4);

      // Android keeps the selected season tab in view even while focus is on the episodes.
      const focusedSeason = panel.querySelector(".player-episode-season-option.focused");
      scrollVerticallyWithin(panel.querySelector(".player-episode-season-menu"), focusedSeason);

      const focusedStream = panel.querySelector(".player-episode-stream-card.focused");
      scrollVerticallyWithin(panel.querySelector(".player-episode-stream-list"), focusedStream);

      const focusedFilter = panel.querySelector(".player-episode-stream-filter.focused");
      scrollHorizontallyWithin(panel.querySelector(".player-episode-stream-filters"), focusedFilter);

      focusWithoutScroll(panel.querySelector(".focused"));
    }
  };
}
