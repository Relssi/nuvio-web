import { fetchViaBrowserProxy, isElfHostedUrl } from "../network/browserProxy.js";

export function serverMediaEnabled() {
  return globalThis.__NUVIO_SERVER_MEDIA__ === true;
}

// The main video keeps the device-bound link. A separate lookup from Render
// requests a link bound to the server for the *same file* when needed.
export async function serverSourceUrl(url, stream = {}, context = {}, signal) {
  stream ||= {};
  const raw = stream.raw || {};
  const meta = stream.torboxStreamMeta || raw.torboxStreamMeta;
  if (/\.m3u8(?:[?#]|$)/i.test(url) && meta?.torrentId != null && meta?.fileId != null) {
    const { DirectDebridResolver } = await import("../debrid/directDebridResolver.js");
    const original = await DirectDebridResolver.torboxFileLink(meta);
    if (original) return original;
  }
  const addon = stream.addonBaseUrl || raw.addonBaseUrl || stream.streamOrigin?.addonBaseUrl;
  if (!isElfHostedUrl(url) && !isElfHostedUrl(addon)) return url;
  if (!addon || !context.videoId || !context.itemType)
    throw new Error("Fonte vinculada ao IP: não foi possível obter o áudio no servidor");
  const { streamRepository } = await import("../../data/repository/streamRepository.js");
  const lookup = streamRepository.buildStreamUrl(addon, context.itemType, context.videoId);
  const response = await fetchViaBrowserProxy(lookup, { signal });
  if (!response.ok) throw new Error("A consulta da fonte no Render falhou");
  const data = await response.json();
  const match = matchingServerSource(stream, Array.isArray(data.streams) ? data.streams : []);
  if (!match) throw new Error("O mesmo arquivo não foi identificado na consulta do servidor");
  return match;
}

export function matchingServerSource(stream, options) {
  const raw = stream.raw || {};
  const identity = mediaProbeIdentity(stream);
  const matches = options.filter((option) => option.url);
  if (identity.hash && identity.file) {
    const exact = matches.find((option) => {
      const other = mediaProbeIdentity(option);
      return (
        identity.hash.toLowerCase() === other.hash.toLowerCase() && identity.file === other.file
      );
    });
    if (exact) return exact.url;
  }
  const filename = stream.behaviorHints?.filename || raw.behaviorHints?.filename || stream.filename;
  const urls = [
    ...new Set(
      matches
        .filter((option) => {
          const other = mediaProbeIdentity(option);
          if (
            identity.hash &&
            other.hash &&
            identity.hash.toLowerCase() !== other.hash.toLowerCase()
          )
            return false;
          if (
            identity.file.startsWith("index:") &&
            other.file.startsWith("index:") &&
            identity.file !== other.file
          )
            return false;
          const expectedSize = stream.behaviorHints?.videoSize ?? raw.behaviorHints?.videoSize;
          const actualSize = option.behaviorHints?.videoSize;
          if (expectedSize && actualSize && Number(expectedSize) !== Number(actualSize))
            return false;
          return filename && filename === (option.behaviorHints?.filename || option.filename);
        })
        .map((option) => option.url)
    )
  ];
  return urls.length === 1 ? urls[0] : "";
}

export function mediaProbeIdentity(stream = {}, context = {}) {
  stream ||= {};
  const raw = stream.raw || {};
  const resolve = stream.clientResolve || raw.clientResolve || {};
  const hash = stream.infoHash || raw.infoHash || resolve.infoHash || "";
  const fileIndex = stream.fileIdx ?? raw.fileIdx ?? resolve.fileIdx;
  const episode =
    context.season != null && context.episode != null ? `${context.season}:${context.episode}` : "";
  const filename = stream.behaviorHints?.filename || raw.behaviorHints?.filename || stream.filename;
  const file =
    fileIndex != null
      ? `index:${fileIndex}`
      : filename
        ? [filename, context.videoId || episode].filter(Boolean).join("|")
        : "";
  return { hash, file };
}

export async function prepareServerMedia(
  url,
  { mode = "audio", filename = "", headers = {}, identity = {}, audioIndex, signal } = {}
) {
  if (!serverMediaEnabled()) return null;
  const source = new URL(String(url), globalThis.location?.href);
  if (!["https:", "http:"].includes(source.protocol)) return null;
  if (source.origin === globalThis.location?.origin) return null;
  const response = await fetch("/__nuvio_media/start", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: source.href, mode, filename, headers, identity, audioIndex }),
    signal
  });
  if (!response.ok) throw new Error("Servidor de conversão de áudio indisponível");
  const data = await response.json();
  if (mode === "probe") return data;
  if (!data?.url?.startsWith("/t/")) throw new Error("O servidor não retornou o vídeo convertido");
  return { ...data, url: new URL(data.url, globalThis.location.href).href };
}
