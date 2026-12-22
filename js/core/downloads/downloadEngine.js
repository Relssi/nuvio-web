// Downloads one file in byte ranges, several at once, and hands every range to
// a "sink" that writes it at its place in the file. A range that fails is
// tried again; the unbroken part already written is what a later run resumes.
import { ChunkTracker, DEFAULT_CHUNK_SIZE, alignDown } from "./rangePlan.js";

export class DownloadError extends Error {
  constructor(code, message, detail = "") {
    super(message || code);
    this.name = "DownloadError";
    this.code = code;
    this.detail = detail;
  }
}

const sleep = (ms, signal) =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener?.(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });

const abortError = () => new DownloadError("aborted", "Download interrompido");

// "bytes 0-0/12345" -> 12345
export function totalFromContentRange(value) {
  const match = /\/(\d+)\s*$/.exec(String(value || ""));
  return match ? Number(match[1]) : 0;
}

function statusError(status) {
  if (status === 401 || status === 403 || status === 410)
    return new DownloadError("expired", "O link do download venceu", String(status));
  if (status === 404) return new DownloadError("missing", "O arquivo não existe mais", "404");
  return null;
}

async function lengthOf(url, { headers, fetchImpl, signal }) {
  const own = new AbortController();
  const relay = () => own.abort();
  signal?.addEventListener?.("abort", relay, { once: true });
  try {
    const response = await fetchImpl(url, { headers, signal: own.signal });
    const length = Number(response.headers?.get?.("content-length") || 0);
    own.abort();
    return response.status === 200 && length > 0 ? length : 0;
  } catch (_) {
    return 0;
  } finally {
    signal?.removeEventListener?.("abort", relay);
  }
}

// Asks for the first byte to learn the size and whether ranges work. A failure
// without any answer is almost always the server not allowing the page to read
// the file (CORS): "blocked".
export async function probeUrl(url, { headers = {}, fetchImpl = fetch, signal } = {}) {
  let response;
  try {
    response = await fetchImpl(url, { headers: { ...headers, Range: "bytes=0-0" }, signal });
  } catch (error) {
    if (signal?.aborted) throw abortError();
    throw new DownloadError(
      "blocked",
      "O servidor não deixa o app baixar em partes",
      String(error?.message || error)
    );
  }
  try {
    await response.body?.cancel?.();
  } catch (_) {}
  const known = statusError(response.status);
  if (known) throw known;
  if (response.status === 206) {
    const total = totalFromContentRange(response.headers?.get?.("content-range"));
    if (total > 0) return { total };
    // The server answers ranges but does not let the page read Content-Range:
    // the size is then taken from Content-Length of a plain request, which the
    // browser always shows. The body is dropped at once.
    const length = await lengthOf(url, { headers, fetchImpl, signal });
    if (length > 0) return { total: length };
  }
  if (response.status === 200 || response.status === 206) {
    throw new DownloadError(
      "no_range",
      "O servidor não aceita baixar em partes",
      String(response.status)
    );
  }
  throw new DownloadError(
    "network",
    `O servidor respondeu ${response.status}`,
    String(response.status)
  );
}

async function readRange(response, length, onBytes, signal) {
  const target = new Uint8Array(length);
  if (!response.body?.getReader) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.length !== length) throw new DownloadError("network", "Parte incompleta");
    onBytes(length);
    return buffer;
  }
  const reader = response.body.getReader();
  let filled = 0;
  try {
    while (filled < length) {
      if (signal?.aborted) throw abortError();
      const { done, value } = await reader.read();
      if (done) break;
      if (filled + value.length > length)
        throw new DownloadError("network", "Parte maior que o pedido");
      target.set(value, filled);
      filled += value.length;
      onBytes(value.length);
    }
  } finally {
    try {
      await reader.cancel();
    } catch (_) {}
  }
  if (filled !== length) throw new DownloadError("network", "Parte incompleta");
  return target;
}

export async function downloadInChunks({
  url,
  headers = {},
  total,
  offset = 0,
  sink,
  fetchImpl = fetch,
  concurrency = 4,
  chunkSize = DEFAULT_CHUNK_SIZE,
  retries = 4,
  retryDelayMs = 800,
  signal,
  onProgress = () => {},
  onBytes = () => {}
} = {}) {
  if (!(total > 0)) throw new DownloadError("no_range", "Tamanho do arquivo desconhecido");
  const tracker = new ChunkTracker({ total, chunkSize, startOffset: offset });
  const inner = new AbortController();
  const stop = () => inner.abort();
  signal?.addEventListener?.("abort", stop, { once: true });
  if (signal?.aborted) stop();
  let failure = null;

  const fetchChunk = async (chunk) => {
    let attempt = 0;
    for (;;) {
      if (inner.signal.aborted) throw abortError();
      let counted = 0;
      try {
        const response = await fetchImpl(url, {
          headers: { ...headers, Range: `bytes=${chunk.start}-${chunk.end}` },
          signal: inner.signal
        });
        const known = statusError(response.status);
        if (known) throw known;
        if (response.status === 200)
          throw new DownloadError("no_range", "O servidor ignorou o pedido de parte");
        if (response.status !== 206)
          throw new DownloadError("network", `O servidor respondeu ${response.status}`);
        return await readRange(
          response,
          chunk.length,
          (bytes) => {
            counted += bytes;
            onBytes(bytes);
          },
          inner.signal
        );
      } catch (error) {
        if (inner.signal.aborted) throw abortError();
        const fatal = error instanceof DownloadError && error.code !== "network";
        // Bytes that were counted for a range that has to be fetched again.
        if (counted) onBytes(-counted);
        attempt += 1;
        if (fatal || attempt > retries) {
          throw error instanceof DownloadError
            ? error
            : new DownloadError("network", "A conexão caiu", String(error?.message || error));
        }
        await sleep(retryDelayMs * 2 ** (attempt - 1), inner.signal);
      }
    }
  };

  const worker = async () => {
    for (;;) {
      if (inner.signal.aborted) return;
      const chunk = tracker.next();
      if (!chunk) return;
      try {
        const bytes = await fetchChunk(chunk);
        await sink.write(chunk.start, bytes);
        const saved = tracker.complete(chunk.index);
        onProgress({ offset: saved, total });
      } catch (error) {
        tracker.giveBack(chunk.index);
        if (!failure && !(error instanceof DownloadError && error.code === "aborted"))
          failure = error;
        stop();
        return;
      }
    }
  };

  const count = Math.max(1, Math.min(concurrency, tracker.count - tracker.firstIndex));
  await Promise.all(Array.from({ length: count }, worker));
  signal?.removeEventListener?.("abort", stop);
  if (failure) throw failure;
  if (signal?.aborted) throw abortError();
  if (!tracker.done) throw new DownloadError("network", "O download ficou incompleto");
  await sink.flush?.();
  return { total, offset: tracker.offset, startedAt: alignDown(offset, chunkSize) };
}

// The link test before a download starts (B329): the first bytes must be a
// video, not an error page. A link that is gone or refused says so here.
export async function checkFileStart(url, { headers = {}, fetchImpl = fetch, signal } = {}) {
  let response;
  try {
    response = await fetchImpl(url, { headers: { ...headers, Range: "bytes=0-4095" }, signal });
  } catch (_error) {
    if (signal?.aborted) throw abortError();
    return;
  }
  if (response.status === 404 || response.status === 410) throw new DownloadError("missing");
  if (response.status === 401 || response.status === 403) throw new DownloadError("expired");
  if (!response.ok) return;
  const type = String(response.headers?.get?.("content-type") || "").toLowerCase();
  const bytes = new Uint8Array(await response.arrayBuffer());
  validateFileStart(type, bytes);
}

export function validateFileStart(type, bytes) {
  const start = new TextDecoder()
    .decode(bytes.slice(0, 64))
    .replace(/^[\s\uFEFF]+/, "")
    .toLowerCase();
  if (
    type.includes("text/html") ||
    type.includes("application/json") ||
    start.startsWith("<") ||
    start.startsWith("{")
  ) {
    throw new DownloadError("bad_file", "O link não entrega um vídeo");
  }
}
