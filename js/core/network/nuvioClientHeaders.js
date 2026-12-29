/* global __NUVIO_APP_VERSION__ */
import { getBrowserProxyPath, isElfHostedUrl } from "./browserProxy.js";

// Smart TV fetch cannot set User-Agent (browser forbidden header), so addon and
// plugin requests carry the same identity in a custom header instead.
export const NUVIO_USER_AGENT = `Nuvio/${
  typeof __NUVIO_APP_VERSION__ !== "undefined" ? __NUVIO_APP_VERSION__ : "0.0.0"
}`;

// A custom header triggers a CORS preflight. Remember origins that reject it so
// later requests skip the header instead of failing again.
const nuvioHeaderUnsupportedOrigins = new Set();

function originOf(url) {
  try {
    return new URL(String(url || "")).origin;
  } catch (_) {
    return "";
  }
}

export function shouldSendNuvioUserAgentHeader(url) {
  const origin = originOf(url);
  // ElfHosted accepts simple cross-origin requests but excludes X-User-Agent
  // from Access-Control-Allow-Headers. Ordinary playback keeps the device's IP.
  // On the website the browser has its own User-Agent. The extra header made
  // FrostStream refuse the request, and the proxy it then went to is blocked (B397).
  return (
    Boolean(origin) &&
    !getBrowserProxyPath() &&
    !isElfHostedUrl(url) &&
    !nuvioHeaderUnsupportedOrigins.has(origin)
  );
}

export function markNuvioUserAgentHeaderUnsupported(url) {
  const origin = originOf(url);
  if (origin) nuvioHeaderUnsupportedOrigins.add(origin);
}

export function withNuvioUserAgentHeader(headers = {}) {
  return { ...headers, "X-User-Agent": NUVIO_USER_AGENT };
}

export async function withNuvioUserAgentFallback(url, headers, request) {
  const baseHeaders = headers || {};
  if (!shouldSendNuvioUserAgentHeader(url)) return request(baseHeaders);
  try {
    return await request(withNuvioUserAgentHeader(baseHeaders));
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    markNuvioUserAgentHeaderUnsupported(url);
    return request(baseHeaders);
  }
}
