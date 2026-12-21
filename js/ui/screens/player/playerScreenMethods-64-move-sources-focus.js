import { isAudioMenuOn } from "./playerAudioMenu.js";
/* eslint-disable no-unused-vars */
import { playingAddon } from "./sourcesPanelPage.js";
import * as internals from "./playerScreenContext.js";

export function createPlayerScreenMethods64() {
  const {
    PlayerController,
    streamMergeKey,
    ASPECT_MODE_DEFINITIONS,
    normalizeAspectMode,
    parseAspectRatio,
    resolveAspectRender,
    DeviceLocalPlayerPreferences,
    Environment,
    SOURCE_NAVIGATION_REPEAT_THROTTLE_MS,
    isSelectKeyCode,
    clamp
  } = internals;

  return {
    moveSourcesFocus(direction) {
      // Android: any move (Up included) keeps the panel from jumping to the playing stream later.
      this.sourcesUserMoved = true;
      const orderedSources = this.getOrderedStreamCandidates({ includeBroken: true });
      const filters = this.getSourceFilters(orderedSources);
      const list = this.getFilteredSources(orderedSources);
      this.ensureSourcesFocus(filters, list);
      const zone = this.sourcesFocus.zone;
      let index = Number(this.sourcesFocus.index || 0);

      if (zone === "top") {
        const topActionCount = this.canPlayWithoutAudio() ? 3 : 2;
        if (direction === "left") {
          this.sourcesFocus = { zone: "top", index: clamp(index - 1, 0, topActionCount - 1) };
          return;
        }
        if (direction === "right") {
          this.sourcesFocus = { zone: "top", index: clamp(index + 1, 0, topActionCount - 1) };
          return;
        }
        if (direction === "down") {
          if (filters.length) {
            this.sourcesFocus = {
              zone: "filter",
              index: clamp(filters.indexOf(this.sourceFilter), 0, filters.length - 1)
            };
          } else if (list.length) {
            this.sourcesFocus = { zone: "list", index: 0 };
          }
          return;
        }
        return;
      }

      if (zone === "filter") {
        if (direction === "left" || direction === "right") {
          // Android: focusing an addon chip selects its filter.
          const next = filters[index + (direction === "right" ? 1 : -1)];
          if (next) {
            this.setSourceFilter(next);
            this.renderSourcesPanel();
          }
          return;
        }
        if (direction === "up") {
          this.sourcesFocus = { zone: "top", index: 0 };
          return;
        }
        if (direction === "down" && list.length) {
          // The list restarts from the top on every filter change, so Down lands on its first result.
          this.sourcesFocus = { zone: "list", index: 0 };
        }
        return;
      }

      if (zone === "list") {
        if (direction === "left" || direction === "right") {
          // Android: Left/Right in the source list switch to the previous/next addon filter.
          const current = filters.indexOf(this.sourceFilter);
          const next = filters[current + (direction === "right" ? 1 : -1)];
          if (current >= 0 && next) {
            this.setSourceFilter(next);
            this.renderSourcesPanel();
          }
          return;
        }
        if (direction === "up") {
          if (index > 0) {
            this.sourcesFocus = { zone: "list", index: index - 1 };
          } else if (filters.length) {
            this.sourcesFocus = {
              zone: "filter",
              index: clamp(filters.indexOf(this.sourceFilter), 0, filters.length - 1)
            };
          } else {
            this.sourcesFocus = { zone: "top", index: 0 };
          }
          return;
        }
        if (direction === "down") {
          this.sourcesFocus = {
            zone: "list",
            index: clamp(index + 1, 0, Math.max(0, list.length - 1))
          };
        }
      }
    },
    async activateSourcesFocus() {
      const zone = this.sourcesFocus.zone;
      const index = Number(this.sourcesFocus.index || 0);
      const orderedSources = this.getOrderedStreamCandidates({ includeBroken: true });
      const filters = this.getSourceFilters(orderedSources);
      const list = this.getFilteredSources(orderedSources);

      if (zone === "top") {
        if (index === 0) {
          await this.reloadSources({ forceRefresh: true, clearBroken: true });
          return;
        }
        if (index === 2 && this.canPlayWithoutAudio()) {
          await this.playCurrentStreamWithoutAudio();
          return;
        }
        this.closeSourcesPanel();
        return;
      }

      if (zone === "filter") {
        const selected = filters[clamp(index, 0, Math.max(0, filters.length - 1))] || "all";
        this.setSourceFilter(selected);
        this.renderSourcesPanel();
        // The website only browses a picture quality; a source is what plays (B225).
        return;
      }

      const selectedStream = list[clamp(index, 0, Math.max(0, list.length - 1))] || null;
      if (selectedStream) {
        // The card answers at once and a second tap on it does nothing, so nobody
        // has to guess whether the switch was taken (B274).
        const switchKey = streamMergeKey(selectedStream);
        if (this.sourceSwitchKey === switchKey) return;
        this.sourceSwitchKey = switchKey;
        // Picking a source of another add-on moves the window to that add-on page,
        // with the new source highlighted (B330).
        this.sourceSwitchStream = selectedStream;
        this.soundAddon = playingAddon(selectedStream) || this.soundAddon;
        this.sourcesFocus = { zone: "list", index: 0, key: switchKey };
        this.renderSourcesPanel();
        try {
          this.rearmSourceFallback?.(selectedStream);
          await this.playStreamCandidate(selectedStream, { preservePlaybackState: true });
        } finally {
          if (this.sourceSwitchKey === switchKey) {
            this.sourceSwitchKey = null;
            this.sourceSwitchStream = null;
          }
          if (this.sourcesPanelVisible) this.renderSourcesPanel();
        }
      }
    },
    async handleSourcesPanelKey(event) {
      const keyCode = Number(event?.keyCode || 0);
      const isDirectionalKey = keyCode >= 37 && keyCode <= 40;
      if (isDirectionalKey && event?.repeat) {
        const now = Date.now();
        if (now - Number(this.sourcesLastNavigationRepeatAt || 0) < SOURCE_NAVIGATION_REPEAT_THROTTLE_MS) {
          return true;
        }
        this.sourcesLastNavigationRepeatAt = now;
      }
      if (keyCode === 82) {
        await this.reloadSources({ forceRefresh: true, clearBroken: true });
        return true;
      }
      if (isAudioMenuOn() && (await this.handleSoundNavKey(keyCode))) {
        return true;
      }
      if (!isAudioMenuOn() && this.uiRefs?.sourcesPanel?.querySelector("[data-addon-chip]") && (await this.handleSoundNavKey(keyCode))) {
        return true;
      }

      if (keyCode === 37) {
        this.moveSourcesFocus("left");
        this.syncSourcesFocusDom();
        return true;
      }
      if (keyCode === 39) {
        this.moveSourcesFocus("right");
        this.syncSourcesFocusDom();
        return true;
      }
      if (keyCode === 38) {
        this.moveSourcesFocus("up");
        this.syncSourcesFocusDom();
        return true;
      }
      if (keyCode === 40) {
        this.moveSourcesFocus("down");
        this.syncSourcesFocusDom();
        return true;
      }
      if (isSelectKeyCode(keyCode)) {
        await this.activateSourcesFocus();
        return true;
      }

      return false;
    },
    // Arrow keys (computer) and the TV remote walk every control of the quality
    // window by where it is on the screen (B222).
    soundNavItems() {
      const panel = this.uiRefs?.sourcesPanel;
      const selector =
        "[data-sources-zone], [data-addon-chip], [data-sound-level], [data-auto-dub-switch], [data-cinema-fix-switch], [data-cinema-sound-switch], [data-auto-dub-always], [data-audio-row], [data-source-more]";
      return Array.from(panel?.querySelectorAll?.(selector) || []).filter((node) => node.getClientRects?.().length > 0);
    },
    soundNavKeyOf(node) {
      const d = node.dataset || {};
      if (d.sourcesZone === "list" && d.sourceKey) return `z:list:${d.sourceKey}`;
      if (d.sourcesZone) return `z:${d.sourcesZone}:${d.sourcesIndex}`;
      if (d.addonChip !== undefined) return `c:${d.addonChip}`;
      if (d.soundLevel) return `l:${d.soundLevel}`;
      if (d.audioRow !== undefined) return `a:${d.audioRow}`;
      if (d.autoDubSwitch !== undefined) return "s";
      if (d.autoDubAlways !== undefined) return "sa";
      if (d.cinemaFixSwitch !== undefined) return "cf";
      if (d.cinemaSoundSwitch !== undefined) return "cs";
      if (d.sourceMore !== undefined) return "more";
      return "m";
    },
    markSoundNav(node, { scroll = true } = {}) {
      const panel = this.uiRefs?.sourcesPanel;
      panel?.querySelectorAll?.(".kb-focus, [data-sources-zone].focused").forEach((el) => {
        if (el !== node) el.classList.remove("kb-focus", "focused");
      });
      if (!node) return;
      node.classList.add("kb-focus");
      this.soundNavKey = this.soundNavKeyOf(node);
      this.sourcesUserMoved = true;
      if (node.dataset?.sourcesZone) {
        this.sourcesFocus = {
          zone: node.dataset.sourcesZone,
          index: Number(node.dataset.sourcesIndex || 0),
          ...(node.dataset.sourceKey ? { key: node.dataset.sourceKey } : {})
        };
      }
      const zoneNode = node.closest?.(".player-sound-sources") || node.closest?.(".player-sources-list");
      if (scroll && zoneNode && typeof node.scrollIntoView === "function") {
        const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        node.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "nearest", inline: "nearest" });
      }
    },
    reapplySoundNav() {
      if (!this.soundNavKey) return;
      const node = this.soundNavItems().find((item) => this.soundNavKeyOf(item) === this.soundNavKey);
      if (node) this.markSoundNav(node, { scroll: false });
    },
    async handleSoundNavKey(keyCode) {
      const isSelect = isSelectKeyCode(keyCode);
      if (!isSelect && !(keyCode >= 37 && keyCode <= 40)) return false;
      const items = this.soundNavItems();
      if (!items.length) return false;
      const current = items.find((item) => item.classList.contains("kb-focus"));
      if (!current) {
        if (!isSelect) {
          this.markSoundNav(
            items.find((item) => item.dataset?.sourcesZone === "filter" && item.classList.contains("selected")) || items[0]
          );
          return true;
        }
        return false;
      }
      if (isSelect) {
        const d = current.dataset || {};
        if (d.sourcesZone === "filter") {
          // OK on a quality moves on to its sources, it does not close anything.
          const firstSource = items.find((item) => item.dataset?.sourcesZone === "list");
          if (firstSource) this.markSoundNav(firstSource);
          return true;
        }
        if (d.sourcesZone) {
          this.sourcesFocus = { zone: d.sourcesZone, index: Number(d.sourcesIndex || 0) };
          await this.activateSourcesFocus();
        } else {
          current.click();
        }
        return true;
      }
      if (keyCode === 40 && current.dataset?.addonChip !== undefined) {
        const currentTop = current.getBoundingClientRect().top;
        const hasNextAddonRow = items.some(
          (item) => item.dataset?.addonChip !== undefined && item.getBoundingClientRect().top > currentTop + 14
        );
        if (!hasNextAddonRow) {
          const firstSource = items.find((item) => item.dataset?.sourcesZone === "list");
          if (firstSource) {
            this.markSoundNav(firstSource);
            return true;
          }
        }
      }
      const sourceList = current.closest?.(".player-sound-sources");
      if (sourceList && (keyCode === 38 || keyCode === 40)) {
        const localItems = items.filter((item) => sourceList.contains(item));
        const next = localItems[localItems.indexOf(current) + (keyCode === 40 ? 1 : -1)];
        if (next) {
          this.markSoundNav(next);
          return true;
        }
        if (keyCode === 38) {
          const addons = items.filter((item) => item.dataset?.addonChip !== undefined);
          const selected = addons.find((item) => item.classList.contains("selected"));
          if (selected || addons.length) {
            this.markSoundNav(selected || addons[addons.length - 1]);
            return true;
          }
        }
        if (keyCode === 40) {
          const audio = items.find(
            (item) => item.dataset?.audioRow !== undefined || item.dataset?.soundLevel || item.dataset?.autoDubSwitch !== undefined
          );
          if (audio) this.markSoundNav(audio);
          return true;
        }
      }
      const from = current.getBoundingClientRect();
      const fx = from.left + from.width / 2;
      const fy = from.top + from.height / 2;
      const boxes = items.map((item) => {
        const r = item.getBoundingClientRect();
        return { item, cx: r.left + r.width / 2, cy: r.top + r.height / 2, top: r.top, bottom: r.bottom };
      });
      let best = null;
      if (keyCode === 37 || keyCode === 39) {
        // Along the same row only: the nearest one on that side.
        let bestGap = Infinity;
        for (const box of boxes) {
          if (box.item === current || box.cy < from.top || box.cy > from.bottom) continue;
          const gap = keyCode === 39 ? box.cx - fx : fx - box.cx;
          if (gap > 1 && gap < bestGap) {
            bestGap = gap;
            best = box.item;
          }
        }
      } else {
        // Up and down walk the rows one by one, so no row is skipped; inside
        // the next row the control closest to where you are is chosen.
        const rows = [];
        [...boxes]
          .sort((left, right) => left.top - right.top)
          .forEach((box) => {
            const row = rows[rows.length - 1];
            if (row && Math.abs(box.top - row.top) <= 14) row.boxes.push(box);
            else rows.push({ top: box.top, boxes: [box] });
          });
        const here = rows.findIndex((row) => row.boxes.some((box) => box.item === current));
        const target = rows[here + (keyCode === 40 ? 1 : -1)];
        if (target) {
          let bestGap = Infinity;
          for (const box of target.boxes) {
            const gap = Math.abs(box.cx - fx);
            if (gap < bestGap) {
              bestGap = gap;
              best = box.item;
            }
          }
        }
      }
      if (best) {
        this.markSoundNav(best);
        // Left/right along the qualities shows that quality straight away.
        if ((keyCode === 37 || keyCode === 39) && best.dataset?.sourcesZone === "filter" && current.dataset?.sourcesZone === "filter") {
          const index = Number(best.dataset.sourcesIndex || 0);
          const filters = this.getSourceFilters(this.getOrderedStreamCandidates({ includeBroken: true }));
          this.sourcesFocus = { zone: "filter", index };
          this.setSourceFilter(filters[index] || "all");
          this.renderSourcesPanel();
        }
      }
      return true;
    },
    // On the website the list zone is the sound column: the remote walks its
    // rows, and OK presses the focused one (the sources list is not drawn).
    handleSoundRowsKey(keyCode) {
      if (this.sourcesFocus?.zone !== "list") return false;
      const panel = this.uiRefs?.sourcesPanel;
      const rows = Array.from(panel?.querySelectorAll?.("[data-audio-row]") || []);
      const index = clamp(Number(this.sourcesFocus.index || 0), 0, Math.max(0, rows.length - 1));
      const focus = (next) => {
        this.sourcesFocus = { zone: "list", index: next };
        panel?.querySelectorAll?.("[data-sources-zone].focused").forEach((node) => {
          node.classList.remove("focused");
        });
        rows.forEach((row, position) => {
          row.classList.toggle("focused", position === next);
          row.style.outline = position === next ? "2px solid #fff" : "";
        });
        rows[next]?.scrollIntoView?.({ block: "nearest" });
      };
      // The index left by the hidden sources list means nothing until a row is marked.
      const marked = rows.some((row) => row.classList.contains("focused"));
      if (isSelectKeyCode(keyCode)) {
        if (marked) rows[index]?.click();
        else focus(0);
        return true;
      }
      if (keyCode === 40) {
        focus(marked ? Math.min(index + 1, Math.max(0, rows.length - 1)) : 0);
        return true;
      }
      if (keyCode === 38 && marked && index > 0) {
        focus(index - 1);
        return true;
      }
      if (keyCode === 38) {
        rows.forEach((row) => {
          row.classList.remove("focused");
          row.style.outline = "";
        });
        const filters = this.getSourceFilters(this.getOrderedStreamCandidates({ includeBroken: true }));
        this.sourcesFocus = filters.length
          ? { zone: "filter", index: clamp(filters.indexOf(this.sourceFilter), 0, filters.length - 1) }
          : { zone: "top", index: 0 };
        this.syncSourcesFocusDom();
        return true;
      }
      return keyCode === 37 || keyCode === 39;
    },
    showAspectToast(label, durationMs = 1400) {
      const toast = this.uiRefs?.aspectToast;
      if (!toast) {
        return;
      }

      toast.textContent = label;
      toast.classList.remove("hidden");

      if (this.aspectToastTimer) {
        clearTimeout(this.aspectToastTimer);
      }

      this.aspectToastTimer = setTimeout(
        () => {
          toast.classList.add("hidden");
        },
        Math.max(500, Number(durationMs) || 1400)
      );
    },
    getAspectModeDefinition(mode = this.aspectModes?.[this.aspectModeIndex]) {
      const modeId = normalizeAspectMode(typeof mode === "object" ? mode?.id : mode);
      return this.aspectModes?.find((candidate) => candidate.id === modeId) || this.aspectModes?.[0] || ASPECT_MODE_DEFINITIONS[0];
    },
    getVideoAspectRatio(video = PlayerController.video) {
      const explicitAspectCandidates = [
        video?.pixelWidthHeightRatio,
        video?.pixelAspectRatio,
        video?.videoAspectRatio,
        video?.displayAspectRatio,
        video?.aspectRatio
      ];
      for (const candidate of explicitAspectCandidates) {
        const aspect = parseAspectRatio(candidate);
        if (aspect && aspect > 0) {
          const width = Number(video?.videoWidth || 0);
          const height = Number(video?.videoHeight || 0);
          if (candidate === video?.pixelWidthHeightRatio && width > 0 && height > 0) {
            return (width / height) * aspect;
          }
          if (candidate === video?.pixelWidthHeightRatio) {
            continue;
          }
          return aspect;
        }
      }

      const videoWidth = Number(video?.videoWidth || 0);
      const videoHeight = Number(video?.videoHeight || 0);
      if (videoWidth > 0 && videoHeight > 0) {
        return videoWidth / videoHeight;
      }

      const avplayDimensions =
        typeof PlayerController.getAvPlayVideoDimensions === "function" ? PlayerController.getAvPlayVideoDimensions() : null;
      const avplayAspect = parseAspectRatio(avplayDimensions?.aspect);
      if (avplayAspect && avplayAspect > 0) {
        return avplayAspect;
      }
      const avplayWidth = Number(avplayDimensions?.width || 0);
      const avplayHeight = Number(avplayDimensions?.height || 0);
      return avplayWidth > 0 && avplayHeight > 0 ? avplayWidth / avplayHeight : null;
    },
    applyAspectMode({ showToast = false } = {}) {
      // The post-play window owns the playback surface, including its AVPlay
      // display rect, until it returns to the player. Lifecycle refreshes
      // (canplay after a seek, track changes) must not restore full screen
      // behind the overlay.
      if (this.isPostPlayVisible?.()) {
        return;
      }
      const mode = this.getAspectModeDefinition();
      const video = PlayerController.video;
      if (video) {
        const rect = this.calculateAspectRect(mode.id, video);
        // The post-play mini window keeps the same aspect handling as the
        // full-screen player, like Android's player surface modifier.
        this.aspectDisplayMethod = rect.displayMethod;
        const usingTizenAvPlay = Boolean(Environment.isTizen() && PlayerController.isUsingAvPlay?.());
        const usingTizenHtmlVideo = Environment.isTizen() && !usingTizenAvPlay;
        // Keep the video element on the player viewport wherever native text
        // tracks render inside it. Tizen positions those cues against the
        // viewport, so a letterboxed element clips their bottom line; webOS
        // also needs the full viewport for its screensaver.
        // Browser: the page is zoomed to fit the window (browser-viewport-scale.js),
        // so a rect measured in window pixels lands too small and to the left.
        // Filling the virtual canvas and letting object-fit center the picture
        // keeps it centered at any window size (B24).
        const usingBrowserVideo = Environment.isBrowser();
        const useFullViewport = Environment.isWebOS() || usingTizenHtmlVideo || usingBrowserVideo;
        const canTransformVideo = !Environment.isWebOS() && !usingTizenAvPlay;
        const videoRect = usingTizenAvPlay ? rect.displayRect : rect;
        video.style.position = "fixed";
        if (useFullViewport) {
          video.style.left = "0px";
          video.style.top = "0px";
          // Inline styles skip the build's vw/vh rewrite, so use the canvas
          // variables directly; without them (TV apps) they are plain vw/vh.
          video.style.width = usingBrowserVideo ? "calc(100 * var(--nuvio-vw, 1vw))" : "100vw";
          video.style.height = usingBrowserVideo ? "calc(100 * var(--nuvio-vh, 1vh))" : "100vh";
          video.style.objectFit = mode.objectFit;
        } else {
          video.style.left = `${Math.round(videoRect.x)}px`;
          video.style.top = `${Math.round(videoRect.y)}px`;
          video.style.width = `${Math.round(videoRect.width)}px`;
          video.style.height = `${Math.round(videoRect.height)}px`;
          video.style.objectFit = "fill";
        }
        video.style.maxWidth = "none";
        video.style.maxHeight = "none";
        video.style.background = "black";
        video.style.transformOrigin = "center center";
        const stretchByObjectFit = usingTizenHtmlVideo && mode.id === "STRETCH";
        video.style.transform =
          !canTransformVideo || stretchByObjectFit || usingBrowserVideo || (rect.scaleX === 1 && rect.scaleY === 1)
            ? "none"
            : `scale(${rect.scaleX}, ${rect.scaleY})`;
        // B318: a cinema recording keeps its zoom on the cinema's screen.
        const cinema = video.dataset?.cinemaTransform;
        if (cinema) video.style.transform = video.style.transform === "none" ? cinema : `${video.style.transform} ${cinema}`;
        if (typeof PlayerController.setAvPlayDisplayRect === "function") {
          PlayerController.setAvPlayDisplayRect(rect.displayRect, rect.displayMethod);
        }
      }
      if (showToast) {
        this.showAspectToast(mode.label);
      }
      this.renderBitmapSubtitleAtCurrentTime({ force: true });
    },
    calculateAspectRect(mode = "ORIGINAL", video = PlayerController.video) {
      const viewport =
        typeof PlayerController.getPlayerViewportSize === "function"
          ? PlayerController.getPlayerViewportSize()
          : {
              width: Math.max(1, Number(window.innerWidth || document.documentElement?.clientWidth || globalThis.screen?.width || 1920)),
              height: Math.max(1, Number(window.innerHeight || document.documentElement?.clientHeight || globalThis.screen?.height || 1080))
            };
      const viewportWidth = viewport.width;
      const viewportHeight = viewport.height;
      const normalizedMode = normalizeAspectMode(typeof mode === "object" ? mode?.id : mode);
      const videoAspect = this.getVideoAspectRatio(video);
      const render = resolveAspectRender(normalizedMode, viewportWidth, viewportHeight, videoAspect);
      const displayRect = Environment.isTizen()
        ? { x: 0, y: 0, width: viewportWidth, height: viewportHeight }
        : {
            x: render.x,
            y: render.y,
            width: render.width,
            height: render.height
          };
      return {
        ...render,
        mode: normalizedMode,
        displayRect
      };
    },
    cycleAspectMode() {
      this.aspectModeIndex = (this.aspectModeIndex + 1) % this.aspectModes.length;
      const mode = this.getAspectModeDefinition();
      DeviceLocalPlayerPreferences.setAspectMode(mode.id);
      this.applyAspectMode({ showToast: true });
    }
  };
}
