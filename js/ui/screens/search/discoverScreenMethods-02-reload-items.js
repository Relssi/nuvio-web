/* eslint-disable no-unused-vars */
import * as internals from "./discoverScreen.js";
import {
  RT_FILTER_DEFAULTS,
  RT_FILTER_OPTIONS,
  RT_FILTER_TITLES,
  countActiveRtFilters,
  hasRtScoreFilter,
  normalizeRtFilters,
  rtFilterLabel
} from "../../../core/rt/rtFilters.js";
import { isRtScoresLoaded, loadRtScores } from "../../../core/rt/rtScores.js";
import { STREAMING_SERVICES, fetchServicePage, serviceFor, serviceLabel } from "../../../core/discover/streamingServices.js";
import { TMDB_API_KEY } from "../../../config.js";
import { TmdbSettingsStore } from "../../../data/local/tmdbSettingsStore.js";

export function createDiscoverScreenMethods02() {
  const { Router, ScreenUtils, catalogRepository, focusWithoutAutoScroll, formatAddonTypeLabel, formatGenreLabel, t, RT_PICKER_KEYS } =
    internals;
  // With a score filter on, keep fetching catalog pages until enough titles
  // pass (or this many pages were read for the current filter set).
  const RT_FILL_MIN_VISIBLE = 24;
  const RT_FILL_MAX_PAGES = 8;

  return {
    getRtFilters() {
      this.rtFilters = normalizeRtFilters(this.rtFilters || RT_FILTER_DEFAULTS);
      return this.rtFilters;
    },
    getActiveRtFilterCount() {
      return countActiveRtFilters(this.getRtFilters());
    },
    getRtPickerTitle(kind) {
      return RT_FILTER_TITLES[RT_PICKER_KEYS[kind]] || "";
    },
    getRtPickerValueLabel(kind) {
      const key = RT_PICKER_KEYS[kind];
      return rtFilterLabel(key, this.getRtFilters()[key]);
    },
    clearRtFilters() {
      this.rtFilters = { ...RT_FILTER_DEFAULTS };
      this.openPicker = null;
      this.lastFocusedAction = "discoverFilterRtCritics";
      this.onRtFiltersChanged();
    },
    // Ver mais: the next page of the catalog, with or without filters (B331).
    loadMoreFromButton() {
      if (this.loading || !this.hasMore) return;
      const visible = Array.isArray(this.visibleItems) ? this.visibleItems.length : 0;
      this.rtFillPages = 0;
      this.rtFillTarget = visible + RT_FILL_MIN_VISIBLE;
      this.renderedItemsLimit = Math.max(Number(this.renderedItemsLimit) || 40, visible + 200);
      this.lastFocusedAction = "discoverLoadMore";
      void this.loadNextPage({ restoreFocusToGrid: false, preserveViewport: true });
    },
    onRtFiltersChanged() {
      this.rtFillPages = 0;
      this.rtFillTarget = 0;
      if (this.selectedService && this.getRtFilters().decade !== this.serviceDecade) {
        // The service list asks TMDB for the year itself.
        this.reloadItems({ suppressLoadingRender: true, preserveExistingItems: true, partialRender: true });
        return;
      }
      this.lastFocusedKey = null;
      this.lastFocusedDiscoverItemId = "";
      this.savedScrollTop = 0;
      if (!isRtScoresLoaded()) {
        void loadRtScores().then(() => this.requestRender());
      }
      this.visibleItems = this.getVisibleDiscoverItems();
      this.requestRender();
      this.maybeFillRtFilteredItems();
    },
    // Filters that hide titles on the screen (scores, year, a genre the catalog
    // cannot ask for) read more pages until enough titles show (B331: the year too).
    needsFilteredFill() {
      const filters = this.getRtFilters();
      return (
        hasRtScoreFilter(filters) ||
        Boolean(filters.decade && !this.selectedService) ||
        Boolean(!this.selectedService && !this.selectedCatalogSupportsGenre && this.selectedGenre && this.selectedGenre !== "Default")
      );
    },
    maybeFillRtFilteredItems() {
      if (!this.needsFilteredFill() || this.loading || !this.hasMore) return;
      if ((this.rtFillPages || 0) >= RT_FILL_MAX_PAGES) return;
      const visible = Array.isArray(this.visibleItems) ? this.visibleItems.length : 0;
      if (visible >= (this.rtFillTarget || RT_FILL_MIN_VISIBLE)) return;
      this.rtFillPages = (this.rtFillPages || 0) + 1;
      void this.loadNextPage({ restoreFocusToGrid: false, preserveViewport: true, suppressLoadingRender: true });
    },
    async reloadItems({ suppressLoadingRender = false, preserveExistingItems = false, partialRender = false } = {}) {
      const selectedCatalog = this.getSelectedCatalog();
      // Like Android cancelling discoverJob on reset: a filter change must
      // discard responses still in flight for the previous selection.
      this.discoverRequestToken = (this.discoverRequestToken || 0) + 1;
      this.captureViewState();
      this.serviceError = "";
      this.rtFillPages = 0;
      this.rtFillTarget = 0;
      this.nextSkip = 0;
      this.hasMore = true;
      this.renderedItemsLimit = 40;
      this.loading = true;
      this.lastFocusedKey = null;
      this.lastFocusedDiscoverItemId = "";
      this.pendingRestoreFocus = false;
      this.savedScrollTop = 0;
      if (!preserveExistingItems) {
        this.items = [];
      }
      if (!suppressLoadingRender && !this.suppressInitialLoadingRenders) {
        this.requestRender();
      }
      if (!selectedCatalog && !this.selectedService) {
        this.loading = false;
        this.hasMore = false;
        this.suppressInitialLoadingRenders = false;
        if (partialRender) {
          this.updateRenderedDiscoverResults();
        } else {
          this.requestRender();
        }
        return;
      }

      this.loading = false;
      await this.loadNextPage({
        restoreFocusToGrid: false,
        suppressLoadingRender,
        replaceExistingItems: preserveExistingItems,
        partialRender
      });
    },
    async loadNextPage({
      restoreFocusToGrid = true,
      preserveViewport = false,
      suppressLoadingRender = false,
      replaceExistingItems = false,
      partialRender = false
    } = {}) {
      if (this.loading || !this.hasMore) {
        return;
      }

      if (this.selectedService) {
        await this.loadNextServicePage({
          restoreFocusToGrid,
          preserveViewport,
          suppressLoadingRender,
          replaceExistingItems,
          partialRender
        });
        return;
      }
      const token = this.loadToken;
      const requestToken = this.discoverRequestToken;
      const selectedCatalog = this.getSelectedCatalog();
      if (!selectedCatalog) {
        this.hasMore = false;
        if (partialRender) {
          this.updateRenderedDiscoverResults();
        } else {
          this.requestRender();
        }
        return;
      }

      this.loading = true;
      this.captureViewState();
      this.pendingRestoreFocus = Boolean(restoreFocusToGrid);
      this.preserveViewportOnNextRender = Boolean(preserveViewport);
      if (!suppressLoadingRender && !preserveViewport && !this.suppressInitialLoadingRenders) {
        this.requestRender();
      }

      const extraArgs = {};
      if (this.selectedCatalogSupportsGenre && this.selectedGenre && this.selectedGenre !== "Default") {
        extraArgs.genre = this.selectedGenre;
      }

      const skip = Math.max(0, Number(this.nextSkip || 0));
      const result = await catalogRepository.getCatalog({
        addonBaseUrl: selectedCatalog.addonBaseUrl,
        addonId: selectedCatalog.addonId,
        addonName: selectedCatalog.addonName,
        catalogId: selectedCatalog.catalogId,
        catalogName: selectedCatalog.catalogName,
        type: selectedCatalog.type,
        skip,
        skipStep: selectedCatalog.skipStep,
        extraArgs,
        supportsSkip: selectedCatalog.supportsSkip !== false
      });

      if (token !== this.loadToken || requestToken !== this.discoverRequestToken) return;
      if (result.status !== "success") {
        this.loading = false;
        this.hasMore = false;
        this.preserveViewportOnNextRender = false;
        this.suppressInitialLoadingRenders = false;
        if (partialRender) {
          this.updateRenderedDiscoverResults();
        } else {
          this.requestRender();
        }
        return;
      }

      const incoming = Array.isArray(result?.data?.items) ? result.data.items : [];
      let addedCount = 0;
      if (replaceExistingItems) {
        this.items = [];
      } else if (!this.items.length) {
        this.items = [];
      }
      const reportedNextSkip = Number(result?.data?.nextSkip);
      if (incoming.length || (selectedCatalog.supportsSkip !== false && result?.data?.hasMore)) {
        const seen = new Set(this.items.map((item) => item.id));
        incoming.forEach((item) => {
          if (!item?.id || seen.has(item.id)) {
            return;
          }
          seen.add(item.id);
          this.items.push(item);
          addedCount += 1;
        });
        this.nextSkip =
          Number.isFinite(reportedNextSkip) && reportedNextSkip > skip
            ? Math.trunc(reportedNextSkip)
            : skip + (incoming.length || selectedCatalog.skipStep || 100);
      }
      this.hasMore = selectedCatalog.supportsSkip !== false && Boolean(result?.data?.hasMore);
      this.loading = false;
      if (!this.lastFocusedKey && this.items[0]?.id) {
        this.lastFocusedKey = `item:${this.items[0].id}`;
        this.lastFocusedDiscoverItemId = String(this.items[0].id);
      }
      this.pendingRestoreFocus = Boolean(restoreFocusToGrid);
      this.preserveViewportOnNextRender = Boolean(preserveViewport && addedCount > 0);
      this.suppressInitialLoadingRenders = false;
      void this.refreshWatchedTitleIds(this.items).then(() => {
        if (token === this.loadToken && Router.getCurrent() === "discover") {
          this.requestRender();
        }
      });
      if (partialRender) {
        this.updateRenderedDiscoverResults();
      } else {
        this.requestRender();
      }
      if (this.needsFilteredFill()) {
        this.visibleItems = this.getVisibleDiscoverItems();
        this.maybeFillRtFilteredItems();
      }
    },
    // One page of a streaming service, most popular first (B331).
    async loadNextServicePage({
      restoreFocusToGrid = true,
      preserveViewport = false,
      suppressLoadingRender = false,
      replaceExistingItems = false,
      partialRender = false
    } = {}) {
      const token = this.loadToken;
      const requestToken = this.discoverRequestToken;
      const page = Math.max(0, Number(this.nextSkip || 0)) + 1;
      const decade = this.getRtFilters().decade;
      this.loading = true;
      this.captureViewState();
      this.pendingRestoreFocus = Boolean(restoreFocusToGrid);
      this.preserveViewportOnNextRender = Boolean(preserveViewport);
      if (!suppressLoadingRender && !preserveViewport && !this.suppressInitialLoadingRenders) this.requestRender();
      let result;
      try {
        result = await fetchServicePage({
          service: this.selectedService,
          type: this.selectedType === "series" ? "series" : "movie",
          genre: this.selectedGenre,
          decade,
          page,
          language: TmdbSettingsStore.get().language || "pt-BR",
          apiKey: String(TMDB_API_KEY || "").trim()
        });
      } catch (error) {
        result = { status: "error", message: String(error?.message || error) };
      }
      if (token !== this.loadToken || requestToken !== this.discoverRequestToken) return;
      this.loading = false;
      this.suppressInitialLoadingRenders = false;
      if (result.status !== "success") {
        this.hasMore = false;
        this.preserveViewportOnNextRender = false;
        this.serviceError =
          result.message === "no_tmdb"
            ? "O filtro por serviço precisa do TMDB, que não está configurado neste app."
            : `Não consegui abrir a lista de ${serviceLabel(this.selectedService)}. Tente de novo.`;
        if (partialRender) this.updateRenderedDiscoverResults();
        else this.requestRender();
        return;
      }
      this.serviceDecade = decade;
      if (replaceExistingItems || page === 1) this.items = [];
      const seen = new Set(this.items.map((item) => item.id));
      let addedCount = 0;
      result.items.forEach((item) => {
        if (!item?.id || seen.has(item.id)) return;
        seen.add(item.id);
        this.items.push(item);
        addedCount += 1;
      });
      this.nextSkip = page;
      this.hasMore = result.hasMore;
      if (!this.lastFocusedKey && this.items[0]?.id) {
        this.lastFocusedKey = `item:${this.items[0].id}`;
        this.lastFocusedDiscoverItemId = String(this.items[0].id);
      }
      this.pendingRestoreFocus = Boolean(restoreFocusToGrid);
      this.preserveViewportOnNextRender = Boolean(preserveViewport && addedCount > 0);
      void this.refreshWatchedTitleIds(this.items).then(() => {
        if (token === this.loadToken && Router.getCurrent() === "discover") this.requestRender();
      });
      if (partialRender) this.updateRenderedDiscoverResults();
      else this.requestRender();
      if (this.needsFilteredFill()) {
        this.visibleItems = this.getVisibleDiscoverItems();
        this.maybeFillRtFilteredItems();
      }
    },
    shouldAutoLoadMore(index) {
      if (this.loading || !this.hasMore) {
        return false;
      }
      const list = Array.isArray(this.visibleItems) ? this.visibleItems : this.items;
      const remaining = list.length - 1 - Number(index || 0);
      return remaining <= 10;
    },
    shouldAutoLoadMoreFromScroll(scroller) {
      if (!(scroller instanceof HTMLElement) || this.loading || !this.hasMore) {
        return false;
      }
      const remaining = scroller.scrollHeight - (scroller.scrollTop + scroller.clientHeight);
      return remaining <= 640;
    },
    getPickerOptions(kind) {
      if (kind === "type") {
        return this.typeOptions.map((value) => ({
          value,
          label: formatAddonTypeLabel(value)
        }));
      }
      if (kind === "catalog") {
        return this.catalogOptions.map((entry) => ({
          value: entry.key,
          label: entry.catalogName || t("discover_select_catalog", {}, "Select")
        }));
      }
      if (kind === "service") {
        return STREAMING_SERVICES.map((entry) => ({ value: entry.value, label: entry.label }));
      }
      if (kind === "genre") {
        return this.genreOptions.map((value) => ({
          value,
          label: formatGenreLabel(value)
        }));
      }
      const rtKey = RT_PICKER_KEYS[kind];
      if (rtKey) {
        return RT_FILTER_OPTIONS[rtKey].map((value) => ({ value, label: rtFilterLabel(rtKey, value) }));
      }
      return [];
    },
    getCurrentPickerValue(kind) {
      if (kind === "type") return this.selectedType;
      if (kind === "catalog") return this.selectedCatalogKey;
      if (kind === "genre") return this.selectedGenre || "Default";
      if (kind === "service") return this.selectedService || "";
      if (RT_PICKER_KEYS[kind]) return this.getRtFilters()[RT_PICKER_KEYS[kind]];
      return "";
    },
    setPickerValue(kind, value) {
      const rtKey = RT_PICKER_KEYS[kind];
      if (rtKey) {
        const current = this.getRtFilters();
        if (current[rtKey] === value) return;
        this.rtFilters = normalizeRtFilters({ ...current, [rtKey]: value });
        this.onRtFiltersChanged();
        return;
      }
      if (kind === "service") {
        const next = serviceFor(value) ? value : "";
        if (next === (this.selectedService || "")) return;
        this.selectedService = next;
        this.reloadItems({ suppressLoadingRender: true, preserveExistingItems: true, partialRender: true });
        return;
      }
      if (kind === "type") {
        if (!value || value === this.selectedType) return;
        this.selectedType = value;
        this.updateCatalogOptions();
        this.reloadItems({
          suppressLoadingRender: true,
          preserveExistingItems: true,
          partialRender: true
        });
        return;
      }
      if (kind === "catalog") {
        if (!value || (value === this.selectedCatalogKey && !this.selectedService)) return;
        // Picking a catalog leaves the service list (B331).
        this.selectedService = "";
        this.selectedCatalogKey = value;
        this.updateGenreOptions();
        this.reloadItems({
          suppressLoadingRender: true,
          preserveExistingItems: true,
          partialRender: true
        });
        return;
      }
      if (kind === "genre") {
        const safeValue = value || "Default";
        if (safeValue === this.selectedGenre) return;
        this.selectedGenre = safeValue;
        if (!this.selectedCatalogSupportsGenre && !this.selectedService) {
          this.syncRenderedFilterValues();
          this.onRtFiltersChanged();
          return;
        }
        this.reloadItems({
          suppressLoadingRender: true,
          preserveExistingItems: true,
          partialRender: true
        });
      }
    },
    syncRenderedFilterValues() {
      const valueByKind = {
        type: formatAddonTypeLabel(this.selectedType),
        catalog: this.getSelectedCatalog()?.catalogName || t("discover_select_catalog", {}, "Select"),
        genre: formatGenreLabel(this.selectedGenre || "Default"),
        service: serviceLabel(this.selectedService)
      };
      Object.keys(RT_PICKER_KEYS).forEach((kind) => {
        valueByKind[kind] = this.getRtPickerValueLabel(kind);
      });
      Object.entries(valueByKind).forEach(([kind, value]) => {
        const node = this.container?.querySelector(`.library-picker-anchor[data-picker="${kind}"] .library-picker-value`);
        if (node instanceof HTMLElement) {
          node.textContent = value;
        }
      });
    },
    closePickerMenuInDom(focusAction = "") {
      if (!this.container) {
        return;
      }
      this.lastRenderedOpenPicker = null;
      this.clearClosingPicker();
      Array.from(this.container.querySelectorAll(".discover-picker-row .library-picker")).forEach((node) => {
        node.classList.remove("open", "closing");
        const menu = node.querySelector(".library-picker-menu");
        if (menu) {
          menu.remove();
        }
      });
      Array.from(this.container.querySelectorAll(".discover-picker-row .library-picker-anchor")).forEach((node) => {
        node.setAttribute("aria-expanded", "false");
      });
      this.syncRenderedFilterValues();
      const target = focusAction ? this.container.querySelector(`.discover-filter[data-action="${focusAction}"]`) : null;
      if (target instanceof HTMLElement) {
        this.container.querySelectorAll(".focusable.focused").forEach((node) => {
          if (node !== target) {
            node.classList.remove("focused");
          }
        });
        target.classList.add("focused");
        focusWithoutAutoScroll(target);
      }
    },
    updateRenderedDiscoverResults() {
      if (!this.container || !this.container.querySelector(".discover-shell")) {
        this.requestRender();
        return;
      }
      const selectedCatalog = this.getSelectedCatalog();
      const subtitleNode = this.container.querySelector("#discoverContextLabel");
      if (subtitleNode instanceof HTMLElement) {
        subtitleNode.textContent = this.getDiscoverContextLabel(selectedCatalog);
      }
      const gridNode = this.container.querySelector("#discoverGridMount");
      if (gridNode instanceof HTMLElement) {
        gridNode.classList.toggle("discover-grid-landscape", Boolean(this.layoutPrefs?.modernLandscapePostersEnabled));
        const loadedPosters = this.captureLoadedDiscoverPosters();
        gridNode.innerHTML = this.renderDiscoverCards(selectedCatalog);
        this.restoreLoadedDiscoverPosters(loadedPosters);
      }
      const loadingNode = this.container.querySelector("#discoverLoadingMount");
      if (loadingNode instanceof HTMLElement) {
        loadingNode.innerHTML = this.renderDiscoverLoadingMarkup();
      }

      ScreenUtils.indexFocusables(this.container);
      this.buildNavigationModel();
      this.bindCardEvents();
      this.scheduleDiscoverPosterHydration();

      if (this.isSidebarRootRoute() && this.focusZone === "sidebar") {
        this.focusSidebarNode();
        return;
      }

      const focusedFilter = this.container.querySelector(".discover-filter.focused");
      if (focusedFilter instanceof HTMLElement) {
        focusWithoutAutoScroll(focusedFilter);
        this.scrollContentToTop();
        return;
      }

      if (this.pendingRestoreFocus) {
        const scrollMode = this.preserveViewportOnNextRender ? "none" : "center";
        this.pendingRestoreFocus = false;
        this.preserveViewportOnNextRender = false;
        this.restoreFocusedCard({ scrollMode });
        this.syncOpenPickerScroll();
        return;
      }
      this.restoreScrollState();
      const scrollMode = this.preserveViewportOnNextRender ? "none" : "center";
      this.preserveViewportOnNextRender = false;
      this.restoreContentFocus({ scrollMode });
      this.syncOpenPickerScroll();
    }
  };
}
