// "Mandar pro Drive": TorBox uploads the chosen file straight to the person's
// Google Drive. Nothing passes through this device, so it can be closed.
import { DebridApi } from "../../data/remote/api/debridApi.js";
import { hashInLink, locateOnTorbox, torboxApiKey } from "../debrid/directDebridResolver.js";
import { logProblem } from "../diagnostics/problemLog.js";

const KEY = "vipDriveSends";
const MAX_SENDS = 20;
const POLL_MS = 5000;
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const RUNNING = ["pending", "preparing", "uploading"];

export const isSending = (send) => RUNNING.includes(send?.status);

// Only a file TorBox can have. A link of another service cannot be sent.
export function canSendToDrive(source = {}) {
  const raw = source?.raw || {};
  if (source?.infoHash || raw.infoHash || source?.clientResolve || raw.clientResolve) return true;
  if (source?.torboxStreamMeta || raw.torboxStreamMeta) return true;
  if (source && hashInLink(source)) return true;
  return /torbox|\[?\bTB[+⚡]?\]?(?=\s|$)/i.test(`${source?.name || ""} ${source?.title || ""}`);
}

export const MESSAGES = {
  connect: "Conecte o seu Google Drive",
  no_torrent: "Esta fonte não está no TorBox. Escolha outra.",
  not_cached: "O TorBox ainda não tem este arquivo pronto. Escolha outra fonte.",
  google: "O Google não respondeu. Tente de novo.",
  error: "O TorBox não aceitou o envio. Tente de novo."
};

const failure = (code) => Object.assign(new Error(MESSAGES[code] || MESSAGES.error), { code });

export function createDriveSender({
  api = DebridApi,
  apiKey = torboxApiKey,
  locate = locateOnTorbox,
  fetchImpl = (...args) => fetch(...args),
  storage = globalThis.localStorage,
  now = () => Date.now(),
  later = (fn) => setTimeout(fn, POLL_MS),
  onProblem = (detail) => logProblem("Envio ao Drive falhou", detail)
} = {}) {
  let sends = [];
  let timer = null;
  let state = null;
  const starting = new Set();
  const listeners = new Set();
  try {
    const saved = JSON.parse(storage?.getItem(KEY) || "[]");
    if (Array.isArray(saved)) sends = saved.filter((send) => now() - send.at < KEEP_MS);
  } catch (_) {}

  const changed = () => {
    try {
      storage?.setItem(KEY, JSON.stringify(sends));
    } catch (_) {}
    for (const listener of listeners) listener();
  };

  async function poll() {
    timer = null;
    const key = apiKey();
    if (!key) return;
    for (const send of sends.filter(isSending)) {
      const answer = await api.torboxGetJob(key, send.jobId);
      const job = answer?.data?.data;
      if (answer?.ok && job?.status) {
        send.misses = 0;
        send.status = String(job.status).toLowerCase();
        send.progress = Math.max(0, Math.min(1, Number(job.progress) || 0));
        if (send.status === "completed") send.url = String(job.download_url || "");
        if (send.status === "failed") {
          send.detail = String(job.detail || "").slice(0, 160);
          onProblem(`${send.title} · ${send.detail}`);
        }
      } else if (answer?.status === 404 || (answer?.ok && !job)) {
        // TorBox erases a failed job after an hour.
        send.misses = (send.misses || 0) + 1;
        if (send.misses >= 3) Object.assign(send, { status: "unknown" });
      }
    }
    changed();
    watch();
  }

  function watch() {
    if (!timer && sends.some(isSending)) timer = later(() => void poll());
  }

  return {
    list: () => sends,
    find: (key) => sends.find((send) => send.key === key) || null,
    isStarting: (key) => starting.has(key),
    subscribe(listener) {
      listeners.add(listener);
      watch();
      return () => listeners.delete(listener);
    },
    // { enabled, connected }: the button only exists when the site is set up.
    async status() {
      if (!apiKey()) return { enabled: false, connected: false };
      if (state) return state;
      try {
        const response = await fetchImpl("/api/drive/status", { credentials: "same-origin" });
        const data = response.ok ? await response.json() : null;
        if (data) state = { enabled: data.enabled === true, connected: data.connected === true };
      } catch (_) {}
      return state || { enabled: false, connected: false };
    },
    async send({ key, source, context = {}, title = "", detail = "" }) {
      const busy = sends.find((send) => send.key === key && isSending(send));
      if (busy) return busy;
      if (starting.has(key)) return null;
      starting.add(key);
      try {
        const response = await fetchImpl("/api/drive/token", {
          method: "POST",
          credentials: "same-origin"
        }).catch(() => null);
        if (response?.status === 401) {
          if (state) state.connected = false;
          throw failure("connect");
        }
        const token = response?.ok ? (await response.json()).token : "";
        if (!token) throw failure("google");
        const found = await locate(source, context);
        if (found?.torrentId == null || found?.fileId == null)
          throw failure(MESSAGES[found?.status] ? found.status : "error");
        const answer = await api.torboxSendToDrive(apiKey(), { ...found, googleToken: token });
        const jobId = answer?.data?.data?.job_id;
        if (!answer?.ok || answer.data?.success === false || jobId == null) {
          onProblem(`${title} · ${answer?.status || 0} ${answer?.data?.error || ""}`);
          throw failure("error");
        }
        const send = { key, jobId, title, info: detail, status: "pending", progress: 0, at: now() };
        sends = [send, ...sends.filter((entry) => entry.key !== key)].slice(0, MAX_SENDS);
        return send;
      } finally {
        starting.delete(key);
        changed();
        watch();
      }
    },
    // Off this list only: the file in the Drive and the upload are not touched.
    forget(jobId) {
      sends = sends.filter((send) => String(send.jobId) !== String(jobId));
      changed();
    }
  };
}

export function describeSend(send) {
  switch (send.status) {
    case "pending":
    case "preparing":
      return "Na fila do TorBox. Pode fechar o app.";
    case "uploading":
      return `Enviando pro Drive · ${Math.floor(send.progress * 100)}%. Pode fechar o app.`;
    case "completed":
      return "No seu Google Drive ✓ Abra pelo VLC.";
    case "failed":
      return `Não foi pro Drive${send.detail ? `: ${send.detail}` : ""}`;
    default:
      return "O TorBox não informa mais este envio. Confira no seu Drive.";
  }
}

let sender = null;
export function getDriveSender() {
  sender ||= createDriveSender();
  return sender;
}
