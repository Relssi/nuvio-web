// "Mandar pro Drive": connects a browser to its owner's Google Drive. TorBox
// uploads the film by itself, but asks for a Google token on every upload.
//
// Off until GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set (docs/GOOGLE-DRIVE.md).
// Nothing is stored on the server: the permanent key goes back to the browser,
// encrypted, in a cookie that scripts cannot read. So each device has its own
// Drive, and a friend can never send a film to someone else's.
// The permission asked (drive.file) only reaches files made by this app.
import crypto from "node:crypto";

const COOKIE = "vip_drive";
const STATE_COOKIE = "vip_drive_state";
const COOKIE_PATH = "/api/drive";
const YEAR = 365 * 24 * 60 * 60;
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

function config() {
  const id = String(process.env.GOOGLE_CLIENT_ID || "").trim();
  const secret = String(process.env.GOOGLE_CLIENT_SECRET || "").trim();
  return id && secret ? { id, secret } : null;
}

const keyOf = (secret) => crypto.createHash("sha256").update(`vip-drive:${secret}`).digest();

export function seal(text, secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", keyOf(secret), iv);
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function unseal(value, secret) {
  try {
    const data = Buffer.from(String(value || ""), "base64url");
    if (data.length < 29) return "";
    const decipher = crypto.createDecipheriv("aes-256-gcm", keyOf(secret), data.subarray(0, 12), {
      authTagLength: 16
    });
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
  } catch (_) {
    return "";
  }
}

function readCookie(request, name) {
  for (const part of String(request.headers.cookie || "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return "";
}

const firstOf = (value) =>
  String(value || "")
    .split(",")[0]
    .trim();

function siteOrigin(request) {
  const secure = firstOf(request.headers["x-forwarded-proto"]) === "https";
  return `${secure || request.socket?.encrypted ? "https" : "http"}://${request.headers.host}`;
}

function cookie(request, name, value, maxAge) {
  const secure = siteOrigin(request).startsWith("https:") ? "; Secure" : "";
  return `${name}=${value}; Path=${COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function json(response, status, body, cookies = []) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...(cookies.length ? { "Set-Cookie": cookies } : {})
  });
  response.end(JSON.stringify(body));
}

function page(response, status, title, text, cookies = []) {
  response.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Set-Cookie": cookies
  });
  response.end(`<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:16px;padding:24px;box-sizing:border-box;background:#000;color:#fff;font:16px system-ui;text-align:center}h1{font-size:22px;margin:0}p{margin:0;color:#bbb;max-width:34ch}a{justify-self:center;padding:14px 24px;border-radius:12px;background:#fff;color:#000;font-weight:600;text-decoration:none}</style>
<h1>${title}</h1><p>${text}</p><a href="/">Voltar ao Vip's Club</a></html>`);
}

async function google(url, fields) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
    signal: AbortSignal.timeout(15000)
  });
  return { ok: response.ok, data: await response.json().catch(() => ({})) };
}

// Runs after handleAuth, so only people with the site password get here.
export async function handleDriveRequest(request, response, requestUrl) {
  const { pathname, searchParams } = requestUrl;
  if (!pathname.startsWith(`${COOKIE_PATH}/`)) return false;
  const settings = config();
  const action = `${request.method} ${pathname.slice(COOKIE_PATH.length + 1)}`;
  const saved = settings ? unseal(readCookie(request, COOKIE), settings.secret) : "";
  if (action === "GET status") {
    json(response, 200, { enabled: Boolean(settings), connected: Boolean(saved) });
    return true;
  }
  if (!settings) {
    json(response, 404, { error: "disabled" });
    return true;
  }
  const redirectUri = `${siteOrigin(request)}${COOKIE_PATH}/callback`;
  const forget = cookie(request, COOKIE, "", 0);
  // Another site must not be able to use this connection.
  if (request.method === "POST" && request.headers.origin !== siteOrigin(request)) {
    json(response, 403, { error: "origin" });
    return true;
  }
  try {
    if (action === "GET connect") {
      const state = crypto.randomBytes(24).toString("base64url");
      const query = new URLSearchParams({
        client_id: settings.id,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: SCOPE,
        access_type: "offline",
        prompt: "consent",
        state
      });
      response.writeHead(302, {
        Location: `${AUTH_URL}?${query}`,
        "Cache-Control": "no-store",
        "Set-Cookie": cookie(request, STATE_COOKIE, state, 600)
      });
      response.end();
    } else if (action === "GET callback") {
      const done = cookie(request, STATE_COOKIE, "", 0);
      const state = readCookie(request, STATE_COOKIE);
      const code = searchParams.get("code");
      if (!state || state !== searchParams.get("state") || !code) {
        page(
          response,
          400,
          "Não conectou",
          "A autorização foi cancelada ou demorou demais. Volte ao app e tente de novo.",
          [done]
        );
        return true;
      }
      const { ok, data } = await google(TOKEN_URL, {
        client_id: settings.id,
        client_secret: settings.secret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code
      });
      if (!ok || !data.refresh_token) {
        console.warn(`[drive] login recusado: ${String(data.error || "sem chave").slice(0, 80)}`);
        page(response, 502, "Não conectou", "O Google recusou a conexão. Tente de novo.", [done]);
      } else if (
        !String(data.scope || "")
          .split(" ")
          .includes(SCOPE)
      ) {
        page(
          response,
          400,
          "Faltou a permissão",
          "Tente de novo e marque a caixinha que deixa o app guardar arquivos no Drive.",
          [done]
        );
      } else {
        const value = seal(data.refresh_token, settings.secret);
        page(
          response,
          200,
          "Google Drive conectado",
          "Agora é só tocar em Mandar pro Drive na fonte que você escolher.",
          [done, cookie(request, COOKIE, value, YEAR)]
        );
      }
    } else if (action === "POST token") {
      if (!saved) {
        json(response, 401, { error: "connect" });
        return true;
      }
      const { ok, data } = await google(TOKEN_URL, {
        client_id: settings.id,
        client_secret: settings.secret,
        grant_type: "refresh_token",
        refresh_token: saved
      });
      if (ok && data.access_token) {
        // Renewed on each use, so it does not run out for who uses it.
        json(response, 200, { token: data.access_token }, [
          cookie(request, COOKIE, readCookie(request, COOKIE), YEAR)
        ]);
      } else if (data.error === "invalid_grant")
        json(response, 401, { error: "connect" }, [forget]);
      else {
        console.warn(
          `[drive] chave recusada: ${String(data.error || "sem resposta").slice(0, 80)}`
        );
        json(response, 502, { error: "google" });
      }
    } else json(response, 404, { error: "not_found" });
  } catch (error) {
    console.warn("[drive]", error?.name || "erro");
    json(response, 502, { error: "google" });
  }
  return true;
}
