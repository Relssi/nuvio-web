// The download queue: one file at a time, in parts, with pause and resume.
// Links are asked for just before each download (and again if one expires), so
// a long queue never holds links that have gone stale.
import { DownloadError, downloadInChunks, probeUrl } from "./downloadEngine.js";
import {
  ACTIVE_STATUSES,
  cloneSource,
  itemKey,
  loadItems,
  newId,
  sanitizeFilename,
  saveItems
} from "./downloadQueueStore.js";
import { mimeFor, nameWithExtension, sniffContainer } from "./fileKind.js";
import { DEFAULT_CHUNK_SIZE, alignDown } from "./rangePlan.js";
import { createSpeedMeter, formatBytes, secondsLeft } from "./transferStats.js";

const SAFETY_ROOM = 150 * 1024 * 1024;
const MAX_LINK_RENEWALS = 3;

const MESSAGES = {
  expired: "O link venceu e não deu para renovar",
  missing: "O arquivo não está mais no TorBox",
  network: "A conexão caiu. Toque em Tentar de novo",
  resolve: "Não consegui o link deste download",
  no_space: "Sem espaço no aparelho"
};

export function describeError(error) {
  if (error?.code === "no_space") return error.message;
  return MESSAGES[error?.code] || "O download falhou";
}

export function createDownloadManager({
  storage = globalThis.localStorage,
  resolveUrl,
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
  retryDelayMs = 800
} = {}) {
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

  const fail = (item, error) => {
    patch(item, {
      status: "failed",
      error: { code: error?.code || "network", message: describeError(error) },
      interrupted: false
    });
  };

  async function freshLink(item, signal) {
    let result;
    try {
      result = await resolveUrl(item, { signal });
    } catch (error) {
      if (signal?.aborted) throw new DownloadError("aborted");
      throw new DownloadError("resolve", MESSAGES.resolve, String(error?.message || error));
    }
    if (signal?.aborted) throw new DownloadError("aborted");
    if (result?.status !== "success" || !result.url) {
      throw new DownloadError("resolve", MESSAGES.resolve, String(result?.status || ""));
    }
    return result;
  }

  function goNative(item, link) {
    patch(item, {
      status: "native",
      nativeUrl: link.url,
      filename: item.filename || sanitizeFilename(link.filename),
      error: null,
      loaded: 0
    });
  }

  async function run(item) {
    const controller = new AbortController();
    const meter = createSpeedMeter({ now });
    const session = { id: item.id, controller, reason: null, sink: null };
    active = session;
    keepAwake.acquire();
    patch(item, { status: "preparing", error: null, interrupted: false, loaded: item.offset || 0 });
    try {
      let link = await freshLink(item, controller.signal);
      if (!item.filename && link.filename) item.filename = sanitizeFilename(link.filename);

      if (!isSupported()) return goNative(item, link);
      let probe;
      try {
        probe = await probeUrl(link.url, { fetchImpl, signal: controller.signal });
      } catch (error) {
        if (error.code === "blocked" || error.code === "no_range") return goNative(item, link);
        throw error;
      }

      if (item.total && item.total !== probe.total) item.offset = 0;
      item.total = probe.total;
      const room = await storageRoom();
      const missing = item.total - (item.offset || 0);
      if (room != null && room < missing + SAFETY_ROOM) {
        throw new DownloadError(
          "no_space",
          `Sem espaço no aparelho: faltam ${formatBytes(missing + SAFETY_ROOM - room)}`
        );
      }

      const startAt = alignDown(item.offset || 0, chunkSize);
      session.sink = await openSink(item.fileId, { truncateTo: startAt });
      patch(item, { status: "downloading", offset: startAt, total: item.total, loaded: startAt });

      let renewals = 0;
      let base = startAt;
      let received = 0;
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
          if (error.code !== "expired" || renewals >= MAX_LINK_RENEWALS) throw error;
          renewals += 1;
          link = await freshLink(item, controller.signal);
          base = item.offset;
          received = 0;
        }
      }
      await session.sink.close();
      session.sink = null;
      patch(item, { status: "done", offset: item.total, loaded: item.total, speed: 0, left: null });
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
      } else {
        fail(item, error);
      }
    } finally {
      active = null;
      keepAwake.release();
      queueMicrotask(pump);
    }
  }

  function pump() {
    if (active) return;
    const next = items.find((item) => item.status === "queued");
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
    enqueue({
      title,
      subtitle = "",
      poster = "",
      filename = "",
      source,
      context = {},
      sizeBytes = 0
    }) {
      const key = itemKey(source, context);
      const existing = items.find((item) => item.key === key);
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
        source: cloneSource(source),
        context: cloneSource(context),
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
      setTimeout(() => void removeFile?.(item.fileId).catch?.(() => {}), wasActive ? 300 : 0);
      pump();
    },

    // After a page that closed or a connection that dropped: continue what was
    // running, once, without waiting for a tap.
    resumeInterrupted() {
      for (const item of items) {
        if (item.status === "paused" && item.interrupted) {
          patch(item, { status: "queued", interrupted: false });
        } else if (item.status === "failed" && item.error?.code === "network") {
          patch(item, { status: "queued", error: null });
        }
      }
      pump();
    },

    // The finished file, read ahead so the Save button can act at once.
    async loadFile(id) {
      const item = find(id);
      if (!item || !["done", "saved"].includes(item.status)) return null;
      if (files.has(id)) return files.get(id);
      let file = await readFile(item.fileId);
      // Name it by what it really is, so the phone knows how to open it (B327).
      if (typeof Blob !== "undefined" && file instanceof Blob && typeof File !== "undefined") {
        const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
        const ext = sniffContainer(head);
        const name = nameWithExtension(item.filename || item.title, ext);
        file = new File([file], name, { type: mimeFor(ext) });
      }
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
      void removeFile?.(item.fileId)?.catch?.(() => {});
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
