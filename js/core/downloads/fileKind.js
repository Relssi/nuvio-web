// What kind of video a finished download really is, read from its first bytes,
// so the saved file gets the right ending (.mp4, .mkv...). A wrong one, like
// ".bin", is something the phone cannot open (B327).
const KINDS = {
  mp4: "video/mp4",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  webm: "video/webm",
  avi: "video/x-msvideo",
  ts: "video/mp2t"
};

const text = (bytes, from, to) => String.fromCharCode(...bytes.slice(from, to));

export function sniffContainer(bytes) {
  if (!bytes || bytes.length < 12) return null;
  // Matroska / WebM: EBML header.
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    const head = text(bytes, 0, Math.min(bytes.length, 64));
    return head.includes("webm") ? "webm" : "mkv";
  }
  if (text(bytes, 4, 8) === "ftyp") {
    const brand = text(bytes, 8, 12);
    return brand === "qt  " ? "mov" : "mp4";
  }
  if (text(bytes, 0, 4) === "RIFF" && text(bytes, 8, 12) === "AVI ") return "avi";
  if (bytes[0] === 0x47 && bytes.length > 188 && bytes[188] === 0x47) return "ts";
  return null;
}

export const mimeFor = (ext) => KINDS[ext] || "application/octet-stream";

const KNOWN_ENDING = /\.(mp4|m4v|mkv|mov|webm|avi|ts|bin|m3u8|part)$/i;

// "Filme.2024.1080p.H264" + "mp4" -> "Filme.2024.1080p.H264.mp4";
// "Filme.mkv" + "mp4" -> "Filme.mp4".
export function nameWithExtension(name, ext) {
  const base = String(name || "download").replace(KNOWN_ENDING, "") || "download";
  return `${base}.${ext || "mp4"}`;
}
