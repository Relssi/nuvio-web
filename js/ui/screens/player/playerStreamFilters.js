// Filters and order of "Escolher stream". Everything is read from what the
// add-on wrote about each file, so "Sem informação" is a real answer.
import { resolutionId, resolutionLabel } from "../../../core/streams/playerQualityMenu.js";
import { dubRank } from "../../../core/streams/streamOrdering.js";
import { sizeOf } from "../../../core/debrid/torboxDubDownload.js";
import { isReadyOnDebrid } from "./playableSources.js";

const STORAGE_KEY = "nuvio.streamFilters";
const UNKNOWN = "Sem informação";

const textOf = (source = {}) =>
  [source.behaviorHints?.filename, source.name, source.title, source.description]
    .filter(Boolean)
    .join(" ")
    .replace(/_/g, " ");

export function sizeInGb(source = {}) {
  const bytes = Number(source.behaviorHints?.videoSize || 0);
  if (bytes > 0) return bytes / 1024 ** 3;
  const match = sizeOf(source).match(/([\d.,]+)\s*([GM])B/i);
  if (!match) return 0;
  const value = Number(match[1].replace(",", "."));
  return match[2].toUpperCase() === "M" ? value / 1024 : value;
}

export function streamTags(source = {}) {
  const text = textOf(source);
  const has = (pattern) => pattern.test(text);
  const rank = dubRank(source);
  return {
    quality: resolutionLabel(resolutionId(source)),
    language: rank <= 1 ? "Dublado" : rank === 2 ? "Dual" : "Original",
    addon: String(source.addonName || UNKNOWN),
    picture: has(/\b(dv|dovi|dolby[ .]?vision)\b/i)
      ? "Dolby Vision"
      : has(/\bhdr(10\+?)?(?![a-z])/i)
        ? "HDR"
        : "Normal",
    codec: has(/\b(x265|h[ .]?265|hevc)\b/i)
      ? "HEVC"
      : has(/\b(x264|h[ .]?264|avc)\b/i)
        ? "H.264"
        : has(/\bav1\b/i)
          ? "AV1"
          : UNKNOWN,
    sound: has(/\b(atmos|truehd|dts|ddp(?=\d|\b)|dd\+|e-?ac-?3|ac-?3|dd[ .]?[257]\.[01])/i)
      ? "Dolby / DTS"
      : has(/\b(aac|opus)/i)
        ? "AAC"
        : UNKNOWN,
    origin: has(/\b(cam|camrip|hdcam|telesync|hdts|ts)\b/i)
      ? "Gravado no cinema"
      : has(/\b(blu-?ray|bdrip|brrip|remux)\b/i)
        ? "Blu-ray"
        : has(/\bweb(-?dl|-?rip)?\b/i)
          ? "Web"
          : UNKNOWN
  };
}

const GROUPS = [
  { id: "quality", label: "Qualidade", order: ["4K", "1080p", "720p", "Outra"] },
  { id: "language", label: "Idioma", order: ["Dublado", "Dual", "Original"] },
  { id: "addon", label: "Addon" },
  { id: "size", label: "Tamanho" },
  { id: "picture", label: "Imagem", order: ["Normal", "HDR", "Dolby Vision"] },
  { id: "sound", label: "Som", order: ["AAC", "Dolby / DTS", UNKNOWN] },
  { id: "codec", label: "Formato", order: ["H.264", "HEVC", "AV1", UNKNOWN] },
  { id: "origin", label: "Origem", order: ["Blu-ray", "Web", "Gravado no cinema", UNKNOWN] },
  { id: "ready", label: "TorBox" }
];

const SIZE_LIMITS = [3, 10, 30];
const READY = "Só os prontos";

export const SORTS = [
  { id: "", label: "Recomendado" },
  { id: "small", label: "Menor arquivo" },
  { id: "big", label: "Maior arquivo" }
];

function matches(row, group, value) {
  if (!value) return true;
  if (group === "size") {
    const gb = sizeInGb(row.source);
    return gb > 0 && gb <= Number(value);
  }
  if (group === "ready") return isReadyOnDebrid(row.source);
  return streamTags(row.source)[group] === value;
}

// A group only appears when choosing in it would change something. A choice
// already made stays visible even if this title has no such file.
export function filterGroups(rows = [], filters = {}) {
  return GROUPS.map(({ id, label, order }) => {
    let values;
    if (id === "size") {
      values = SIZE_LIMITS.map(String).filter((limit) => {
        const count = rows.filter((row) => matches(row, id, limit)).length;
        return count > 0 && count < rows.length;
      });
    } else if (id === "ready") {
      const count = rows.filter((row) => matches(row, id, READY)).length;
      values = count > 0 && count < rows.length ? [READY] : [];
    } else {
      values = [...new Set(rows.map((row) => streamTags(row.source)[id]))];
      if (order) values.sort((a, b) => order.indexOf(a) - order.indexOf(b));
      if (values.length < 2) values = [];
    }
    const chosen = String(filters[id] || "");
    if (chosen && !values.includes(chosen)) values.push(chosen);
    return {
      id,
      label,
      options: values.map((value) => ({
        value,
        label: id === "size" ? `Até ${value} GB` : value,
        selected: value === chosen
      }))
    };
  }).filter((group) => group.options.length);
}

export function applyFilters(rows = [], filters = {}) {
  const kept = rows.filter((row) => GROUPS.every(({ id }) => matches(row, id, filters[id])));
  if (!filters.sort) return kept;
  // Files without a size go last in both orders.
  const key = (row) => sizeInGb(row.source) || (filters.sort === "small" ? Infinity : -Infinity);
  return [...kept].sort((a, b) => (filters.sort === "small" ? key(a) - key(b) : key(b) - key(a)));
}

export function loadFilters(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage?.getItem(STORAGE_KEY) || "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

export function saveFilters(filters, storage = globalThis.localStorage) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(filters));
  } catch {
    // Private mode: the choice lasts until the page closes.
  }
}

export function activeCount(filters = {}) {
  return GROUPS.filter(({ id }) => filters[id]).length;
}
