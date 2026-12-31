// The download queue: one file at a time, in parts, with pause and resume.
// Links are asked for just before each download (and again if one expires), so
// a long queue never holds links that have gone stale.
import { sourceKey } from "./alternatives.js";
import {
  DownloadError,
  checkFileStart,
  downloadInChunks,
  probeUrl,
  validateFileStart
} from "./downloadEngine.js";
import {
  ACTIVE_STATUSES,
  cloneSource,
  itemKey,
  loadItems,
  newId,
  sanitizeFilename,
  saveItems
} from "./downloadQueueStore.js";
import { matchesSeasonDownload } from "./downloadExtras.js";
import { namedDownloadFile } from "./downloadFile.js";
import { DEFAULT_CHUNK_SIZE, alignDown } from "./rangePlan.js";
import { createSpeedMeter, formatBytes, secondsLeft } from "./transferStats.js";

const SAFETY_ROOM = 150 * 1024 * 1024;
const MAX_LINK_RENEWALS = 3;
const MAX_REOPENS = 3;

const MESSAGES = {
  expired: "O link venceu e não deu para renovar",
  missing: "O arquivo não está mais no TorBox",
  network: "A conexão caiu. Toque em Tentar de novo",
  resolve: "Não consegui o link deste download",
  no_space: "Sem espaço no aparelho",
  other_connection:
    "Esta fonte só funciona na internet que pediu o link. Desligue a VPN, se usar, e tente de novo ou escolha outra fonte",
  bad_file: "O link não entrega um vídeo",
  refused:
    "O aparelho não deixou gravar mais, provavelmente por falta de espaço. Libere espaço e toque em Tentar de novo",
  storage: "O aparelho interrompeu a gravação. Toque em Tentar de novo"
};

// Errors that mean this source is broken, so another one is tried (B329).
const SWITCHABLE = new Set([
  "resolve",
  "missing",
  "expired",
  "bad_file",
  "blocked",
  "other_connection"
]);

export function describeError(error) {
  if (["no_space", "quality_unavailable"].includes(error?.code)) return error.message;
  return MESSAGES[error?.code] || "O download falhou";
}

export function createDownloadManager({
  storage = globalThis.localStorage,
  resolveUrl,
  prepareUrl = async (link) => link,
  openSink,
  removeFile,
  readFile,
  storageRoom = async () => null,
  isSupported = () => false,
  fetchImpl = (...args) => fetch(...args),
  keepAwake = { acquire() {}, release() {} },
  now = () => Date.now(),
  concurrency = 4,
  chunkSize = DEFAULT_CHUNK_SIZE,
  retries = 4,
  retryDelayMs = 800,
  // (item, { tried }) => { source, link, filename, sizeBytes, sameAddon, skipped }
  findAlternative = null,
  maxSwitches = 4,
  minBytes = 0,
  // (item, error) after a download fails or needs the browser (B398).
  onProblem = () => {}
} = {}) {
  const prepared = new Map();
  let items = loadItems(storage);
  let active = null;
  const listeners = new Set();
  const files = new Map();
  let lastSave = 0;
  let lastEmit = 0;
  let emitTimer = null;

  const find = (id) => items.find((item) => item.id === id);
  const persist = (force = true) => {
    if (!force && now() - lastSave < 1500) return;
    lastSave = now();
    saveItems(items, storage);
  };
  const emitNow = () => {
    lastEmit = now();
    clearTimeout(emitTimer);
    emitTimer = null;
    for (const listener of listeners) {
      try {
        listener(items);
      } catch (_) {}
    }
  };
  const emit = ({ soft = false } = {}) => {
    if (!soft) return emitNow();
    if (now() - lastEmit >= 250) return emitNow();
    if (!emitTimer) emitTimer = setTimeout(emitNow, 250);
  };
  const patch = (item, fields, options) => {
    Object.assign(item, fields, { updatedAt: now() });
    persist(!options?.soft);
    emit(options);
  };

  const report = (item, error) => {
    try {
      onProblem(item, error);
    } catch (_) {}
  };

  const fail = (item, error, extra = "") => {
    report(item, error);
    patch(item, {
      status: "failed",
      note: null,
      error: { code: error?.code || "network", message: describeError(error) + extra },
      interrupted: false
    });
  };

  const canSwitch = (item, error) =>
    Boolean(findAlternative && item.media?.itemId && SWITCHABLE.has(error?.code));

  // The source failed: take the next one and start over from zero.
  async function trySwitch(item, error, session) {
    if (!canSwitch(item, error) || (item.switches || 0) >= maxSwitches) return false;
    const tried = [...(item.tried || [])];
    if (item.source) tried.push(sourceKey(item.source));
    const blocked = error.code === "blocked";
    patch(item, {
      status: "preparing",
      note: blocked
        ? "Esta fonte não deixa baixar pelo app. Procurando outra…"
        : "O link falhou. Procurando outra fonte…"
    });
    let alt = null;
    try {
      // The other files of an add-on that blocks the app are blocked too.
      alt = await findAlternative(item, {
        tried,
        avoidAddon: blocked || error.code === "other_connection"
      });
    } catch (_) {}
    if (session.reason === "cancel" || !find(item.id)) return true;
    tried.push(...(alt?.skipped || []));
    if (!alt?.source) {
      item.tried = tried;
      return false;
    }
    if (alt.link?.url) prepared.set(item.id, alt.link);
    if (blocked && !item.browserOnly) {
      item.browserOnly = {
        source: item.source,
        filename: item.filename,
        sizeBytes: item.sizeBytes || 0
      };
    }
    patch(item, {
      status: session.reason ? "paused" : "queued",
      source: cloneSource(alt.source),
      filename: alt.filename ? sanitizeFilename(alt.filename) : "",
      sizeBytes: alt.sizeBytes || item.sizeBytes || 0,
      tried,
      switches: (item.switches || 0) + 1,
      switchNote: blocked
        ? "Fonte trocada por outro addon: a anterior não deixa baixar pelo app"
        : alt.sameAddon
          ? "Fonte trocada por outra do mesmo addon: a anterior falhou"
          : "Fonte trocada por outro addon: a anterior falhou",
      note: null,
      offset: 0,
      total: 0,
      loaded: 0,
      error: null
    });
    return true;
  }

  async function freshLink(item, signal) {
    const ready = prepared.get(item.id);
    if (ready) {
      prepared.delete(item.id);
      return prepareUrl(ready, item, signal);
    }
    let result;
    try {
      result = await resolveUrl(item, { signal });
    } catch (error) {
      if (signal?.aborted) throw new DownloadError("aborted");
      if (error?.code === "quality_unavailable") throw error;
      throw new DownloadError("resolve", MESSAGES.resolve, String(error?.message || error));
    }
    if (signal?.aborted) throw new DownloadError("aborted");
    if (result?.status !== "success" || !result.url) {
      throw new DownloadError("resolve", MESSAGES.resolve, String(result?.status || ""));
    }
    return prepareUrl(result, item, signal);
  }

  // No source the app can read worked: back to the one the browser can fetch.
  async function backToBrowserSource(item, session) {
    const saved = item.browserOnly;
    if (!saved) return false;
    item.browserOnly = null;
    Object.assign(item, saved, { switchNote: null });
    try {
      const link = await freshLink(item, session.controller.signal);
      if (session.reason) return false;
      goNative(item, link);
      return true;
    } catch (_) {
      return false;
    }
  }

  function goNative(item, link) {
    patch(item, {
      status: "native",
      storedLocally: false,
      nativeUrl: link.url,
      filename: item.filename || sanitizeFilename(link.filename),
      error: null,
      loaded: 0
    });
  }

  async function downloadWhole(item, link, session, meter) {
    const signal = session.controller.signal;
    let response;
    try {
      response = await fetchImpl(link.url, { signal });
    } catch (error) {
      if (signal.aborted) throw new DownloadError("aborted");
      if (globalThis.navigator?.onLine === false) throw new DownloadError("network");
      throw new DownloadError("blocked", "", String(error?.message || error));
    }
    if (response.status === 401 || response.status === 403 || response.status === 410)
      throw new DownloadError("expired");
    if (response.status === 404) throw new DownloadError("missing");
    if (response.status !== 200) {
      await response.body?.cancel?.();
      throw new DownloadError("network");
    }
    if (!response.body?.getReader) return goNative(item, link);
    const reader = response.body.getReader();
    const total = Number(response.headers.get("content-length")) || 0;
    const type = String(response.headers.get("content-type") || "").toLowerCase();
    let offset = 0;
    try {
      if (total && total < minBytes) throw new DownloadError("bad_file");
      validateFileStart(type, new Uint8Array());
      const room = await storageRoom();
      if (room != null && room < Math.max(total, minBytes) + SAFETY_ROOM)
        throw new DownloadError("no_space", "Sem espaço no aparelho");
      session.sink = await openSink(item.fileId, { truncateTo: 0 });
      patch(item, { status: "downloading", offset: 0, loaded: 0, total });
      for (;;) {
        if (signal.aborted) throw new DownloadError("aborted");
        let part;
        try {
          part = await reader.read();
        } catch (error) {
          throw new DownloadError("network", "", String(error?.message || error));
        }
        const { done, value } = part;
        if (done) break;
        if (!value.length) continue;
        if (!offset) validateFileStart(type, value);
        // The OPFS sink transfers ownership of the buffer to its worker.
        const length = value.length;
        await session.sink.write(offset, value.slice());
        offset += length;
        meter.add(length);
        const speed = meter.bytesPerSecond();
        patch(
          item,
          {
            offset,
            loaded: offset,
            speed,
            left: total ? secondsLeft(total - offset, speed) : null
          },
          { soft: true }
        );
      }
      if (signal.aborted) throw new DownloadError("aborted");
      if (!offset || offset < minBytes || (total && offset !== total))
        throw new DownloadError("network");
      await session.sink.close();
      session.sink = null;
      patch(item, {
        status: "done",
        storedLocally: true,
        total: offset,
        offset,
        loaded: offset,
        speed: 0,
        left: null
      });
    } finally {
      try {
        await reader.cancel();
      } catch (_) {}
    }
  }

  async function run(item) {
    const controller = new AbortController();
    const meter = createSpeedMeter({ now });
    const session = { id: item.id, controller, reason: null, sink: null };
    active = session;
    keepAwake.acquire();
    patch(item, { status: "preparing", error: null, interrupted: false, loaded: item.offset || 0 });
    let link = null;
    try {
      link = await freshLink(item, controller.signal);
      if (link.sequential || !item.filename) {
        if (link.filename) item.filename = sanitizeFilename(link.filename);
      }

      if (!isSupported()) return goNative(item, link);
      if (link.sequential) return await downloadWhole(item, link, session, meter);
      let probe;
      try {
        probe = await probeUrl(link.url, { fetchImpl, signal: controller.signal });
      } catch (error) {
        if (error.code === "blocked" || error.code === "no_range")
          return await downloadWhole(item, link, session, meter);
        throw error;
      }

      if (item.total && item.total !== probe.total) item.offset = 0;
      item.total = probe.total;
      // The link test (B329): a real video, not an error page or a tiny file.
      if (minBytes && probe.total < minBytes) throw new DownloadError("bad_file");
      if (!(item.offset > 0)) {
        try {
          await checkFileStart(link.url, { fetchImpl, signal: controller.signal });
        } catch (error) {
          if (error.code !== "expired") throw error;
          link = await freshLink(item, controller.signal);
          await checkFileStart(link.url, { fetchImpl, signal: controller.signal });
        }
      }
      const room = await storageRoom();
      const missing = item.total - (item.offset || 0);
      if (room != null && room < missing + SAFETY_ROOM) {
        throw new DownloadError(
          "no_space",
          `Sem espaço no aparelho: faltam ${formatBytes(missing + SAFETY_ROOM - room)}`
        );
      }

      let renewals = 0;
      let reopens = 0;
      let base = 0;
      let received = 0;
      // Continues from what is really in the file, never past it.
      const openAt = async () => {
        const wanted = alignDown(item.offset || 0, chunkSize);
        session.sink = await openSink(item.fileId, { truncateTo: wanted });
        const size = session.sink.size;
        const startAt = Number.isFinite(size)
          ? Math.min(wanted, alignDown(size, chunkSize))
          : wanted;
        base = startAt;
        received = 0;
        patch(item, { status: "downloading", offset: startAt, total: item.total, loaded: startAt });
      };
      await openAt();
      for (;;) {
        try {
          await downloadInChunks({
            url: link.url,
            total: item.total,
            offset: item.offset,
            sink: session.sink,
            fetchImpl,
            concurrency,
            chunkSize,
            retries,
            retryDelayMs,
            signal: controller.signal,
            onBytes: (bytes) => {
              meter.add(Math.max(0, bytes));
              received += bytes;
              const loaded = Math.min(item.total, base + received);
              const speed = meter.bytesPerSecond();
              patch(
                item,
                { loaded, speed, left: secondsLeft(item.total - loaded, speed) },
                { soft: true }
              );
            },
            onProgress: ({ offset }) => {
              item.offset = offset;
              persist(false);
            }
          });
          break;
        } catch (error) {
          if (error.code === "storage" && !controller.signal.aborted && reopens < MAX_REOPENS) {
            // The device closed the file (app in the background): open it again.
            reopens = item.offset > base ? 1 : reopens + 1;
            try {
              await session.sink?.close();
            } catch (_) {}
            session.sink = null;
            await openAt();
            continue;
          }
          // Safari's words for the system refusing the bytes: its space estimate
          // is not the free space, so a full device only shows here (B401).
          if (/Failed to write/i.test(error?.detail || ""))
            throw new DownloadError("no_space", MESSAGES.refused, error.detail);
          if (error.code !== "expired" || renewals >= MAX_LINK_RENEWALS) throw error;
          renewals += 1;
          link = await freshLink(item, controller.signal);
          base = item.offset;
          received = 0;
        }
      }
      await session.sink.close();
      session.sink = null;
      patch(item, {
        status: "done",
        storedLocally: true,
        offset: item.total,
        loaded: item.total,
        speed: 0,
        left: null
      });
    } catch (error) {
      try {
        await session.sink?.close();
      } catch (_) {}
      if (error?.code === "aborted" || controller.signal.aborted) {
        if (session.reason === "cancel") return;
        patch(item, {
          status: "paused",
          speed: 0,
          left: null,
          interrupted: session.reason === "system"
        });
      } else if (await trySwitch(item, error, session)) {
        // Another source took its place in the queue.
      } else if (error?.code === "blocked" && link?.url) {
        report(item, error);
        goNative(item, link);
      } else if (SWITCHABLE.has(error?.code) && (await backToBrowserSource(item, session))) {
        report(item, error);
      } else {
        fail(
          item,
          error,
          canSwitch(item, error) ? ". Não achei outra fonte que funcione nessa resolução." : ""
        );
      }
    } finally {
      active = null;
      keepAwake.release();
      queueMicrotask(pump);
    }
  }

  function removeAll(item) {
    for (const name of [item.fileId, item.captions?.fileId]) {
      if (name) void removeFile?.(name)?.catch?.(() => {});
    }
  }

  function pump() {
    if (active) return;
    // The list displays newest first. Start from its other end so the oldest
    // queued item runs first, including queues saved by previous versions.
    let next = null;
    for (let index = items.length - 1; index >= 0; index -= 1) {
      if (items[index].status === "queued") {
        next = items[index];
        break;
      }
    }
    if (next) void run(next);
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(items);
      return () => listeners.delete(listener);
    },
    list: () => items,
    get: find,
    hasWork: () => items.some((item) => ["queued", ...ACTIVE_STATUSES].includes(item.status)),

    // Adds a download. The same title from the same release is not added twice.
    // `media` says which title and episode it is (for the subtitle and for
    // "already watched"). `plan` is an episode of a season download: its
    // version is picked just before it downloads (B329).
    enqueue({
      title,
      subtitle = "",
      poster = "",
      filename = "",
      source = null,
      context = {},
      sizeBytes = 0,
      media = null,
      plan = null
    }) {
      const key = plan
        ? [
            "plan",
            media?.videoId || "",
            context.season ?? "",
            context.episode ?? "",
            ...(plan.strictQuality ? [plan.quality] : [])
          ].join("|")
        : itemKey(source, context);
      const existing = items.find(
        (item) =>
          item.key === key ||
          (plan && media?.videoId && matchesSeasonDownload(item, media.videoId, plan))
      );
      if (existing) {
        if (["failed", "paused"].includes(existing.status)) this.resume(existing.id);
        return { item: existing, existed: true };
      }
      const id = newId(now());
      const item = {
        id,
        key,
        fileId: `${id}.bin`,
        title: title || "Download",
        subtitle,
        poster,
        filename: filename ? sanitizeFilename(filename) : "",
        source: source ? cloneSource(source) : null,
        context: cloneSource(context),
        media: media ? cloneSource(media) : null,
        plan: plan ? cloneSource(plan) : null,
        sizeBytes,
        total: 0,
        offset: 0,
        status: "queued",
        error: null,
        createdAt: now(),
        updatedAt: now()
      };
      items = [item, ...items];
      persist();
      emit();
      pump();
      return { item, existed: false };
    },

    pause(id) {
      const item = find(id);
      if (!item) return;
      if (active?.id === id) {
        active.reason = "user";
        active.controller.abort();
      } else if (item.status === "queued") {
        patch(item, { status: "paused" });
      }
    },

    resume(id) {
      const item = find(id);
      if (!item || !["paused", "failed", "native"].includes(item.status)) return;
      patch(item, { status: "queued", error: null, nativeUrl: undefined });
      pump();
    },

    cancel(id) {
      const item = find(id);
      if (!item) return;
      const wasActive = active?.id === id;
      if (wasActive) {
        active.reason = "cancel";
        active.controller.abort();
      }
      items = items.filter((entry) => entry.id !== id);
      files.delete(id);
      persist();
      emit();
      // The writer closes its handle before the file can be removed.
      setTimeout(() => removeAll(item), wasActive ? 300 : 0);
      pump();
    },

    // After a page that closed or a connection that dropped: continue what was
    // running, once, without waiting for a tap.
    resumeInterrupted() {
      for (const item of items) {
        if (item.status === "paused" && item.interrupted) {
          patch(item, { status: "queued", interrupted: false });
        } else if (item.status === "failed" && ["network", "storage"].includes(item.error?.code)) {
          patch(item, { status: "queued", error: null });
        }
      }
      pump();
    },

    // The finished file, read ahead so the Save button can act at once.
    async loadFile(id) {
      const item = find(id);
      if (!item || item.storedLocally === false || !["done", "saved"].includes(item.status))
        return null;
      if (files.has(id)) return files.get(id);
      const file = await namedDownloadFile(await readFile(item.fileId), item);
      files.set(id, file);
      return file;
    },
    fileFor: (id) => files.get(id) || null,

    markSaved(id) {
      const item = find(id);
      if (item && ["done", "saved", "native"].includes(item.status))
        patch(item, { status: "saved" });
    },

    // Frees the copy kept inside the app; the saved file stays on the device.
    removeCopy(id) {
      const item = find(id);
      if (!item) return;
      files.delete(id);
      items = items.filter((entry) => entry.id !== id);
      persist();
      emit();
      removeAll(item);
    },

    // Takes finished downloads off the list; the files stay (B398).
    setHidden(ids, hidden) {
      for (const id of ids) {
        const item = find(id);
        if (item && ["done", "saved"].includes(item.status)) item.hidden = Boolean(hidden);
      }
      persist();
      emit();
    },

    // Fields kept with a download: its subtitle, where it was left when
    // watched in the app, the version picked for a season episode.
    update(id, fields) {
      const item = find(id);
      if (item && fields) patch(item, fields);
    },

    snapshot() {
      return items.map((item) => ({
        id: item.id,
        status: item.status,
        offset: item.offset,
        total: item.total
      }));
    }
  };
}
