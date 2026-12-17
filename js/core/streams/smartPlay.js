// Play automático (B196, em teste): a pessoa escolhe a qualidade e aperta
// Assistir; o resto é decidido aqui. Desligado por padrão. Liga neste aparelho
// abrindo o site com ?teste=1 e desliga com ?teste=0. Desligado, nada muda.
import { Environment } from "../../platform/environment.js";
import { isAnimeContext } from "./audioDefault.js";
import { brokenStreamKey } from "./brokenStreamStore.js";
import { dubRank, isForeignOnly, streamResolutionScore } from "./streamOrdering.js";

const FLAG_KEY = "nuvioSmartPlay";
const QUALITY_KEY = "nuvioSmartPlayQuality";
export const QUALITIES = [
  { value: 2160, label: "4K" },
  { value: 1080, label: "1080p" },
  { value: 720, label: "720p" }
];

function read(key) {
  try {
    return globalThis.localStorage?.getItem(key) || "";
  } catch (_) {
    return "";
  }
}
function write(key, value) {
  try {
    if (value) globalThis.localStorage?.setItem(key, value);
    else globalThis.localStorage?.removeItem(key);
  } catch (_) {
    // Private mode: the test just stays off.
  }
}

export function applySmartPlayLink(search = globalThis.location?.search || "") {
  const value = new URLSearchParams(search).get("teste");
  if (value === "1") write(FLAG_KEY, "1");
  if (value === "0") write(FLAG_KEY, "0");
}
applySmartPlayLink();

export function isSmartPlayOn() {
  applySmartPlayLink();
  return read(FLAG_KEY) !== "0";
}

// The qualities are offered on the movie page only, so a series ignores them.
let series = false;
export function setSmartPlayTitle(params = {}) {
  series =
    (params?.season != null && params.season !== "") ||
    /^(series|tv)$/i.test(String(params?.itemType || ""));
}

// Each profile keeps its own choice.
function qualityKey() {
  return `${QUALITY_KEY}:${read("activeProfileId").replace(/"/g, "") || "1"}`;
}

// 0: the person has not chosen; the app picks.
export function chosenQuality() {
  const value = Number(read(qualityKey()));
  return QUALITIES.some((entry) => entry.value === value) ? value : 0;
}
export function chooseQuality(value, titleId = "") {
  write(qualityKey(), String(value || ""));
  write(`${qualityKey()}:for`, value ? String(titleId || "") : "");
}
// The title on whose page the choice was made.
export function qualityChosenFor() {
  return read(`${qualityKey()}:for`);
}

// A source TorBox does not have (yet) cannot start: it must not decide the
// quality, stop the wait for a better one or be promised on the movie page.
export function isReadySource(stream) {
  const state = String(stream?.debridCacheStatus?.state || "")
    .trim()
    .toUpperCase();
  return !["CHECKING", "NOT_CACHED", "UNKNOWN"].includes(state);
}
// The choice that applies to the title that is open.
export function activeQuality() {
  return series ? 0 : chosenQuality();
}

export function qualityOf(stream) {
  const score = streamResolutionScore(stream);
  if (score >= 2160) return 2160;
  if (score >= 1080) return 1080;
  if (score > 0) return 720;
  return 0;
}

function isPhone() {
  try {
    return (
      globalThis.matchMedia?.("(pointer: coarse)").matches &&
      Math.min(globalThis.screen.width, globalThis.screen.height) < 600
    );
  } catch (_) {
    return false;
  }
}

const isCam = (stream) =>
  /\b(cam|camrip|hdcam|hdts|telesync|telecine)\b/i.test(
    [stream?.name, stream?.title, stream?.description, stream?.behaviorHints?.filename].join(" ")
  );

const isJapanese = (stream) =>
  /🇯🇵|\b(jpn|japanese)\b/i.test(
    [stream?.name, stream?.title, stream?.description, stream?.behaviorHints?.filename].join(" ")
  );

// 0: TorBox read a Portuguese track; 1: the name promises one; 2: unknown or
// English (the dub can be borrowed); 3: only another language.
export function languageTier(stream, anime = isAnimeContext()) {
  const rank = dubRank(stream);
  if (anime) {
    // Of the other languages, only Japanese is the original sound.
    if (isForeignOnly(stream)) return isJapanese(stream) ? 1 : 3;
    return rank <= 2 ? 2 : 0;
  }
  if (rank === 0) return 0;
  if (rank <= 2) return 1;
  return isForeignOnly(stream) ? 3 : 2;
}

// The quality aimed at when nothing was chosen: 1080p when there is one with
// Portuguese (B65), else the best with Portuguese; 1080p at most on a phone.
export function automaticQuality(streams = [], phone = isPhone()) {
  const cap = phone ? 1080 : 2160;
  const usable = streams.filter(
    (s) => isReadySource(s) && !isCam(s) && qualityOf(s) && qualityOf(s) <= cap
  );
  // Confirmed and promised by the name count together: one small source that
  // happened to be checked first must not pull the quality down.
  for (const tiers of [[0, 1], [2]]) {
    const found = usable.filter((s) => tiers.includes(languageTier(s))).map(qualityOf);
    if (found.length) return found.includes(1080) ? 1080 : Math.max(...found);
  }
  return cap;
}

// The files whose dub delay the server already found (B205): between equal
// sources, Play opens one of those, so it starts in sync.
function preparedPictures() {
  try {
    const entries = JSON.parse(read("nuvioDubOffsets") || "{}") || {};
    return new Set(
      Object.entries(entries)
        .filter(([, entry]) => entry?.server)
        .map(([key]) => key.split(">")[0])
    );
  } catch (_) {
    return new Set();
  }
}

export function orderSmart(streams = [], quality = activeQuality(), phone = isPhone()) {
  const target = quality || automaticQuality(streams, phone);
  const prepared = preparedPictures();
  // The chosen size first, then the smaller ones, then the bigger ones.
  const distance = (stream) => {
    const q = qualityOf(stream);
    if (q === target) return 0;
    // A dubbed source whose name does not say the size counts as the target,
    // right after the ones that do.
    if (!q) return languageTier(stream) <= 1 ? 0.5 : 9;
    // Below HD is the last resort, after the bigger files too.
    if (streamResolutionScore(stream) < 720) return 8;
    const order = QUALITIES.map((entry) => entry.value);
    return q < target ? order.indexOf(q) : 4 + order.length - order.indexOf(q);
  };
  const key = (stream) => [
    isCam(stream) ? 1 : 0,
    languageTier(stream) === 3 ? 1 : 0,
    // 4K asked for: a 4K that can start comes first even without Portuguese,
    // the voice is borrowed over it (B205).
    quality === 2160 && qualityOf(stream) === 2160 && isReadySource(stream) ? 0 : 1,
    // Portuguese first: a dubbed smaller file beats an English 4K.
    languageTier(stream) <= 1 ? 0 : 1,
    distance(stream),
    languageTier(stream),
    prepared.has(brokenStreamKey(stream)) ? 0 : 1
  ];
  return streams
    .map((stream, index) => ({ stream, index, key: key(stream) }))
    .sort((a, b) => {
      for (let i = 0; i < a.key.length; i += 1) {
        if (a.key[i] !== b.key[i]) return a.key[i] - b.key[i];
      }
      return a.index - b.index;
    })
    .map((entry) => entry.stream);
}

// What the movie page says about each quality, from what is known now.
export function summarizeQualities(streams = []) {
  return QUALITIES.map((entry) => {
    const here = streams.filter(
      (s) => qualityOf(s) === entry.value && !isCam(s) && isReadySource(s)
    );
    const best = here.length ? Math.min(...here.map((s) => languageTier(s, false))) : -1;
    return { ...entry, count: here.length, tier: best };
  });
}
