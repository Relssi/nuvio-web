import test from "node:test";
import assert from "node:assert/strict";

const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: (key) => memory.delete(key)
};

const { pickRunners, playlistVerdict, isSourceRaceOn, setSourceRaceOn, describeRace } =
  await import("./sourceRace.js");

test("B264: the race is on unless turned off", () => {
  assert.equal(isSourceRaceOn(), true);
  setSourceRaceOn(false);
  assert.equal(isSourceRaceOn(), false);
  setSourceRaceOn(true);
  assert.equal(isSourceRaceOn(), true);
});

test("B264: a playlist with a codec this browser cannot play is refused", () => {
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,CODECS="hvc1.2.4.L150,ec-3"\nlevel.m3u8';
  assert.equal(playlistVerdict(master, () => false).ok, false);
  assert.match(playlistVerdict(master, () => false).reason, /hvc1/);
  assert.equal(playlistVerdict(master, () => true).ok, true);
  assert.equal(playlistVerdict("nada", () => true).ok, false);
});

test("B264: only sources equal in size and sound, from other add-ons, race", () => {
  const primary = { id: "a", addonName: "A", title: "Filme 1080p dublado" };
  assert.deepEqual(pickRunners(null, []), []);
  assert.deepEqual(pickRunners(primary, [primary]), [primary]);
});

test("B264: the race report names each source", () => {
  const text = describeRace({
    report: [
      { addon: "Meteor", state: "pronta", ms: 4100 },
      { addon: "X", state: "cancelada" }
    ]
  });
  assert.equal(text, "Meteor: pronta 4.1s | X: cancelada");
});
