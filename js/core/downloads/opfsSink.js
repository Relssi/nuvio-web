// Where a download is kept while it runs: a file in the site's private storage
// (OPFS). Writing to it needs a small worker; it is made from text so there is
// no extra file to ship. Works on Chrome/Brave (Android) and Safari (iPhone).
const DIR = "nuvio-downloads";

const WORKER_SOURCE = `
const open = new Map();
const folder = async () => {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(${JSON.stringify(DIR)}, { create: true });
};
const ops = {
  async open({ name, truncateTo }) {
    // B398: an iPad closes the file when the app goes to the background; closing
    // that dead handle throws, and must not stop the file from opening again.
    const stale = open.get(name);
    open.delete(name);
    try { stale?.close(); } catch (_) {}
    const dir = await folder();
    const handle = await dir.getFileHandle(name, { create: true });
    const access = await handle.createSyncAccessHandle();
    open.set(name, access);
    // Never grows the file: missing bytes would become a hole of zeros.
    if (typeof truncateTo === "number" && access.getSize() > truncateTo) access.truncate(truncateTo);
    return access.getSize();
  },
  async write({ name, offset, buffer }) {
    const access = open.get(name);
    if (!access) throw new Error("file not open");
    const data = new Uint8Array(buffer);
    const written = access.write(data, { at: offset });
    if (written !== data.length) throw new Error("short write " + written + "/" + data.length);
    return written;
  },
  async flush({ name }) { open.get(name)?.flush(); return true; },
  async close({ name }) {
    const access = open.get(name);
    open.delete(name);
    if (access) { try { access.flush(); } finally { access.close(); } }
    return true;
  },
  async remove({ name }) {
    const access = open.get(name);
    if (access) { try { access.close(); } catch (_) {} open.delete(name); }
    const dir = await folder();
    try { await dir.removeEntry(name); } catch (error) { if (error?.name !== "NotFoundError") throw error; }
    return true;
  }
};
self.onmessage = async (event) => {
  const { id, op, args, } = event.data;
  try {
    const result = await ops[op](args || {});
    self.postMessage({ id, ok: true, result });
  } catch (error) {
    self.postMessage({ id, ok: false, error: String(error?.name || "Error") + ": " + String(error?.message || error) });
  }
};
`;

export function isOpfsSupported(root = globalThis) {
  return Boolean(
    root.navigator?.storage?.getDirectory &&
    typeof root.Worker === "function" &&
    typeof root.Blob === "function" &&
    root.URL?.createObjectURL
  );
}

let sharedWorker = null;
let nextId = 1;
const waiting = new Map();
const CALL_TIMEOUT_MS = 60000;

// What went wrong with the device's storage, told apart from the connection.
export function storageError(text) {
  const detail = String(text || "worker error");
  const full = /quota|short write|no space/i.test(detail);
  const error = new Error(full ? "Sem espaço no aparelho" : detail);
  error.code = full ? "no_space" : "storage";
  error.detail = detail;
  return error;
}

// A worker that died or hangs is dropped, which also frees its open files.
function dropWorker(reason) {
  const dead = sharedWorker;
  sharedWorker = null;
  try {
    dead?.terminate();
  } catch (_) {}
  const pending = [...waiting.values()];
  waiting.clear();
  for (const call of pending) call.reject(storageError(reason));
}

function worker() {
  if (sharedWorker) return sharedWorker;
  const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
  sharedWorker = new Worker(url);
  sharedWorker.onmessage = (event) => {
    const { id, ok, result, error } = event.data || {};
    const pending = waiting.get(id);
    if (!pending) return;
    waiting.delete(id);
    if (ok) pending.resolve(result);
    else pending.reject(storageError(error));
  };
  sharedWorker.onerror = (event) => dropWorker(event.message);
  return sharedWorker;
}

function call(op, args, transfer = []) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => dropWorker(`${op}: no answer`), CALL_TIMEOUT_MS);
    const settle = (done) => (value) => {
      clearTimeout(timer);
      done(value);
    };
    waiting.set(id, { resolve: settle(resolve), reject: settle(reject) });
    try {
      worker().postMessage({ id, op, args }, transfer);
    } catch (error) {
      waiting.delete(id);
      settle(reject)(storageError(error?.message || error));
    }
  });
}

// A file the download writes into. `truncateTo` cuts it back to the part that
// is known to be complete (used when a download continues).
export async function openOpfsSink(name, { truncateTo = 0 } = {}) {
  const size = await call("open", { name, truncateTo });
  return {
    name,
    size,
    write: (offset, bytes) => call("write", { name, offset, buffer: bytes.buffer }, [bytes.buffer]),
    flush: () => call("flush", { name }),
    close: () => call("close", { name })
  };
}

export const removeOpfsFile = (name) => call("remove", { name });

export async function readOpfsFile(name) {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle(DIR, { create: true });
  const handle = await dir.getFileHandle(name);
  return handle.getFile();
}

export async function listOpfsFiles() {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle(DIR, { create: true });
  const names = [];
  for await (const [name] of dir.entries()) names.push(name);
  return names;
}

export async function storageRoom() {
  try {
    const { quota = 0, usage = 0 } = (await navigator.storage.estimate()) || {};
    return quota > 0 ? Math.max(0, quota - usage) : null;
  } catch (_) {
    return null;
  }
}

export async function requestStoragePersistence() {
  try {
    return Boolean(await navigator.storage?.persist?.());
  } catch (_) {
    return false;
  }
}
