import crypto from "node:crypto";

const PORTUGUESE = /^(?:pt(?:[-_]br|[-_]pt)?|por(?:[-_]br|[-_]pt)?|pob)$/i;
const BRAZILIAN = /^(?:pt[-_]br|por[-_]br|pob)$/i;
const UNKNOWN = /^(?:|und|unknown|mul|zxx)$/i;

export function parseAudioProbe(data = {}) {
  const streams = Array.isArray(data.streams) ? data.streams : [];
  const tracks = streams
    .filter((stream) => stream.codec_type === "audio")
    .map((stream, audioIndex) => {
      const language = String(stream.tags?.language || "")
        .trim()
        .toLowerCase();
      const title = String(stream.tags?.title || "");
      const portuguese = PORTUGUESE.test(language);
      const conflict =
        portuguese &&
        /\b(?:english|ingl[eê]s|spanish|espa[nñ]ol|japanese|fran[cç][eê]s)\b/i.test(title);
      return {
        index: Number(stream.index),
        audioIndex,
        codec: String(stream.codec_name || "unknown"),
        profile: String(stream.profile || ""),
        channels: Number(stream.channels || 0),
        startTime:
          stream.start_time == null || !Number.isFinite(Number(stream.start_time))
            ? null
            : Number(stream.start_time),
        language: language || null,
        title,
        default: Boolean(stream.disposition?.default),
        commentary: Boolean(stream.disposition?.comment) || /commentary|coment[aá]rio/i.test(title),
        portuguese,
        brazilian: BRAZILIAN.test(language),
        untagged: UNKNOWN.test(language),
        conflict
      };
    });
  const candidates = tracks.filter(
    (track) => track.portuguese && !track.conflict && !track.commentary
  );
  const selected =
    candidates.find((track) => track.brazilian) ||
    candidates.find((track) => !/[-_]pt$/i.test(track.language)) ||
    candidates[0] ||
    tracks.find((track) => track.default && !track.commentary) ||
    tracks.find((track) => !track.commentary) ||
    tracks[0] ||
    null;
  const status = candidates.some((track) => track.brazilian)
    ? "tagged_brazilian"
    : candidates.length
      ? "tagged_portuguese"
      : tracks.some((track) => track.untagged || track.conflict) || !tracks.length
        ? "unverified"
        : "no_portuguese_tag";
  const video = streams.find((stream) => stream.codec_type === "video");
  return {
    duration: Math.max(0, Number(data.format?.duration) || 0),
    video: video?.codec_name || "",
    videoStart:
      video?.start_time == null || !Number.isFinite(Number(video.start_time))
        ? null
        : Number(video.start_time),
    tracks,
    status,
    selected,
    audio: selected?.codec || "",
    languageVerified: false
  };
}

export function probeCacheKey(url, identity = {}, headers = {}) {
  const hash = String(identity.hash || "").toLowerCase();
  const file = identity.file == null ? "" : String(identity.file);
  if (/^(?:[a-f\d]{40}|[a-f\d]{64})$/.test(hash) && file && !/\.m3u8(?:[?#]|$)/i.test(url))
    return `${hash}:${file}`;
  return crypto
    .createHash("sha256")
    .update(JSON.stringify([url, headers]))
    .digest("hex");
}

export function createProbeCache({ maxEntries = 1000, ttl = 24 * 3600_000, now = Date.now } = {}) {
  const entries = new Map();
  return async (key, inspect) => {
    const found = entries.get(key);
    if (found && found.expires > now()) return { info: await found.promise, cached: true };
    const entry = { expires: now() + ttl, promise: Promise.resolve().then(inspect) };
    entries.delete(key);
    entries.set(key, entry);
    while (entries.size > maxEntries) entries.delete(entries.keys().next().value);
    try {
      const info = await entry.promise;
      if (info.status === "probe_failed") entry.expires = now() + 15_000;
      return { info, cached: false };
    } catch (error) {
      if (entries.get(key) === entry) entries.delete(key);
      throw error;
    }
  };
}

export function audioCodecArgs(track, streamSpecifier = "a") {
  // Copy AAC-LC stereo as-is; Dolby and all other audio codecs are normalized.
  if (track?.codec === "aac" && track.channels > 0 && track.channels <= 2 && track.profile === "LC")
    return [`-c:${streamSpecifier}`, "copy"];
  return [
    `-c:${streamSpecifier}`,
    "aac",
    `-profile:${streamSpecifier}`,
    "aac_low",
    `-ac:${streamSpecifier}`,
    "2",
    `-b:${streamSpecifier}`,
    "192k"
  ];
}
