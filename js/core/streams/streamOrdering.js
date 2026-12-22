import { Environment } from "../../platform/environment.js";
import { isAnimeContext } from "./audioDefault.js";
import { sizeBytesFromStreamText, sizeBytesFromText } from "../debrid/streamTextSizeParser.js";
import { getDubProbe } from "../debrid/torboxDubProbeStore.js";
import { PlayerSettingsStore } from "../../data/local/playerSettingsStore.js";

const UNKNOWN_SOURCE_RANK = Number.MAX_SAFE_INTEGER;

export function preservesAddonOrder() {
  return PlayerSettingsStore.get().streamPreserveAddonOrder === true;
}

function finiteSourceRank(value) {
  const rank = Number(value);
  return Number.isFinite(rank) && rank >= 0 && rank < UNKNOWN_SOURCE_RANK ? rank : null;
}

function normalizedName(value) {
  return String(value || "").trim();
}

function streamAddonOrderIndex(stream = {}) {
  return (
    finiteSourceRank(stream?.addonOrderIndex) ??
    finiteSourceRank(stream?.streamOrigin?.addonOrderIndex)
  );
}

function streamSourceKind(stream = {}) {
  const originKind = normalizedName(stream?.streamOrigin?.kind).toLowerCase();
  if (originKind) {
    return originKind;
  }
  return streamAddonOrderIndex(stream) != null ? "addon" : "plugin";
}

function streamSourceGroupKey(stream = {}, index = 0) {
  const origin = stream?.streamOrigin || {};
  const kind = streamSourceKind(stream);
  const identity =
    kind === "plugin"
      ? origin.sourceProviderId || stream.sourceProviderId || origin.addonName || stream.addonName
      : origin.addonId ||
        stream.addonId ||
        origin.addonBaseUrl ||
        stream.addonBaseUrl ||
        origin.addonName ||
        stream.addonName;
  return `${kind}:${normalizedName(identity) || `index-${index}`}`;
}

function buildAddonRanks(streams, sourceChips) {
  const ranks = new Map();
  const pluginNames = new Set(
    (Array.isArray(streams) ? streams : [])
      .filter((stream) => streamSourceKind(stream) === "plugin")
      .map((stream) => normalizedName(stream?.addonName))
      .filter(Boolean)
  );

  (Array.isArray(sourceChips) ? sourceChips : []).forEach((chip, index) => {
    const name = normalizedName(chip?.name);
    // Android keeps plugin groups in their arrival order; source chips are
    // also present for plugins, so they must not turn plugin names into
    // installed-addon ranks here.
    if (!name || pluginNames.has(name)) {
      return;
    }
    const rank = finiteSourceRank(chip?.orderIndex) ?? index;
    if (!ranks.has(name) || rank < ranks.get(name)) {
      ranks.set(name, rank);
    }
  });

  // A restored route can contain stream metadata before its source chips have
  // been rebuilt. Keep the explicit repository order as a safe fallback.
  (Array.isArray(streams) ? streams : []).forEach((stream) => {
    if (streamSourceKind(stream) === "plugin") {
      return;
    }
    const name = normalizedName(stream?.addonName);
    const rank = streamAddonOrderIndex(stream);
    if (name && rank != null && !ranks.has(name)) {
      ranks.set(name, rank);
    }
  });

  return ranks;
}

/**
 * Keep the source-group order used by Android TV while accepting Web's
 * progressive, completion-order stream emissions.
 *
 * Android orders direct-Debrid groups first, installed addon groups by their
 * saved order, and plugin groups last. Grouping the flattened Web items back
 * by their source identity also keeps a source's internal stream order intact.
 */
export function orderStreamsByAddonOrder(
  streams = [],
  sourceChips = [],
  { isDirectDebrid = () => false } = {}
) {
  const list = (Array.isArray(streams) ? streams : []).filter(Boolean);
  if (list.length <= 1) {
    return list.slice();
  }

  const addonRanks = buildAddonRanks(list, sourceChips);
  const groups = [];
  const groupsByKey = new Map();

  list.forEach((stream, index) => {
    const key = streamSourceGroupKey(stream, index);
    let group = groupsByKey.get(key);
    if (!group) {
      group = {
        firstIndex: index,
        items: [],
        isDirectDebrid: false
      };
      groupsByKey.set(key, group);
      groups.push(group);
    }
    group.items.push(stream);
    try {
      group.isDirectDebrid = group.isDirectDebrid || Boolean(isDirectDebrid(stream));
    } catch (_) {
      // A malformed resolver marker must not prevent the source list loading.
    }
  });

  const groupRank = (group) => {
    if (group.isDirectDebrid) {
      return { bucket: 0, rank: 0 };
    }
    const addonName = normalizedName(group.items[0]?.addonName);
    if (addonRanks.has(addonName)) {
      return { bucket: 1, rank: addonRanks.get(addonName) };
    }
    return { bucket: 2, rank: 0 };
  };

  groups.sort((left, right) => {
    const leftRank = groupRank(left);
    const rightRank = groupRank(right);
    if (leftRank.bucket !== rightRank.bucket) {
      return leftRank.bucket - rightRank.bucket;
    }
    if (leftRank.rank !== rightRank.rank) {
      return leftRank.rank - rightRank.rank;
    }
    return left.firstIndex - right.firstIndex;
  });

  return groups.flatMap((group) => group.items);
}

/**
 * Mirror Android's StreamProviderGrouping: keep add-on groups in their incoming order, group
 * each add-on's streams by plugin provider, sort those providers alphabetically, then flatten.
 */
export function groupStreamsByProvider(streams = []) {
  const addonGroups = new Map();
  (Array.isArray(streams) ? streams : []).filter(Boolean).forEach((stream) => {
    const addonName = normalizedName(stream?.addonName);
    const providerName = normalizedName(stream?.pluginSourceName) || addonName;
    let providers = addonGroups.get(addonName);
    if (!providers) {
      providers = new Map();
      addonGroups.set(addonName, providers);
    }
    if (!providers.has(providerName)) {
      providers.set(providerName, []);
    }
    providers.get(providerName).push(stream);
  });
  const compareProviderNames = (left, right) => {
    const a = String(left).toLowerCase();
    const b = String(right).toLowerCase();
    return a < b ? -1 : a > b ? 1 : 0;
  };
  return [...addonGroups.values()].flatMap((providers) =>
    [...providers.entries()]
      .sort(([left], [right]) => compareProviderNames(left, right))
      .flatMap(([, items]) => items)
  );
}

/**
 * Label to show above a stream card: the plugin provider, only when it is not the add-on name
 * and only at the boundary where it changes.
 */
export function streamProviderHeader(stream = {}, previous = null) {
  const providerName = normalizedName(stream?.pluginSourceName);
  if (!providerName || providerName === normalizedName(stream?.addonName)) {
    return "";
  }
  if (
    previous &&
    normalizedName(previous?.addonName) === normalizedName(stream?.addonName) &&
    normalizedName(previous?.pluginSourceName) === providerName
  ) {
    return "";
  }
  return providerName;
}

/**
 * Mirror Android's filter-row source names: sources with returned groups come
 * first in canonical group order, followed by configured sources with no
 * returned streams yet.
 */
export function orderSourceNames(
  streams = [],
  sourceChips = [],
  { isDirectDebrid = () => false } = {}
) {
  const ordered = [];
  orderStreamsByAddonOrder(streams, sourceChips, { isDirectDebrid }).forEach((stream) => {
    const name = normalizedName(stream?.addonName);
    if (name && !ordered.includes(name)) {
      ordered.push(name);
    }
  });

  (Array.isArray(sourceChips) ? sourceChips : [])
    .slice()
    .sort((left, right) => {
      const leftRank = finiteSourceRank(left?.orderIndex) ?? UNKNOWN_SOURCE_RANK;
      const rightRank = finiteSourceRank(right?.orderIndex) ?? UNKNOWN_SOURCE_RANK;
      return leftRank - rightRank;
    })
    .forEach((chip) => {
      const name = normalizedName(chip?.name);
      if (name && !ordered.includes(name)) {
        ordered.push(name);
      }
    });

  return ordered;
}

function positiveSizeBytes(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
}

export function getStreamSizeBytes(stream = {}) {
  const raw = stream?.raw || {};
  return (
    positiveSizeBytes(raw.size) ??
    positiveSizeBytes(stream?.size) ??
    positiveSizeBytes(stream?.videoSize) ??
    positiveSizeBytes(stream?.behaviorHints?.videoSize) ??
    positiveSizeBytes(stream?.debridCacheStatus?.cachedSize) ??
    sizeBytesFromStreamText(stream) ??
    sizeBytesFromText(stream?.label) ??
    null
  );
}

export function sortStreamsBySizeAscending(streams = []) {
  const list = (Array.isArray(streams) ? streams : []).filter(Boolean);
  if (list.length <= 1) {
    return list.slice();
  }
  return list
    .map((stream, index) => ({
      stream,
      index,
      sizeBytes: getStreamSizeBytes(stream) ?? Number.MAX_SAFE_INTEGER
    }))
    .sort((left, right) => {
      if (left.sizeBytes !== right.sizeBytes) {
        return left.sizeBytes - right.sizeBytes;
      }
      return left.index - right.index;
    })
    .map((entry) => entry.stream);
}

export function sortStreamsBySizeDescending(streams = []) {
  const list = (Array.isArray(streams) ? streams : []).filter(Boolean);
  if (list.length <= 1) {
    return list.slice();
  }
  return list
    .map((stream, index) => ({
      stream,
      index,
      sizeBytes: getStreamSizeBytes(stream) ?? -1
    }))
    .sort((left, right) => {
      if (left.sizeBytes !== right.sizeBytes) {
        return right.sizeBytes - left.sizeBytes;
      }
      return left.index - right.index;
    })
    .map((entry) => entry.stream);
}

export const PT_BR_FILTER_ID = "__pt_br__";

export function isFrostStream(stream = {}) {
  if (!stream || typeof stream !== "object") {
    return false;
  }
  const sourceFields = [
    stream.addonName,
    stream.pluginSourceName,
    stream.streamOrigin?.addonName,
    stream.streamOrigin?.sourceProviderId,
    stream.sourceProviderId,
    stream.name,
    stream.title
  ]
    .map((value) => String(value || ""))
    .join(" ");
  return /\bfrost[\s._-]*stream\b/i.test(sourceFields);
}

const PT_BR_TEXT_PATTERN =
  /(?:🇧🇷|\b(?:pt[\s._-]*br|pob|brazil(?:ian)?|portugu[eê]s(?:a|es)?|dublado|dual|nacional)\b)/i;

export function isStreamPtBrAvailable(stream = {}) {
  if (!stream || typeof stream !== "object") {
    return false;
  }
  const parsedLanguages = [
    ...(Array.isArray(stream.languages) ? stream.languages : []),
    ...(Array.isArray(stream.parsed?.languages) ? stream.parsed.languages : []),
    stream.language,
    stream.lang,
    stream.raw?.language,
    stream.raw?.lang
  ]
    .map((value) => String(value || "").trim())
    .filter(Boolean);

  if (
    parsedLanguages.some((lang) =>
      /^(?:pt|pt-br|pt_br|por|pob|portuguese|portugues|brazilian portuguese)$/i.test(lang)
    )
  ) {
    return true;
  }

  const searchable = [
    stream.title,
    stream.name,
    stream.description,
    stream.label,
    stream.filename,
    stream.behaviorHints?.filename,
    stream.behaviorHints?.bingeGroup,
    stream.raw?.title,
    stream.raw?.name,
    stream.raw?.description
  ]
    .map((value) => String(value || ""))
    .join(" ");

  return PT_BR_TEXT_PATTERN.test(searchable);
}

// Dubbed sources first (B35). Only when the preferred audio language is
// Portuguese (the default). Order, keeping the existing order inside each
// group: 0 TorBox confirmed Portuguese audio, 1 name says PT-BR / dubbed /
// 🇧🇷 / Nacional, 2 name says only "Dual", 3 nothing said, 4 TorBox confirmed
// there is no Portuguese audio.
const PT_BR_STRONG_PATTERN =
  /(?:🇧🇷|\b(?:pt[\s._-]*br|pob|brazil(?:ian)?|portugu[eê]s(?:a|es)?|dublado|dublagem|nacional)\b)/i;

function streamSearchText(stream = {}) {
  return [
    stream.title,
    stream.name,
    stream.description,
    stream.label,
    stream.filename,
    stream.behaviorHints?.filename,
    stream.raw?.title,
    stream.raw?.name,
    stream.raw?.description
  ]
    .map((value) => String(value || ""))
    .join(" ");
}

export function dubRank(stream = {}) {
  const probe = getDubProbe(stream);
  if (probe === true) return 0;
  if (probe === false) return 4;
  const text = streamSearchText(stream);
  if (PT_BR_STRONG_PATTERN.test(text)) return 1;
  if (isStreamPtBrAvailable(stream)) return 2;
  return 3;
}

export function prefersPortugueseAudio(settings = null) {
  // Website: dubbing is the default for everything but anime (B83).
  if (!settings && Environment.isBrowser()) return !isAnimeContext();
  try {
    const value = String((settings || PlayerSettingsStore.get())?.preferredAudioLanguage || "")
      .trim()
      .toLowerCase();
    if (value === "system" || value === "device") {
      return /^pt\b/i.test(String(globalThis.navigator?.language || ""));
    }
    return value === "pt" || value === "pt-br";
  } catch (_) {
    return false;
  }
}

// Video height from the source's name / resolution field: 2160 for 4K/UHD,
// 1440, 1080, 720, 576, 480; 0 when the source does not say (B36).
export function streamResolutionScore(stream = {}) {
  const fields = [
    stream.streamPresentation?.resolution,
    stream.raw?.streamPresentation?.resolution,
    stream.quality,
    streamSearchText(stream)
  ]
    .map((value) => String(value || "").toLowerCase())
    .join(" ");
  // A number with "p" is the file's real size; "4K" or "UHD" alone is only a
  // word that titles also use ("4K remaster of a 1080p file", B86).
  const explicit = [...fields.matchAll(/\b(2160|1440|1080|720|576|480)p\b/g)].map((m) =>
    Number(m[1])
  );
  if (explicit.length) return Math.max(...explicit);
  if (/\b(2160p?|4k|uhd)\b/.test(fields)) return 2160;
  if (/\b(1440p?|2k|qhd)\b/.test(fields)) return 1440;
  if (/\b(1080p?|fhd|full\s?hd)\b/.test(fields)) return 1080;
  if (/\b(720p?|hd)\b/.test(fields)) return 720;
  if (/\b576p?\b/.test(fields)) return 576;
  if (/\b(480p?|sd)\b/.test(fields)) return 480;
  return 0;
}

const FOREIGN =
  /🇯🇵|🇰🇷|🇨🇳|🇷🇺|🇮🇳|🇮🇹|🇫🇷|🇩🇪|🇪🇸|🇲🇽|\b(jpn|japanese|korean|chinese|rus|russian|hindi|tamil|telugu|italian|ita|french|truefrench|vostfr|german|latino|castellano)\b/i;
const HOME_LANGUAGES = /🇧🇷|🇵🇹|🇺🇸|🇬🇧|\b(pt[\s._-]?br|dublado|dual|multi|eng|english)\b/i;

// The name announces a foreign language and neither English nor Portuguese.
export function isForeignOnly(stream = {}) {
  const text = [stream.name, stream.title, stream.description, stream.behaviorHints?.filename]
    .map((value) => String(value || ""))
    .join(" ");
  return FOREIGN.test(text) && !HOME_LANGUAGES.test(text);
}

// Language first (dubRank), then the highest resolution, then the existing
// order (B35, B36): the top of the list is the best-quality Portuguese source.
export function preferDubbedStreams(streams = [], { enabled = prefersPortugueseAudio() } = {}) {
  const list = (Array.isArray(streams) ? streams : []).filter(Boolean);
  if (!enabled || list.length <= 1) {
    return list;
  }
  return list
    .map((stream, index) => ({
      stream,
      index,
      rank: dubRank(stream),
      resolution: streamResolutionScore(stream)
    }))
    .map((entry) => ({
      ...entry,
      // Dubbed, then original/English, then only another language (B145).
      lang: entry.rank <= 2 ? 0 : isForeignOnly(entry.stream) ? 2 : 1
    }))
    .sort(
      (left, right) =>
        left.lang - right.lang ||
        left.rank - right.rank ||
        right.resolution - left.resolution ||
        left.index - right.index
    )
    .map((entry) => entry.stream);
}
