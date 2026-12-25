// Someone resting on a film, or reading its page, is likely to watch it (B205).
// The sources are looked up and the delay of the best dubbed voice is asked of
// the server before Play is pressed, so the dub starts already in sync.
import { isTvBrowser } from "../../../core/diagnostics/liteMode.js";
import { LocalDebridAvailabilityService } from "../../../core/debrid/localDebridAvailabilityService.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";
import {
  chosenQuality,
  isReadySource,
  isSmartPlayOn,
  languageTier,
  orderSmart
} from "../../../core/streams/smartPlay.js";
import { prefersPortugueseAudio } from "../../../core/streams/streamOrdering.js";
import { streamRepository } from "../../../data/repository/streamRepository.js";
import { Environment } from "../../../platform/environment.js";
import { flattenStreams } from "../stream/streamScreenHelpers-02-flatten-streams.js";
import { dubPairKey, recallDubOffset, rememberDubOffset } from "./dubOffsetMemory.js";
import { findDubSources, withMirrors } from "./playerDubAudio.js";
import { requestDubOffset, wakeRemuxServer } from "./remuxDubClient.js";
import { fitsRuntime, heldDubDuration, holdDub } from "./dubPrepared.js";
import { clearPlayTicket, setPlayTicket } from "../../../core/streams/playTicket.js";

const REST_ON_CARD_MS = 2500;
// Each warm-up opens up to two files on TorBox: not for every card passed by.
const MAX_PER_VISIT = 15;
const MAX_MIRRORS_TRIED = 3;
// With the voice already loaded, how long Play still waits for the server
// (B210). The player finds the delay by itself too.
const SERVER_PATIENCE_MS = 45000;
// Dubbed sources tried before giving up, dead ones included (B212).
const MAX_VOICES_TRIED = 5;

const done = new Set();
let running = false;

// What Play would open, and the voice it would borrow. Null: nothing to prepare.
export function warmupPlan(streams = [], quality = 0, episode = {}) {
  const picture = orderSmart(streams, quality).find(isReadySource);
  if (!picture || languageTier(picture) <= 1) return null;
  const voice = findDubSources(picture, streams, episode)[0];
  if (!voice) return null;
  return { picture, voice, key: dubPairKey(picture, voice, episode) };
}

// Everything Play will need, ready before it is pressed (B207): a dubbed voice
// that really opens, loaded at the moment the film will start from, and its
// delay. With `titleId`, Play is told which picture and voice those are (B212).
export async function prepareTitle(
  streams,
  {
    titleId = "",
    season = null,
    episode = null,
    startAt = 0,
    runtimeS = 0,
    durationOf = heldDubDuration,
    quality = chosenQuality() || 2160,
    resolve = (stream) =>
      DirectDebridResolver.resolveDubbedAudioSource(stream, { season, episode }),
    findOffset = requestDubOffset,
    hold = holdDub,
    probe = (stream) => DirectDebridResolver.probePreferredAudio(stream, { season, episode }),
    patienceMs = SERVER_PATIENCE_MS
  } = {}
) {
  const at = { season, episode };
  if (titleId) clearPlayTicket();
  const plan = warmupPlan(streams, quality, at);
  if (!plan || !plan.key) return "nothing-to-do";
  wakeRemuxServer();
  // Whether the file itself has Portuguese is asked now, not after Play.
  if (titleId) await Promise.resolve(probe(plan.picture)).catch(() => null);
  if (titleId && languageTier(plan.picture) === 0) return "nothing-to-do";
  let picture = null;
  const ready = (source, voice) => {
    if (titleId) setPlayTicket(titleId, { picture: plan.picture, voice: source, link: voice.url });
    return "ready";
  };
  const voices = withMirrors(findDubSources(plan.picture, streams, at), streams);
  for (const source of voices.slice(0, MAX_VOICES_TRIED)) {
    const key = dubPairKey(plan.picture, source, at);
    const known = recallDubOffset(key);
    const voice = await resolve(source);
    if (voice?.status !== "success") continue;
    if (known) {
      if (
        (await hold(voice.url, startAt * known.ratio + known.offset)) &&
        fitsRuntime(durationOf(voice.url), runtimeS)
      )
        return ready(source, voice);
      continue;
    }
    picture ||= await resolve(plan.picture);
    if (picture?.status !== "success") return "no-picture";
    const answer = Promise.resolve(findOffset({ mainUrl: picture.url, dubUrl: voice.url })).then(
      (found) => {
        if (found && !recallDubOffset(key))
          rememberDubOffset(key, { ...found, manual: true, server: true });
        return found;
      }
    );
    // A voice that does not open is left at once, whatever the server is doing.
    if (!(await hold(voice.url, startAt))) continue;
    if (!fitsRuntime(durationOf(voice.url), runtimeS)) continue;
    let timer = null;
    const found = await Promise.race([
      answer,
      new Promise((done) => {
        timer = setTimeout(() => done("slow"), patienceMs);
      })
    ]);
    clearTimeout(timer);
    if (found === "slow") return ready(source, voice);
    if (!found) continue;
    if (await hold(voice.url, startAt * found.ratio + found.offset)) return ready(source, voice);
  }
  return "no-match";
}

export async function warmMovie(
  id,
  {
    search = async (movieId) => {
      const result = await streamRepository.getStreamsFromAllAddons("movie", movieId, {
        itemId: movieId,
        season: null,
        episode: null
      });
      let groups = result?.status === "success" ? result.data || [] : [];
      groups = await LocalDebridAvailabilityService.annotateCachedAvailability(groups);
      return flattenStreams({ status: "success", data: groups });
    },
    resolve = (stream) => DirectDebridResolver.resolveDubbedAudioSource(stream),
    findOffset = requestDubOffset,
    // Nothing chosen: the 4K is the one worth having ready, a dubbed 1080p needs no help.
    quality = chosenQuality() || 2160
  } = {}
) {
  const key = `${id}|${quality}`;
  if (!id || running || done.has(key) || done.size >= MAX_PER_VISIT) return "skipped";
  running = true;
  done.add(key);
  try {
    wakeRemuxServer();
    const streams = await search(id);
    if (!streams.length) {
      done.delete(key);
      return "no-sources";
    }
    const plan = warmupPlan(streams, quality);
    if (!plan || !plan.key) return "nothing-to-do";
    if (recallDubOffset(plan.key)) return "known";
    const picture = await resolve(plan.picture);
    if (picture?.status !== "success") return "no-picture";
    for (const source of withMirrors([plan.voice], streams).slice(0, MAX_MIRRORS_TRIED)) {
      const voice = await resolve(source);
      if (voice?.status !== "success") continue;
      const found = await findOffset({ mainUrl: picture.url, dubUrl: voice.url });
      if (!found) continue;
      // A delay found or set while this was running is the one to keep.
      if (!recallDubOffset(plan.key))
        rememberDubOffset(plan.key, { ...found, manual: true, server: true });
      return "ready";
    }
    return "no-match";
  } catch (_) {
    done.delete(key);
    return "error";
  } finally {
    running = false;
  }
}

export function resetWarmupForTests() {
  done.clear();
  running = false;
}

function movieIdAt(target) {
  const card = target?.closest?.("[data-item-id][data-item-type='movie']");
  const id = String(card?.dataset?.itemId || "");
  return /^tt\d+$/.test(id) ? id : "";
}

export function installDubWarmup(doc = globalThis.document) {
  if (!doc?.addEventListener || !Environment.isBrowser() || isTvBrowser()) return;
  let resting = "";
  let timer = null;
  const rest = (id) => {
    if (id === resting) return;
    resting = id;
    clearTimeout(timer);
    if (!id || !isSmartPlayOn() || !prefersPortugueseAudio()) return;
    timer = setTimeout(() => {
      if (!doc.hidden) void warmMovie(id);
    }, REST_ON_CARD_MS);
  };
  doc.addEventListener("pointerover", (event) => rest(movieIdAt(event.target)), true);
  doc.addEventListener("focusin", (event) => rest(movieIdAt(event.target)), true);
}
