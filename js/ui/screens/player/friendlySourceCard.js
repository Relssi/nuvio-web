import { sourceAudioResult } from "./sourceAudioProbe.js";
import {
  facts,
  languageFor
} from "../../../core/debrid/debridStreamPresentationHelpers-02-has-token.js";
import {
  AUDIO_CHANNEL_LABELS,
  AUDIO_TAG_LABELS
} from "../../../core/debrid/debridStreamPresentationHelpers-01-resolution-labels.js";
import {
  dubRank,
  getStreamSizeBytes,
  streamResolutionScore
} from "../../../core/streams/streamOrdering.js";

const QUALITY = {
  2160: "4K Ultra HD",
  1440: "2K Quad HD",
  1080: "1080p Full HD",
  720: "720p HD",
  576: "576p",
  480: "480p SD"
};
const LANGUAGES = {
  PT_BR: "Português (Brasil)",
  PT: "Português",
  EN: "Inglês",
  JA: "Japonês",
  KO: "Coreano",
  ZH: "Chinês",
  ES: "Espanhol",
  LA: "Espanhol latino",
  FR: "Francês",
  DE: "Alemão",
  IT: "Italiano",
  HI: "Hindi",
  PL: "Polonês",
  CS: "Tcheco",
  HE: "Hebraico"
};
const ORIGINS = {
  BLURAY_REMUX: "Blu-ray sem compressão adicional",
  BLURAY: "Blu-ray",
  WEB_DL: "Web",
  WEBRIP: "Web",
  HDRIP: "HD digital",
  HD_RIP: "HD digital",
  DVDRIP: "DVD",
  HDTV: "TV HD",
  CAM: "Gravado no cinema",
  TS: "Gravado no cinema",
  TC: "Cópia de cinema",
  SCR: "Cópia de prévia"
};
const escape = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export function friendlySourceInfo(stream = {}, { showSize = true } = {}) {
  const metadata = facts(stream);
  const rank = dubRank(stream);
  const resolution = streamResolutionScore(stream);
  const raw = [
    ...new Set(
      [
        stream.label,
        stream.name,
        stream.description,
        stream.title,
        stream.behaviorHints?.filename
      ].filter(Boolean)
    )
  ].join("\n");
  const languages = new Set(
    [
      ...(Array.isArray(stream.languages) ? stream.languages : []).map(languageFor),
      ...metadata.languages
    ].filter(Boolean)
  );
  if (/\bjp\s*\/|\/\s*jp\b/i.test(raw)) languages.add("JA");
  if (rank <= 1 && !languages.has("PT") && !languages.has("PT_BR")) languages.add("PT");
  if (rank === 4) {
    languages.delete("PT_BR");
    languages.delete("PT");
  }
  if (languages.has("PT_BR")) languages.delete("PT");
  const probe = sourceAudioResult(stream);
  if (probe) {
    languages.clear();
    const aliases = {
      por: "PT",
      pt: "PT",
      pob: "PT_BR",
      "pt-br": "PT_BR",
      eng: "EN",
      en: "EN",
      spa: "ES",
      es: "ES",
      jpn: "JA",
      ja: "JA",
      fra: "FR",
      fre: "FR",
      deu: "DE",
      ger: "DE",
      ita: "IT"
    };
    for (const track of probe.tracks) {
      const code = aliases[String(track.language || "").toLowerCase()];
      if (code) languages.add(code);
    }
    if (languages.has("PT_BR")) languages.delete("PT");
  }
  const portuguese = languages.has("PT_BR") || languages.has("PT");
  const names = [...languages].map((code) => LANGUAGES[code]).filter(Boolean);
  const audio = probe
    ? names.length
      ? `${names.join(" + ")} · etiqueta do arquivo`
      : "Idioma não identificado no arquivo"
    : portuguese
      ? `${rank === 0 ? "Dublado" : "Dublado (a confirmar)"} · ${names.join(" + ")}`
      : names.length
        ? names.join(" + ")
        : rank === 2 || /\bdual\b/i.test(raw)
          ? "Áudio duplo · idiomas a confirmar"
          : languages.has("MULTI")
            ? "Vários idiomas · a confirmar"
            : "Idioma não informado";
  const cacheState = String(stream.debridCacheStatus?.state || "").toUpperCase();
  const cached = cacheState === "CACHED";
  const advertisedReady =
    (!cacheState || cacheState === "UNKNOWN") &&
    /\b(?:instant(?:âneo)?|ready|cached)\b/i.test(raw) &&
    !/\b(?:not\s+cached|uncached|not\s+ready)\b/i.test(raw);
  const availability = cached
    ? "Pronto para assistir"
    : advertisedReady
      ? "Pronto segundo a fonte"
      : cacheState === "NOT_CACHED" || cacheState === "UNCACHED"
        ? "Precisa preparar o vídeo"
        : cacheState === "CHECKING"
          ? "Verificando disponibilidade"
          : stream.url
            ? "Reprodução direta"
            : "Disponibilidade a confirmar";
  const size = getStreamSizeBytes(stream);
  const sizeText =
    size && showSize
      ? `${(size >= 1024 ** 3 ? size / 1024 ** 3 : size / 1024 ** 2).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${size >= 1024 ** 3 ? "GB" : "MB"}`
      : "";
  const picture = [
    metadata.hasDolbyVision ? "Dolby Vision" : "",
    metadata.hasHdr ? "HDR" : ""
  ].filter(Boolean);
  const channels = metadata.audioChannels
    .map((value) => AUDIO_CHANNEL_LABELS[value])
    .filter(Boolean);
  const sound = metadata.audioTags.map((value) => AUDIO_TAG_LABELS[value]).filter(Boolean);
  const chips = [...languages]
    .filter((code) => LANGUAGES[code])
    .map((code) => `${code.replace("_", "-")}${channels[0] ? ` ${channels[0]}` : ""}`);
  return {
    chips,
    quality: QUALITY[resolution] || (resolution ? `${resolution}p` : "Qualidade não informada"),
    audio,
    portuguese,
    availability,
    ready: cached || advertisedReady,
    summary: [
      sizeText,
      ORIGINS[metadata.quality],
      ...picture,
      channels.length ? `Som ${channels.join(" / ")}` : "",
      metadata.audioTags.includes("ATMOS") ? "Dolby Atmos" : ""
    ].filter(Boolean),
    technical: [
      probe
        ? `Áudio sondado: ${probe.tracks.map((track) => [track.language || "idioma não informado", track.codec, track.channels ? `${track.channels} canais` : ""].filter(Boolean).join(" · ")).join(" / ")}`
        : "",
      sound.join(" / "),
      metadata.codec === "AVC" ? "H.264" : metadata.codec !== "UNKNOWN" ? metadata.codec : ""
    ].filter(Boolean),
    raw
  };
}

export function friendlySourceMarkup(stream, { showSize = true, showAddon = false } = {}) {
  const info = friendlySourceInfo(stream, { showSize });
  return `<div class="friendly-source-info">
    <div class="friendly-source-quality">${escape(info.quality)}</div>
    <div class="friendly-source-audio${info.portuguese ? " is-portuguese" : ""}">${escape(info.audio)}</div>
    <div class="friendly-source-availability${info.ready ? " is-ready" : ""}">${escape(info.availability)}</div>
    <div class="friendly-source-meta">${[...info.summary, showAddon ? stream.addonName : ""].filter(Boolean).map(escape).join(" · ")}</div>
    ${info.raw ? `<details class="friendly-source-details" data-native-click><summary>Detalhes técnicos</summary><div dir="auto">${[...info.technical, info.raw].map(escape).join("\n")}</div></details>` : ""}
  </div>`;
}

// The round picture of an add-on: its logo, or its first letter on the add-on's
// own colour when it has none (B231).
export function addonAvatarMarkup(stream, logoUrl = "") {
  const name = String(stream?.addonName || "").trim();
  if (!name) return "";
  if (logoUrl) {
    return `<img class="addon-avatar" src="${escape(logoUrl)}" alt="" decoding="async" loading="lazy" referrerpolicy="no-referrer" />`;
  }
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return `<i class="addon-avatar is-letter" style="background:hsl(${hash} 55% 42%)">${escape(name.charAt(0).toUpperCase())}</i>`;
}

// The card of the gear's quality window: what it is, the add-on it comes from,
// the audio it carries. One tap plays it (B218, B223).
export function friendlySoundCardMarkup(stream, { showSize = true, logoUrl = "" } = {}) {
  const info = friendlySourceInfo(stream, { showSize });
  const chips = info.chips.length
    ? `<div class="friendly-source-chips"><span>Áudio:</span>${info.chips.map((chip, index) => `<b${index ? "" : ' class="is-first"'}>${escape(chip)}</b>`).join("")}</div>`
    : "";
  const notReady = info.ready
    ? ""
    : `<div class="friendly-source-availability${info.availability === "Reprodução direta" ? " is-direct" : ""}">${escape(info.availability)}</div>`;
  return `<div class="friendly-source-info">
    <div class="friendly-source-head">
      <span class="friendly-source-quality">${escape(info.quality)}</span>
      <span class="friendly-source-audio${info.portuguese ? " is-portuguese" : ""}">${escape(info.audio)}</span>
      <span class="friendly-source-addon">${addonAvatarMarkup(stream, logoUrl)}${escape(stream.addonName || "")}</span>
    </div>
    <div class="friendly-source-secondary">
      <div class="friendly-source-meta">${info.summary.map(escape).join(" · ")}</div>
      ${notReady}
      ${chips}
      ${info.raw ? `<details class="friendly-source-details" data-native-click><summary aria-label="Detalhes técnicos">info</summary><div dir="auto">${[...info.technical, info.raw].map(escape).join("\n")}</div></details>` : ""}
    </div>
  </div>`;
}

// "Todos (5) · Meteor (2) · Torrentio (2)": the add-on chips under the picture
// choice (B223).
export function addonChipsMarkup(sources = [], selected = "") {
  const counts = new Map();
  sources.forEach((stream) => {
    const name = String(stream.addonName || "").trim();
    if (name) counts.set(name, (counts.get(name) || 0) + 1);
  });
  if (counts.size < 1) return "";
  const dot = (name) => {
    let hash = 0;
    for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 360;
    return `<i class="addon-dot" style="background:hsl(${hash} 70% 62%)"></i>`;
  };
  const chip = (value, label, count, extra) =>
    `<button type="button" class="addon-chip${selected === value ? " selected" : ""}" data-addon-chip="${escape(value)}" aria-pressed="${selected === value}" data-native-click>${extra}<span class="addon-chip-name">${escape(label)}</span><span class="addon-chip-count">${count}</span></button>`;
  return `<div class="addon-chips"><div class="player-sound-label">Addon / fonte</div><div class="addon-chip-row">${
    chip("", "Todos", sources.length, selected === "" ? '<span class="addon-check">✓</span>' : "") +
    [...counts]
      .map(([name, count]) =>
        chip(
          name,
          name,
          count,
          selected === name ? '<span class="addon-check">✓</span>' : dot(name)
        )
      )
      .join("")
  }</div></div>`;
}
