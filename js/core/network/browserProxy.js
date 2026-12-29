// Dev-only helper for running Nuvio in a desktop browser via `npm run serve`.
// The dev server sets globalThis.__NUVIO_WEB_PROXY__ (see scripts/serve.mjs);
// packaged TV builds never set it, so every helper here is a no-op on TV.

const PROXY_HEADERS_HEADER = "X-Nuvio-Proxy-Headers";
const FINAL_URL_HEADER = "X-Nuvio-Final-Url";
const corsBlockedOrigins = new Set();

export function getBrowserProxyPath() {
  const value = globalThis.__NUVIO_WEB_PROXY__;
  return typeof value === "string" && value ? value : "";
}

function currentOrigin() {
  try {
    return globalThis.location?.origin || "";
  } catch (_) {
    return "";
  }
}

function parseUrl(url) {
  try {
    return new URL(String(url || ""), globalThis.location?.href);
  } catch (_) {
    return null;
  }
}

// ElfHosted playback links belong to the connection that requested them. The
// ordinary video must use the device; server audio requests a separate link.
export function isElfHostedUrl(url) {
  const hostname = parseUrl(url)?.hostname.toLowerCase() || "";
  return hostname === "elfhosted.com" || hostname.endsWith(".elfhosted.com");
}

export function isBrowserProxyable(url) {
  if (!getBrowserProxyPath()) {
    return false;
  }
  const parsed = parseUrl(url);
  if (!parsed || (parsed.protocol !== "http:" && parsed.protocol !== "https:")) {
    return false;
  }
  return parsed.origin !== currentOrigin() && !isElfHostedUrl(url);
}

function headersToObject(headers) {
  if (!headers) {
    return {};
  }
  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    return Object.fromEntries(headers.entries());
  }
  if (Array.isArray(headers)) {
    return Object.fromEntries(headers);
  }
  return { ...headers };
}

function encodeHeaders(headers) {
  const json = JSON.stringify(headers || {});
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 8192) {
    binary += String.fromCharCode.apply(null, bytes.subarray(index, index + 8192));
  }
  return btoa(binary);
}

export function getProxiedResponseUrl(response, fallbackUrl = "") {
  return response?.headers?.get?.(FINAL_URL_HEADER) || fallbackUrl || response?.url || "";
}

// Sends the request through the dev server. Headers the browser would refuse
// to send itself (User-Agent, Referer, Cookie, ...) travel encoded in a single
// header and are applied server-side.
export function fetchViaBrowserProxy(url, init = {}) {
  const proxyPath = getBrowserProxyPath();
  const target = parseUrl(url);
  const proxyUrl = `${proxyPath}?url=${encodeURIComponent(target ? target.href : String(url))}`;
  const method = String(init.method || "GET").toUpperCase();
  return fetch(proxyUrl, {
    method,
    headers: { [PROXY_HEADERS_HEADER]: encodeHeaders(headersToObject(init.headers)) },
    body: method === "GET" || method === "HEAD" ? undefined : init.body,
    signal: init.signal,
    cache: "no-store",
    // The proxy is same-origin; its session cookie (password login) must be
    // sent. Upstream cookies never travel here: they go in the encoded header.
    credentials: "same-origin"
  });
}

// Tries the request directly first (most Stremio addons and APIs send CORS
// headers) and falls back to the dev proxy when the browser blocks it. Only an
// origin the proxy can actually reach goes straight to it afterwards: some
// addons block the server, and one failed request must not cut them off (B396).
export async function fetchWithBrowserCorsFallback(url, init = {}) {
  if (!isBrowserProxyable(url)) {
    return fetch(url, init);
  }
  const origin = parseUrl(url)?.origin || "";
  const aborted = (error) => error?.name === "AbortError" || init?.signal?.aborted;
  if (!corsBlockedOrigins.has(origin)) {
    try {
      return await fetch(url, init);
    } catch (error) {
      if (aborted(error)) {
        throw error;
      }
      console.info(`[Nuvio web] ${origin} blocked by CORS/network, using dev proxy`);
    }
    const proxied = await fetchViaBrowserProxy(url, init);
    if (proxied.ok) {
      corsBlockedOrigins.add(origin);
    }
    return proxied;
  }
  const proxied = await fetchViaBrowserProxy(url, init);
  const method = String(init.method || "GET").toUpperCase();
  if (proxied.ok || (method !== "GET" && method !== "HEAD")) {
    return proxied;
  }
  try {
    const direct = await fetch(url, init);
    corsBlockedOrigins.delete(origin);
    return direct;
  } catch (error) {
    if (aborted(error)) {
      throw error;
    }
    return proxied;
  }
}
