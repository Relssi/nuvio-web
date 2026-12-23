import { mimeFor, nameWithExtension, sniffContainer } from "./fileKind.js";

const cleanPart = (value) =>
  Array.from(String(value || ""))
    .map((char) => (char.charCodeAt(0) < 32 ? " " : char))
    .join("")
    .replace(/\s*:\s*/g, " - ")
    .replace(/[\\/*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "")
    .slice(0, 120);

const pad = (value) => String(Number(value)).padStart(2, "0");

export function friendlyName(item = {}) {
  const media = item.media || {};
  const title = cleanPart(media.title || item.title);
  if (!title || title === "Download") return "";
  const where = item.context || {};
  const videoId = String(media.videoId || "").match(/:(\d+):(\d+)$/);
  const subtitle = String(item.subtitle || "").match(/(?:^|\s)T(\d+)\s*E(\d+)(?:\s*·\s*([^·]+))?/i);
  const season = where.season ?? videoId?.[1] ?? subtitle?.[1];
  const episode = where.episode ?? videoId?.[2] ?? subtitle?.[2];
  if (season != null && episode != null) {
    const code = `S${pad(season)}E${pad(episode)}`;
    const subtitleTitle =
      subtitle?.[3] && !/^(?:4k|\d{3,4}p|pt-br)$/i.test(subtitle[3].trim()) ? subtitle[3] : "";
    return [title, code, cleanPart(media.episodeTitle || subtitleTitle)]
      .filter(Boolean)
      .join(" - ");
  }
  const year = String(media.year || "").match(/\d{4}/)?.[0];
  return year ? `${title} (${year})` : title;
}

export function downloadFilename(item = {}, extension = null) {
  const sourceName = String(item.filename || "");
  const sourceExtension = /\.(mp4|m4v|mkv|mov|webm|avi|ts)$/i.exec(sourceName)?.[1]?.toLowerCase();
  return nameWithExtension(
    friendlyName(item) || cleanPart(sourceName) || cleanPart(item.title) || "Vídeo",
    extension || sourceExtension || "mp4"
  );
}

// Used both by the regular download panel and by the offline library.
export async function namedDownloadFile(file, item) {
  if (typeof Blob === "undefined" || !(file instanceof Blob) || typeof File === "undefined")
    return file;
  const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  const extension = sniffContainer(head);
  const filename = downloadFilename(item, extension);
  const type = extension ? mimeFor(extension) : file.type || mimeFor(filename.split(".").pop());
  return new File([file], filename, { type });
}

export function subtitleNameFor(videoName = "") {
  const base = String(videoName || "video").replace(/\.[a-z0-9]{2,4}$/i, "");
  return `${base}.pt-BR.srt`;
}

export function srtToVtt(text) {
  const body = String(text || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n");
  if (/^WEBVTT/.test(body)) return body;
  return `WEBVTT\n\n${body.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{1,3})/g, "$1.$2")}`;
}
