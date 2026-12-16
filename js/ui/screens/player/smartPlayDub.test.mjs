import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";

const stub = (code) => "data:text/javascript," + encodeURIComponent(code);
const stubs = {
  "playerController.js": `export const PlayerController = globalThis.__PC;`,
  "directDebridResolver.js": `export const DirectDebridResolver = globalThis.__DDR;`,
  "torboxDubProbeStore.js": `export const getDubProbe = () => globalThis.__probe;
    export const dubProbeKey = (s) => s.infoHash;`,
  "smartPlay.js": `export const isSmartPlayOn = () => true;`,
  "seriesPreference.js": `export const loadSeriesChoice = () => globalThis.__choice;`,
  "dubAudioSync.js": `export const canUseAudioEngine = () => true;`,
  "streamOrdering.js": `export const prefersPortugueseAudio = () => true; export const dubRank = () => 3;`,
  "routerState.js": `export const Router = { getCurrent: () => "player" };`,
  "playerAutoDub.js": `export const autoDubTargetFor = (screen, choices) => globalThis.__hasSource ? choices[0] : null;
    export const startAutoDub = async () => { globalThis.__started++; };`
};
registerHooks({
  resolve(spec, ctx, next) {
    const base = spec.split("/").pop();
    if (ctx.parentURL?.includes("smartPlayDub.js") && stubs[base])
      return { url: stub(stubs[base]), shortCircuit: true };
    return next(spec, ctx);
  }
});
globalThis.__PC = { video: {} };
globalThis.__DDR = {
  calls: 0,
  async probePreferredAudio() {
    this.calls++;
    return { status: "failed" };
  }
};
const { startSmartDub } = await import("./smartPlayDub.js");

let hash = 0;
function setup({ probe = false, source = true, choice = null, paused = false } = {}) {
  Object.assign(globalThis, {
    __probe: probe,
    __hasSource: source,
    __choice: choice,
    __started: 0
  });
  globalThis.__DDR.calls = 0;
  globalThis.__PC.video = { paused, readyState: 4, currentTime: 10 };
  const stream = { infoHash: "h" + ++hash };
  return { playerMountToken: 1, params: {}, getCurrentStreamCandidate: () => stream };
}
async function run(t, ms) {
  for (let done = 0; done < ms; done += 250) {
    for (let i = 0; i < 30; i++) await Promise.resolve();
    t.mock.timers.tick(250);
    for (let i = 0; i < 30; i++) await Promise.resolve();
  }
}
const timers = (t) => t.mock.timers.enable({ apis: ["setTimeout"] });

test("sem português e sem escolha, liga a dublagem", async (t) => {
  timers(t);
  startSmartDub(setup());
  await run(t, 3000);
  assert.equal(globalThis.__started, 1);
});

test("sonda que falha é feita uma vez só, também no play seguinte", async (t) => {
  timers(t);
  const screen = setup({ probe: null, source: false });
  startSmartDub(screen);
  await run(t, 25000);
  assert.equal(globalThis.__DDR.calls, 1);
  screen.playerMountToken = 2;
  startSmartDub(screen);
  await run(t, 25000);
  assert.equal(globalThis.__DDR.calls, 1);
});

test("dublagem já carregando não é tocada", async (t) => {
  timers(t);
  const screen = setup();
  screen.dubAudioLoading = {};
  startSmartDub(screen);
  await run(t, 8000);
  assert.equal(globalThis.__started, 0);
});

test("Original escolhido agora, ou guardado na série, é respeitado", async (t) => {
  timers(t);
  const screen = setup();
  startSmartDub(screen);
  screen.audioIntent = { kind: "original" };
  await run(t, 8000);
  assert.equal(globalThis.__started, 0);
  const episode = setup({ choice: { audio: "original" } });
  episode.params = { itemId: "tt1", season: 1 };
  startSmartDub(episode);
  await run(t, 8000);
  assert.equal(globalThis.__started, 0);
});

test("Original deixado por um título anterior não bloqueia este", async (t) => {
  timers(t);
  const screen = setup();
  screen.audioIntent = { kind: "original" };
  startSmartDub(screen);
  await run(t, 3000);
  assert.equal(globalThis.__started, 1);
});

test("ligou e desligou a dublagem com o filme pausado: não volta sozinha", async (t) => {
  timers(t);
  const screen = setup({ paused: true });
  startSmartDub(screen);
  await run(t, 2500);
  screen.dubAudio = { active: true };
  await run(t, 500);
  screen.dubAudio = null;
  globalThis.__PC.video.paused = false;
  await run(t, 15000);
  assert.equal(globalThis.__started, 0);
});
