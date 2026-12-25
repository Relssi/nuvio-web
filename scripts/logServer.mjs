// Receives the diagnostic reports of every device (B338) and keeps them in a
// private Supabase Storage bucket, which survives Render restarts (its disk does
// not). Reading them needs the site password: handleAuth runs before this.
import { isAuthEnabled } from "./serveAuth.mjs";
import { cleanDetail } from "../js/core/diagnostics/problemLog.js";

const BUCKET = "diagnostico";
const MAX_BYTES = 600 * 1024;
const KEEP_DAYS = 30;
const PER_MINUTE = 40;
const memory = new Map();
const hits = new Map();
let pruned = 0;

const clean = (value) =>
  String(value || "")
    .replace(/[^a-z0-9-]/gi, "")
    .slice(0, 40);

function supabase() {
  const url = String(process.env.NUVIO_SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  return url && key ? { url, key } : null;
}

async function storage(path, { method = "GET", body, headers = {} } = {}) {
  const config = supabase();
  return fetch(`${config.url}/storage/v1/${path}`, {
    method,
    headers: { apikey: config.key, Authorization: `Bearer ${config.key}`, ...headers },
    body,
    signal: AbortSignal.timeout(15000)
  });
}

const json = { "Content-Type": "application/json" };

async function put(name, text) {
  const options = { method: "POST", body: text, headers: { ...json, "x-upsert": "true" } };
  let response = await storage(`object/${BUCKET}/${name}`, options);
  if (!response.ok) {
    await storage("bucket", {
      method: "POST",
      headers: json,
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false })
    });
    response = await storage(`object/${BUCKET}/${name}`, options);
  }
  if (!response.ok) throw new Error(`storage ${response.status}`);
}

async function list(prefix) {
  const response = await storage(`object/list/${BUCKET}`, {
    method: "POST",
    headers: json,
    body: JSON.stringify({ prefix, limit: 500, sortBy: { column: "name", order: "desc" } })
  });
  return response.ok ? response.json() : [];
}

async function prune() {
  if (Date.now() - pruned < 12 * 60 * 60 * 1000) return;
  pruned = Date.now();
  const limit = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
  for (const day of await list("")) {
    if (!/^\d{4}-\d\d-\d\d$/.test(day.name) || day.name >= limit) continue;
    const files = (await list(day.name)).map((file) => `${day.name}/${file.name}`);
    if (files.length)
      await storage(`object/${BUCKET}`, {
        method: "DELETE",
        headers: json,
        body: JSON.stringify({ prefixes: files })
      });
  }
}

function tooMany(request) {
  const ip = String(request.headers["x-forwarded-for"] || request.socket?.remoteAddress || "")
    .split(",")[0]
    .trim();
  const minute = Math.floor(Date.now() / 60000);
  const seen = hits.get(ip);
  if (!seen || seen.minute !== minute) hits.set(ip, { minute, count: 1 });
  else seen.count += 1;
  return hits.get(ip).count > PER_MINUTE;
}

function reply(response, status, body, type = "application/json; charset=utf-8") {
  response.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  response.end(typeof body === "string" ? body : JSON.stringify(body));
}

async function readBody(request) {
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > MAX_BYTES) throw new Error("grande demais");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

// The file name says enough to pick a report without opening it.
export function reportName(report, now = new Date()) {
  const reason = clean(report.reason) || "sessao";
  // A crash keeps its own file, so the later reports of that visit never erase it.
  const suffix = reason === "queda" ? "-queda" : "";
  return `${now.toISOString().slice(0, 10)}/${clean(report.device) || "sem"}-${clean(report.session) || "sem"}${suffix}.json`;
}

// The server's own log goes to the same place (B339): what it prints, requests
// that failed, restarts and what made it die. The platform's build output and a
// kill for lack of memory cannot be seen from inside; the latter shows as a
// restart with no "desligando" before it.
const boot = Date.now();
const own = {
  device: "servidor",
  session: boot.toString(36),
  startedAt: boot,
  ua: "Servidor do site",
  errors: 0,
  trail: []
};
const samples = [];
let dirty = false;

export function noteServer(kind, detail) {
  own.trail.push({ t: Date.now(), k: kind, d: cleanDetail(detail) });
  if (own.trail.length > 300) own.trail.shift();
  if (kind !== "log") own.errors += kind === "info" ? 0 : 1;
  dirty = true;
}

export function serverReport() {
  return { ...own, reason: "servidor", sentAt: Date.now(), samples };
}

export async function flushServerLog() {
  if (!dirty) return;
  dirty = false;
  samples.push({
    t: Date.now(),
    memoryMB: Math.round(process.memoryUsage().rss / 1048576),
    upSeconds: Math.round(process.uptime())
  });
  if (samples.length > 60) samples.shift();
  const name = reportName(serverReport(), new Date(boot));
  const text = JSON.stringify(serverReport());
  memory.set(name, text);
  if (supabase()) await put(name, text).catch(() => (dirty = true));
}

export function installServerLog(server) {
  for (const level of ["log", "warn", "error"]) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      original(...args);
      const line = args.map((a) => a?.stack || String(a)).join(" ");
      // The lines this file prints itself would keep it uploading forever.
      if (!line.startsWith("[log]")) noteServer(level === "log" ? "info" : level, line);
    };
  }
  server.on("request", (request, response) => {
    const started = Date.now();
    response.on("finish", () => {
      const path = String(request.url || "").split("?")[0];
      if (response.statusCode >= 500)
        noteServer("http", `${response.statusCode} ${request.method} ${path}`);
      else if (Date.now() - started > 15000 && !path.startsWith("/api/cast/events"))
        noteServer("lento", `${Date.now() - started} ms ${request.method} ${path}`);
    });
  });
  const die = (error) => {
    process.stderr.write(`${error?.stack || error}\n`);
    noteServer("caiu", error?.stack || error);
    const exit = () => process.exit(1);
    setTimeout(exit, 4000);
    void flushServerLog().finally(exit);
  };
  process.on("uncaughtException", die);
  process.on("unhandledRejection", die);
  noteServer("info", "servidor ligado");
  void flushServerLog();
  setInterval(() => void flushServerLog(), 60000).unref();
}

export async function handleLogRequest(request, response, requestUrl) {
  const { pathname } = requestUrl;
  if (pathname !== "/api/log" && pathname !== "/logs" && !pathname.startsWith("/api/log/"))
    return false;
  try {
    if (pathname === "/api/log" && request.method === "POST") {
      if (tooMany(request)) return (reply(response, 429, { ok: false }), true);
      const report = await readBody(request);
      const name = reportName(report);
      const text = JSON.stringify(report);
      memory.set(name, text);
      if (memory.size > 100) memory.delete(memory.keys().next().value);
      console.log(`[log] ${name} ${clean(report.reason)} erros=${Number(report.errors) || 0}`);
      if (supabase()) {
        await put(name, text);
        void prune().catch(() => {});
      }
      reply(response, 200, { ok: true });
      return true;
    }
    // Without a site password anyone could read them.
    if (!isAuthEnabled() && process.env.NUVIO_LOGS_OPEN !== "1")
      return (reply(response, 403, { ok: false, error: "Defina NUVIO_PASSWORD." }), true);
    if (pathname === "/logs") {
      reply(response, 200, PAGE, "text/html; charset=utf-8");
      return true;
    }
    if (pathname === "/api/log/list") {
      const names = new Set(memory.keys());
      if (supabase()) {
        for (const day of (await list("")).slice(0, 7))
          for (const file of await list(day.name)) names.add(`${day.name}/${file.name}`);
      }
      reply(response, 200, {
        ok: true,
        saved: Boolean(supabase()),
        names: [...names].sort().reverse()
      });
      return true;
    }
    if (pathname === "/api/log/item") {
      const name = String(requestUrl.searchParams.get("name") || "");
      if (!/^\d{4}-\d\d-\d\d\/[a-z0-9-]+\.json$/i.test(name))
        return (reply(response, 400, { ok: false }), true);
      let text = memory.get(name);
      if (!text && supabase()) {
        const found = await storage(`object/${BUCKET}/${name}`);
        if (found.ok) text = await found.text();
      }
      reply(response, text ? 200 : 404, text || { ok: false });
      return true;
    }
    reply(response, 404, { ok: false });
  } catch (error) {
    console.warn("[log]", error?.message || error);
    reply(response, 500, { ok: false });
  }
  return true;
}

const PAGE = `<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Registros</title>
<style>body{background:#000;color:#ddd;font:14px system-ui;margin:16px}button{display:block;width:100%;text-align:left;background:#111;color:#ddd;border:1px solid #333;border-radius:8px;padding:10px;margin:4px 0}pre{white-space:pre-wrap;word-break:break-word;background:#0a0a0a;padding:12px;border-radius:8px}</style>
<h1>Registros dos aparelhos</h1><div id="list">Carregando…</div><pre id="out" hidden></pre>
<script>
const list = document.getElementById("list"), out = document.getElementById("out");
const hour = (t) => new Date(t).toLocaleTimeString("pt-BR");
async function open(name) {
  const r = await (await fetch("/api/log/item?name=" + encodeURIComponent(name))).json();
  const lines = ["Motivo: " + r.reason + " · erros: " + r.errors, r.ua, r.screen + " · RAM " + r.ramGB + " GB · modo leve: " + r.lite, "", "== O que aconteceu =="];
  for (const e of r.trail || []) lines.push(hour(e.t) + "  " + e.k + "  " + e.d);
  lines.push("", "== Memória e vídeo ==");
  for (const s of r.samples || []) lines.push(hour(s.t) + "  " + JSON.stringify(s));
  out.textContent = lines.join("\\n"); out.hidden = false; out.scrollIntoView();
}
fetch("/api/log/list").then((r) => r.json()).then((data) => {
  list.textContent = data.saved === false ? "Aviso: sem banco configurado, os registros somem quando o servidor reinicia." : "";
  for (const name of data.names || []) {
    const b = document.createElement("button"); b.textContent = name; b.onclick = () => open(name); list.appendChild(b);
  }
  if (!(data.names || []).length) list.append(" Nenhum registro ainda.");
});
</script></html>`;
