import assert from "node:assert/strict";
import test from "node:test";

const data = new Map();
globalThis.localStorage = {
  getItem: (key) => (data.has(key) ? data.get(key) : null),
  setItem: (key, value) => data.set(key, String(value)),
  removeItem: (key) => data.delete(key)
};
globalThis.fetch = async () => ({ ok: true, json: async () => ({}) });

const { resetWarmupForTests, warmMovie, warmupPlan } = await import("./dubWarmup.js");
const { recallDubOffset } = await import("./dubOffsetMemory.js");

const picture = {
  url: "https://cdn.example/a",
  name: "Movie 2160p WEB-DL",
  behaviorHints: { filename: "movie.2160p.mkv" }
};
const dub = (n) => ({
  url: `https://addon.example/${n}`,
  name: "Filme 1080p Dublado",
  behaviorHints: { filename: "filme.1080p.dublado.mkv" }
});
const streams = [dub(1), picture, dub(2)];
const resolve = async (stream) => ({ status: "success", url: stream.url });

test("B205: with 4K chosen, the plan is the 4K picture with a dubbed voice", () => {
  const plan = warmupPlan(streams, 2160);
  assert.equal(plan.picture, picture);
  assert.match(plan.voice.name, /Dublado/);
  assert.equal(warmupPlan([dub(1)], 2160), null);
});

test("B205: the delay is stored before Play, trying the next server when one is down", async () => {
  data.clear();
  resetWarmupForTests();
  const asked = [];
  const findOffset = async ({ dubUrl }) => {
    asked.push(dubUrl);
    return dubUrl.endsWith("/2") ? { offset: 1.5, ratio: 1 } : null;
  };
  const search = async () => streams;
  assert.equal(await warmMovie("tt1", { search, resolve, findOffset, quality: 2160 }), "ready");
  assert.deepEqual(asked, ["https://addon.example/1", "https://addon.example/2"]);
  const saved = recallDubOffset(warmupPlan(streams, 2160).key);
  assert.equal(saved.offset, 1.5);
  assert.equal(saved.server, true);
  assert.equal(await warmMovie("tt1", { search, resolve, findOffset, quality: 2160 }), "skipped");
});

test("B205: a film that already has Portuguese opens nothing on TorBox", async () => {
  resetWarmupForTests();
  let resolved = 0;
  const outcome = await warmMovie("tt2", {
    search: async () => [dub(1)],
    resolve: async () => (resolved += 1),
    findOffset: async () => null,
    quality: 0
  });
  assert.equal(outcome, "nothing-to-do");
  assert.equal(resolved, 0);
});

test("B205: Play borrows the voice that was prepared for that picture", async () => {
  const { findDubSources } = await import("./playerDubAudio.js");
  const { dubPairKey, rememberDubOffset } = await import("./dubOffsetMemory.js");
  data.clear();
  const other = {
    url: "https://addon.example/3",
    name: "Filme 1080p Dublado",
    behaviorHints: { filename: "outra.1080p.dublado.mkv" }
  };
  const before = findDubSources(picture, [dub(1), other]);
  const last = before.at(-1);
  rememberDubOffset(dubPairKey(picture, last), { offset: 2, ratio: 1, server: true });
  assert.equal(findDubSources(picture, [dub(1), other])[0], last);
});

test("B207: Play is ready only with the delay known and the voice loaded", async () => {
  const { prepareTitle } = await import("./dubWarmup.js");
  data.clear();
  const held = [];
  const options = {
    quality: 2160,
    resolve,
    findOffset: async () => ({ offset: 1.5, ratio: 1 }),
    hold: async (url, at) => held.push([url, at]) > 0
  };
  assert.equal(await prepareTitle(streams, options), "ready");
  // Loaded first, then moved to where the delay says the film's start is.
  assert.deepEqual(held, [
    ["https://addon.example/1", 0],
    ["https://addon.example/1", 1.5]
  ]);
  // Next time the delay is known: nothing is asked, the voice loads at its moment.
  held.length = 0;
  const again = await prepareTitle(streams, {
    ...options,
    startAt: 100,
    findOffset: async () => assert.fail("the delay was already known")
  });
  assert.equal(again, "ready");
  assert.deepEqual(held, [["https://addon.example/1", 101.5]]);
  data.clear();
  assert.equal(await prepareTitle(streams, { ...options, hold: async () => false }), "no-match");
});

test("B207: each episode keeps its own delay", async () => {
  const { prepareTitle } = await import("./dubWarmup.js");
  data.clear();
  await prepareTitle(streams, {
    season: 1,
    episode: 2,
    quality: 2160,
    resolve,
    findOffset: async () => ({ offset: 3, ratio: 1 }),
    hold: async () => true
  });
  const plan = warmupPlan(streams, 2160, { season: 1, episode: 2 });
  assert.match(plan.key, /#s1e2$/);
  assert.equal(recallDubOffset(plan.key).offset, 3);
  assert.equal(recallDubOffset(warmupPlan(streams, 2160).key), null);
});

test("B210: a voice already loaded does not wait forever for a silent server", async () => {
  const { prepareTitle } = await import("./dubWarmup.js");
  data.clear();
  const outcome = await prepareTitle(streams, {
    quality: 2160,
    resolve,
    findOffset: () => new Promise(() => {}),
    hold: async () => true,
    patienceMs: 30
  });
  assert.equal(outcome, "ready");
});

test("B210: the dubbed voices can be listed before any picture is chosen", async () => {
  const { findDubSources } = await import("./playerDubAudio.js");
  assert.equal(findDubSources(null, streams).length, 2);
});

test("B212: a dead voice is skipped before Play, and Play is told which one works", async () => {
  const { prepareTitle } = await import("./dubWarmup.js");
  const { findDubSources } = await import("./playerDubAudio.js");
  const ticket = await import("../../../core/streams/playTicket.js");
  data.clear();
  const outcome = await prepareTitle(streams, {
    titleId: "tt9",
    quality: 2160,
    resolve,
    probe: async () => null,
    findOffset: async () => ({ offset: 2, ratio: 1 }),
    hold: async (url) => url.endsWith("/2")
  });
  assert.equal(outcome, "ready");
  assert.equal(ticket.isTicketPicture("tt9", picture), true);
  assert.equal(ticket.isTicketPicture("tt9", dub(1)), false);
  assert.equal(ticket.isTicketPicture("tt-other", picture), false);
  // The same source listed again with another link still opens the loaded one.
  assert.equal(
    ticket.ticketVoiceLink({ ...dub(2), url: "https://addon.example/2?t=new" }),
    "https://addon.example/2"
  );
  assert.equal(findDubSources(picture, streams)[0].url, "https://addon.example/2");
  ticket.clearPlayTicket();
  assert.equal(ticket.playTicketFor("tt9"), null);
});

test("B212: a voice of another length is not taken as ready", async () => {
  const { prepareTitle } = await import("./dubWarmup.js");
  const { findDubSources } = await import("./playerDubAudio.js");
  data.clear();
  const outcome = await prepareTitle(streams, {
    titleId: "tt9",
    quality: 2160,
    runtimeS: 135 * 60,
    resolve,
    probe: async () => null,
    findOffset: async () => ({ offset: 2, ratio: 1 }),
    hold: async () => true,
    durationOf: (url) => (url.endsWith("/1") ? 70 * 60 : 136 * 60)
  });
  assert.equal(outcome, "ready");
  assert.equal(findDubSources(picture, streams)[0].url, "https://addon.example/2");
  const { runtimeSeconds } = await import("../detail/smartPlayDetail.js");
  assert.equal(runtimeSeconds("2h 15min"), 8100);
  assert.equal(runtimeSeconds("135 min"), 8100);
  assert.equal(runtimeSeconds(""), 0);
});

test("B212: the player tries the voice left open by the movie's page first", async () => {
  const { preparedVoiceFirst } = await import("./playerDubAudio.js");
  const ticket = await import("../../../core/streams/playTicket.js");
  const open = dub(7);
  ticket.setPlayTicket("tt5", { picture, voice: open, link: "https://cdn.example/open" });
  const other = { url: "https://other.example/x", name: "outra" };
  const screen = { params: { itemId: "tt5" } };
  assert.equal(preparedVoiceFirst(screen, [other], () => true)[0], open);
  assert.deepEqual(
    preparedVoiceFirst(screen, [other], () => false),
    [other]
  );
  assert.deepEqual(
    preparedVoiceFirst({ params: { itemId: "tt6" } }, [other], () => true),
    [other]
  );
  ticket.clearPlayTicket();
});
