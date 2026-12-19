import test from "node:test";
import assert from "node:assert/strict";

const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: (key) => memory.delete(key)
};

const {
  autoDubSwitchMarkup,
  isAutoDubOn,
  setAutoDubOn,
  isAutoDubAlways,
  setAutoDubAlways,
  resetAutoDubForFilm
} = await import("./autoDubSwitch.js");

test("the automatic dub is off until the person turns it on (B214)", () => {
  assert.equal(isAutoDubOn(), false);
  setAutoDubOn(true);
  assert.equal(isAutoDubOn(), true);
  setAutoDubOn(false);
  assert.equal(isAutoDubOn(), false);
});

test("the gear switch says its state and tells that every track stays choosable", () => {
  const off = autoDubSwitchMarkup(false);
  assert.match(off, /data-auto-dub-switch/);
  assert.match(off, /aria-checked="false"/);
  assert.match(off, /Desligada/);
  assert.match(off, /Escolha a faixa de áudio que quiser/);
  const on = autoDubSwitchMarkup(true);
  assert.match(on, /aria-checked="true"/);
  assert.match(on, /Ligada/);
  assert.match(on, /escolher outra faixa/);
});

test("movieAutoDub only starts by itself when the switch is on", async () => {
  const source = await (
    await import("node:fs/promises")
  ).readFile(new URL("./movieAutoDub.js", import.meta.url), "utf8");
  assert.match(source, /!manual && \(!isAutoDubOn\(\)/);
});

test("iPhone and iPad open the movie dub too, with the delay from the server (B215)", async () => {
  const { readFile } = await import("node:fs/promises");
  const dub = await readFile(new URL("./playerDubAudio.js", import.meta.url), "utf8");
  assert.match(
    dub,
    /serverMovieMode = movieAuto && movieDubEnabledFor\(screen\) && !canSyncMovieDub\(video\)/
  );
  const movie = await readFile(new URL("./movieAutoDub.js", import.meta.url), "utf8");
  assert.doesNotMatch(movie, /if \(!canSyncMovieDub\(picture\)\) return;/);
});

test("B260: the dub is manual per film; the Sempre box keeps it for every movie", () => {
  setAutoDubOn(false);
  assert.equal(isAutoDubOn(), false);
  setAutoDubOn(true);
  assert.equal(isAutoDubOn(), true);
  resetAutoDubForFilm();
  assert.equal(isAutoDubOn(), false);
  setAutoDubAlways(true);
  resetAutoDubForFilm();
  assert.equal(isAutoDubOn(), true);
  assert.equal(isAutoDubAlways(), true);
  setAutoDubOn(false);
  assert.equal(isAutoDubAlways(), false);
  assert.equal(isAutoDubOn(), false);
});

test("B260: the switch is an ON/OFF pill with a Sempre checkbox", () => {
  const html = autoDubSwitchMarkup(false, true);
  assert.match(html, /auto-dub-pill/);
  assert.match(html, />OFF</);
  assert.match(html, /data-auto-dub-always[^>]*checked/);
  assert.match(autoDubSwitchMarkup(true, false), />ON</);
});
