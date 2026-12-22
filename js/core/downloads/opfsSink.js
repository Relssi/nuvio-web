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
    if (open.has(name)) { open.get(name).close(); open.delete(name); }
    const dir = await folder();
    const handle = await dir.getFileHandle(name, { create: true });
    const access = await handle.createSyncAccessHandle();
    if (typeof truncateTo === "number") access.truncate(truncateTo);
    open.set(name, access);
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
    if (access) { access.flush(); access.close(); open.delete(name); }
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
    else pending.reject(new Error(error));
  };
  sharedWorker.onerror = (event) => {
    for (const pending of waiting.values())
      pending.reject(new Error(event.message || "worker error"));
    waiting.clear();
    sharedWorker = null;
  };
  return sharedWorker;
}

function call(op, args, transfer = []) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    try {
      worker().postMessage({ id, op, args }, transfer);
    } catch (error) {
      waiting.delete(id);
      reject(error);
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
