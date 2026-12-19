// Regressões da dublagem automática e da troca de áudio: os módulos reais, com
// stubs de DOM, mídia, Web Audio e TorBox.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const root = new URL("../../../", import.meta.url).href;
const stub = (code) => "data:text/javascript," + encodeURIComponent(code);
const stubs = {
  "autoDubEnabled.js": `export const AUTO_DUB_ENABLED = true;
    export const MOVIE_DUB_ENABLED = true;
    export function movieDubEnabledFor() { return true; }`,
  "loadStreamingLibs.js": `export const loadStreamingLibs = async () => {};`,
  "dubOffsetEstimator.js": `export const COMMON_SPEED_RATIOS = [25/23.976, 23.976/25];
    export const estimateDubAlignment = () => globalThis.__estimate;`,
  "playerController.js": `export const PlayerController = globalThis.__PC;`,
  "routerState.js": `export const Router = { getCurrent: () => "player" };`
};
registerHooks({
  resolve(spec, ctx, next) {
    const base = spec.split("/").pop();
    if (ctx.parentURL?.includes("/ui/screens/player/") && stubs[base])
      return { url: stub(stubs[base]), shortCircuit: true };
    return next(spec, ctx);
  }
});

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k)
};

class FakeMedia extends EventTarget {
  constructor() {
    super();
    this._t = 0;
    this.paused = true;
    this.ended = false;
    this.muted = false;
    this.volume = 1;
    this.playbackRate = 1;
    this.readyState = 4;
    this.duration = 6000;
    this.seeking = false;
    this.ahead = 30;
    this.style = {};
    this.seeks = [];
    this.currentSrc = "blob:x";
    const self = this;
    this.buffered = {
      get length() {
        return 1;
      },
      start: () => self._t,
      end: () => self._t + self.ahead
    };
  }
  get currentTime() {
    return this._t;
  }
  set currentTime(v) {
    this._t = Math.min(v, this.duration);
    this.ended = this._t >= this.duration;
    if (this.ended) this.paused = true; // reaching the end pauses (HTML spec)
    this.seeks.push(this._t);
    this.dispatchEvent(new Event("seeking"));
  }
  play() {
    // HTML spec: play() on an ended element first seeks to the beginning.
    if (this.ended) {
      this._t = 0;
      this.ended = false;
    }
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  load() {}
  captureStream() {
    const tracks = [{ readyState: "live", stop() {} }];
    return { getAudioTracks: () => tracks, getTracks: () => tracks };
  }
  canPlayType() {
    return "maybe";
  }
  setAttribute() {}
  removeAttribute() {}
  remove() {}
}

let lastDub = null;
let dubSetup = () => {};
const toasts = [];
function element() {
  return {
    style: {},
    classList: { contains: () => false, add() {}, remove() {}, toggle() {} },
    children: [],
    setAttribute() {},
    addEventListener() {},
    append() {},
    remove() {},
    closest() {
      return null;
    }
  };
}
const byId = new Map();
globalThis.document = {
  createElement(tag) {
    if (tag !== "video") return element();
    lastDub = new FakeMedia();
    lastDub.readyState = 4;
    dubSetup(lastDub);
    const d = lastDub;
    setTimeout(() => d.dispatchEvent(new Event("loadedmetadata")), 10);
    return lastDub;
  },
  body: {
    appendChild(n) {
      if (n.id) byId.set(n.id, n);
    }
  },
  getElementById: (id) => byId.get(id) || null,
  addEventListener() {}
};
let level = 0.2;
const node = () => ({ connect() {}, disconnect() {} });
globalThis.AudioContext = class {
  constructor() {
    this.state = "running";
    this.currentTime = 0;
    this.destination = {};
  }
  resume() {}
  createMediaElementSource() {
    throw new Error("B206: a <video> must never be attached to the audio engine");
  }
  createMediaStreamSource() {
    return node();
  }
  createGain() {
    return {
      ...node(),
      gain: {
        value: 1,
        setTargetAtTime(v) {
          this.value = v;
        },
        cancelScheduledValues() {}
      }
    };
  }
  createAnalyser() {
    return {
      ...node(),
      fftSize: 2048,
      getFloatTimeDomainData(b) {
        b.fill(level);
      }
    };
  }
};
globalThis.__PC = { video: null };
globalThis.__estimate = { confident: false };

const { Environment } = await import(root + "platform/environment.js");
Environment.isBrowser = () => true;
const { DirectDebridResolver } = await import(root + "core/debrid/directDebridResolver.js");
DirectDebridResolver.canResolveStream = () => true;
const { DubAudioSync } = await import(root + "ui/screens/player/dubAudioSync.js");
const dubMod = await import(root + "ui/screens/player/playerDubAudio.js");
const autoMod = await import(root + "ui/screens/player/playerAutoDub.js");
const menu = await import(root + "ui/screens/player/playerAudioMenu.js");
const smart = await import(root + "ui/screens/player/smartPlayDub.js");
const mem = await import(root + "ui/screens/player/dubOffsetMemory.js");
const series = await import(root + "core/streams/seriesPreference.js");
const probes = await import(root + "core/debrid/torboxDubProbeStore.js");

const flush = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};
async function advance(t, ms, step = 250, each = () => {}) {
  for (let done = 0; done < ms; done += step) {
    await flush();
    t.mock.timers.tick(step);
    each(step);
    await flush();
  }
}
function fresh(t) {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_000_000 });
  store.clear();
  byId.clear();
  toasts.length = 0;
  dubSetup = () => {};
  level = 0.2;
  globalThis.__estimate = { confident: false };
  const main = new FakeMedia();
  main._t = 100;
  main.paused = false;
  globalThis.__PC.video = main;
  return main;
}
async function started(t, main, opts = {}) {
  const sync = new DubAudioSync(main);
  const p = sync.start("u", opts);
  await advance(t, 1500);
  await p;
  return sync;
}
const hash = (c) => c.repeat(40);
const donor = (c) => ({
  id: c,
  title: "Filme.2024.DUBLADO.PT-BR.1080p",
  infoHash: hash(c),
  fileIdx: 0
});
function screenWith(
  donors,
  current = { id: "cur", title: "Filme.2024.1080p.WEB-DL.ENG", infoHash: hash("9"), fileIdx: 0 }
) {
  return {
    playerMountToken: 1,
    params: {},
    streamCandidates: [current, ...donors],
    getCurrentStreamCandidate: () => current,
    showAspectToast: (m) => toasts.push(m),
    renderControlButtons() {},
    closeSourcesPanel() {}
  };
}

test("Desligar durante o carregamento não deixa o filme mudo", async (t) => {
  const main = fresh(t);
  dubSetup = (d) => {
    d.ahead = 0;
  };
  DirectDebridResolver.resolveDubbedAudioSource = async () => ({ status: "success", url: "u" });
  const screen = screenWith([donor("a")]);
  void dubMod.toggleDubAudio(screen, main);
  await advance(t, 3000);
  assert.ok(screen.dubAudioLoading && screen.dubAudio);
  dubMod.stopDubAudio(screen, { notify: true });
  await advance(t, 30000);
  assert.equal(screen.dubAudio, null);
  assert.equal(main.muted, false);
});

test("dublagem que acaba antes do filme não leva o filme para 0:00", async (t) => {
  const main = fresh(t);
  dubSetup = (d) => {
    d.duration = 5900;
  };
  main._t = 5890;
  const sync = await started(t, main);
  sync.autoStatus = "synced";
  sync.setHeard(true);
  sync.dub._t = 5900;
  sync.dub.ended = true;
  sync.dub.paused = true;
  main._t = 5900.3;
  await advance(t, 1500);
  assert.equal(main.currentTime, 5900.3);
  assert.equal(sync.heard, false);
  sync.stop();
});

test("avançar além do fim da dublagem fica onde a pessoa pôs", async (t) => {
  const main = fresh(t);
  dubSetup = (d) => {
    d.duration = 5900;
  };
  const sync = await started(t, main);
  await advance(t, 3000);
  main.currentTime = 5960;
  await advance(t, 4000);
  assert.equal(main.currentTime, 5960);
  sync.stop();
});

test("doadora sem dados: volta o original e depois desiste", async (t) => {
  const main = fresh(t);
  const states = [];
  const sync = await started(t, main, { onStatus: (s) => states.push(s) });
  sync.autoStatus = "synced";
  sync.setHeard(true);
  sync.dub.readyState = 1;
  const play = (ms) => {
    main._t += ms / 1000;
  };
  await advance(t, 7000, 1000, play);
  assert.equal(main.muted, false);
  assert.ok(!states.includes("unsure"));
  await advance(t, 30000, 1000, play);
  assert.ok(states.includes("unsure"));
  sync.stop();
});

test("salto com a doadora lenta não é desfeito", async (t) => {
  const main = fresh(t);
  const sync = await started(t, main);
  await advance(t, 3000);
  main.currentTime = 3600;
  sync.dub.readyState = 1;
  await advance(t, 8000, 250, (ms) => {
    main._t += ms / 1000;
  });
  const before = main.currentTime;
  sync.dub.readyState = 4;
  await advance(t, 500);
  assert.equal(main.currentTime, before);
  sync.stop();
});

test("salto logo após uma correção automática move a dublagem", async (t) => {
  const main = fresh(t);
  const sync = await started(t, main);
  await advance(t, 3000);
  sync.autoStatus = "synced";
  sync.setHeard(true);
  sync.realign(1, 0.4);
  await advance(t, 500);
  const at = main.currentTime;
  main.currentTime = at + 10;
  assert.ok(Math.abs(sync.dub.currentTime - (at + 10.4)) < 0.01);
  sync.stop();
});

test("velocidade mudada durante o carregamento vale", async (t) => {
  const main = fresh(t);
  dubSetup = (d) => {
    d.ahead = 0;
  };
  const sync = new DubAudioSync(main);
  const p = sync.start("u");
  await advance(t, 3000);
  main.playbackRate = 1.5;
  lastDub.ahead = 30;
  await advance(t, 1500);
  await p;
  assert.equal(sync.dub.playbackRate, 1.5);
  sync.stop();
  assert.equal(main.playbackRate, 1.5);
});

test("filme mutado continua mutado quando a dublagem entra", async (t) => {
  const main = fresh(t);
  main.muted = true;
  const sync = await started(t, main);
  assert.equal(main.muted, true);
  assert.equal(sync.dub.muted, true);
  sync.stop();
  assert.equal(main.muted, true);
});

test("um mudo só: M, barra de volume e controle pelo celular", async (t) => {
  const main = fresh(t);
  const sync = await started(t, main);
  // Not in sync yet: the movie's own sound.
  assert.deepEqual([main.muted, sync.dub.muted], [false, true]);
  sync.toggleMute();
  assert.deepEqual([main.muted, sync.dub.muted], [true, true]);
  main.muted = false;
  main.dispatchEvent(new Event("volumechange"));
  assert.deepEqual([main.muted, sync.dub.muted], [false, true]);
  main.muted = true;
  main.dispatchEvent(new Event("volumechange"));
  assert.deepEqual([main.muted, sync.dub.muted], [true, true]);
  sync.stop();
  assert.equal(main.muted, true);
});

test("silêncio não conta como tempo de procura", async (t) => {
  const main = fresh(t);
  const states = [];
  const sync = await started(t, main, { onStatus: (s) => states.push(s) });
  const run = (ms) =>
    advance(t, ms, 50, (d) => {
      main._t += d / 1000;
      if (sync.dub && !sync.dub.paused) sync.dub._t += d / 1000;
    });
  level = 0;
  await run(90000);
  level = 0.2;
  await run(3300);
  assert.ok(!states.includes("unsure"));
  assert.ok(sync.listenedMs < 10000);
  sync.stop();
});

test("sincronia perdida ganha uma procura nova inteira", () => {
  const sync = new DubAudioSync(null);
  sync.autoStatus = "synced";
  sync.listenedMs = 72000;
  sync.setStatus("listening");
  assert.equal(sync.listenedMs, 0);
});

test("primeira doadora não sincroniza: a segunda é tentada", async (t) => {
  fresh(t);
  const asked = [];
  DirectDebridResolver.resolveDubbedAudioSource = async (s) => {
    asked.push(s.id);
    return { status: "success", url: "u" };
  };
  const screen = screenWith([donor("a"), donor("b")]);
  const p = autoMod.startAutoDub(screen, screen.getCurrentStreamCandidate());
  await advance(t, 2000);
  await p;
  assert.ok(screen.dubAudio?.active);
  screen.dubAudio.setStatus("unsure");
  await advance(t, 10000);
  assert.deepEqual(asked, ["a", "b"]);
  dubMod.stopDubAudio(screen);
  await advance(t, 1000);
});

for (const [platform, userAgent] of Object.entries({
  iOS: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1",
  Windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Edg/131.0",
  Android: "Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36",
  Web: "Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0"
})) {
  test(platform + " mantém 4K com voz de outra fonte 1080p", async (t) => {
    const main = fresh(t);
    const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { userAgent } });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, "navigator", previous);
      else delete globalThis.navigator;
    });
    const url = "https://cdn.example/4k.mp4";
    main.currentSrc = url;
    const current = {
      ...screenWith([]).getCurrentStreamCandidate(),
      title: "Filme.2024.2160p.ENG",
      url
    };
    const screen = screenWith([donor("a")], current);
    screen.playStreamCandidate = screen.playStreamByUrl = () => assert.fail("video reload");
    DirectDebridResolver.resolveDubbedAudioSource = async () => ({ status: "success", url: "u" });
    const pending = autoMod.startAutoDub(screen, current);
    await advance(t, 3000);
    await pending;
    assert.ok(screen.dubAudio?.active);
    assert.notEqual(screen.dubAudio.dub, main);
    assert.equal(current.url, url);
    assert.equal(main.currentSrc, url);
    dubMod.stopDubAudio(screen);
    assert.equal(main.muted, false);
  });
}

test("play automático mantém o arquivo direto do TorBox", async (t) => {
  const main = fresh(t);
  main.currentSrc = "https://cdn.torbox.example/film.mp4";
  globalThis.location = { href: "https://nuvio.example/", origin: "https://nuvio.example" };
  const screen = screenWith([donor("a")]);
  screen.playStreamByUrl = () => assert.fail("não havia link convertido");
  let adopted = 0;
  DirectDebridResolver.adoptTorboxStream = async () => {
    adopted++;
    return { status: "error" };
  };
  const p = autoMod.startAutoDub(screen, screen.getCurrentStreamCandidate());
  await advance(t, 3000);
  await p;
  delete globalThis.location;
  assert.equal(adopted, 0);
  assert.equal(main.currentSrc, "https://cdn.torbox.example/film.mp4");
});

test("faixa em português no arquivo: o play automático não dubla por cima", async (t) => {
  fresh(t);
  probes.resetDubProbeStoreForTests();
  DirectDebridResolver.probePreferredAudio = async () => ({ status: "skipped" });
  let asked = 0;
  DirectDebridResolver.resolveDubbedAudioSource = async () => {
    asked++;
    return { status: "success", url: "u" };
  };
  const screen = screenWith([donor("a")]);
  screen.getAudioEntries = () => [
    { label: "Português (Brasil)", languageText: "por", selected: true },
    { label: "English", languageText: "eng", selected: false }
  ];
  smart.startSmartDub(screen);
  await advance(t, 8000);
  assert.equal(asked, 0);
  assert.ok(!screen.dubAudio);
});

test("pausado nos primeiros 40 s: o play automático ainda dubla depois", async (t) => {
  const main = fresh(t);
  main.paused = true;
  probes.resetDubProbeStoreForTests();
  DirectDebridResolver.probePreferredAudio = async (s) => {
    probes.setDubProbe(s, false);
    return { status: "checked" };
  };
  let asked = 0;
  DirectDebridResolver.resolveDubbedAudioSource = async () => {
    asked++;
    return { status: "success", url: "u" };
  };
  const screen = screenWith([donor("a")]);
  smart.startSmartDub(screen);
  await advance(t, 40000);
  main.paused = false;
  await advance(t, 8000);
  assert.equal(asked, 1);
  dubMod.stopDubAudio(screen);
  await advance(t, 1000);
});

test("fonte trocada durante a sonda do TorBox não é desfeita", async (t) => {
  fresh(t);
  probes.resetDubProbeStoreForTests();
  let release;
  DirectDebridResolver.probePreferredAudio = (s) =>
    new Promise((resolve) => {
      release = () => {
        probes.setDubProbe(s, false);
        resolve({ status: "checked" });
      };
    });
  const screen = screenWith([donor("a")]);
  const old = screen.getCurrentStreamCandidate();
  let current = old;
  screen.getCurrentStreamCandidate = () => current;
  const played = [];
  screen.playStreamCandidate = async (s) => played.push(s);
  smart.startSmartDub(screen);
  await advance(t, 2500);
  assert.ok(release);
  current = { id: "dub720", title: "Filme.2024.720p.DUBLADO.PT-BR", url: "https://dub720" };
  release();
  await advance(t, 8000);
  assert.deepEqual(played, []);
  assert.ok(!screen.dubAudio);
});

test("voz da série não entra no episódio seguinte", async (t) => {
  const main = fresh(t);
  main.readyState = 1;
  const asked = [];
  DirectDebridResolver.resolveDubbedAudioSource = async (s) => {
    asked.push(s.id);
    return { status: "success", url: "u" };
  };
  const screen = screenWith([donor("2")]);
  screen.params = { season: 1, episode: 2, itemId: "tt2" };
  series.saveSeriesChoice("tt2", { audio: "borrowed" });
  const p = menu.applySeriesChoice(screen);
  await advance(t, 3000);
  screen.playerMountToken = 2;
  screen.params = { season: 1, episode: 3, itemId: "tt2" };
  main.readyState = 4;
  await advance(t, 5000);
  await p;
  assert.deepEqual(asked, []);
});

test("voz da série: espera as fontes dubladas chegarem", async (t) => {
  fresh(t);
  const asked = [];
  DirectDebridResolver.resolveDubbedAudioSource = async (s) => {
    asked.push(s.id);
    return { status: "success", url: "u" };
  };
  const screen = screenWith([]);
  screen.params = { season: 1, episode: 2, itemId: "tt1" };
  series.saveSeriesChoice("tt1", { audio: "borrowed" });
  await menu.applySeriesChoice(screen);
  screen.streamCandidates.push(donor("a"));
  const p = menu.applySeriesChoice(screen);
  await advance(t, 5000);
  await p;
  assert.deepEqual(asked, ["a"]);
  dubMod.stopDubAudio(screen);
});

test("o atraso manual de um episódio não vale para o outro do mesmo pacote", () => {
  const movie = { infoHash: hash("7") };
  const dub = { infoHash: hash("8") };
  const first = mem.dubPairKey(movie, dub, { season: 1, episode: 1 });
  const second = mem.dubPairKey(movie, dub, { season: 1, episode: 2 });
  assert.notEqual(first, second);
  assert.equal(mem.dubPairKey(movie, dub), mem.dubPairKey(movie, dub, {}));
});

test("o botão automático não cancela a voz que a pessoa começou enquanto ele esperava", async (t) => {
  const main = fresh(t);
  main.readyState = 1;
  DirectDebridResolver.resolveDubbedAudioSource = () => new Promise(() => {});
  const screen = screenWith([donor("a")]);
  screen.playStreamCandidate = async () => assert.fail("dublagem trocou o vídeo");
  const p = autoMod.startAutoDub(screen, { url: "https://other" });
  await advance(t, 2000);
  main.readyState = 4;
  void dubMod.toggleDubAudio(screen, main, { source: donor("a") });
  await advance(t, 1500);
  await p;
  assert.ok(screen.dubAudioLoading);
  assert.ok(!toasts.includes("Dublagem cancelada"));
  dubMod.stopDubAudio(screen);
});

test("trocar só a qualidade não grava uma escolha de áudio na série", async (t) => {
  fresh(t);
  const low = { id: "low", title: "Show.S01E01.720p.WEB-DL.ENG", url: "https://low" };
  const cur = { id: "cur", title: "Show.S01E01.1080p.WEB-DL.ENG", url: "https://cur" };
  const screen = screenWith([low], cur);
  screen.params = { season: 1, episode: 1, itemId: "tt3" };
  screen.getOrderedStreamCandidates = () => screen.streamCandidates;
  screen.getAudioEntries = () => [];
  screen.playStreamCandidate = async () => {};
  const { resolutionId } = await import(root + "core/streams/playerQualityMenu.js");
  await menu.choosePicture(screen, resolutionId(low));
  assert.equal(series.loadSeriesChoice("tt3")?.resolution, resolutionId(low));
  assert.equal(series.loadSeriesChoice("tt3")?.audio, undefined);
});

test("Desligar vale como escolha: áudio original na série", () => {
  store.clear();
  const screen = {
    playerMountToken: 1,
    params: { season: 1, itemId: "tt4" },
    dubAudioLoading: {},
    audioIntent: { kind: "borrowed", key: "a" }
  };
  dubMod.stopDubAudio(screen, { notify: true });
  assert.deepEqual(screen.audioIntent, { kind: "original" });
  assert.equal(series.loadSeriesChoice("tt4").audio, "original");
});

test("escolha feita no episódio não é reaplicada no próximo play ou seek", async (t) => {
  fresh(t);
  const entries = [
    { label: "English", selected: true, track: { language: "eng" } },
    { label: "Español", selected: false, track: { language: "spa" } }
  ];
  const screen = screenWith([]);
  screen.params = { season: 1, episode: 1, itemId: "tt5" };
  screen.getAudioEntries = () => entries;
  screen.applyAudioTrack = (index) => entries.forEach((e, i) => (e.selected = i === index));
  await menu.applySeriesChoice(screen);
  await menu.chooseAudioRow(screen, { kind: "track", index: 1 });
  await menu.applySeriesChoice(screen);
  assert.equal(entries[1].selected, true);
});

test("série em português prefere a faixa pt-BR", async (t) => {
  fresh(t);
  const entries = [
    { label: "English", selected: true, track: { language: "eng" } },
    { label: "Português (Portugal)", selected: false, track: { language: "por" } },
    { label: "Português (Brasil)", selected: false, track: { language: "por" } }
  ];
  const screen = screenWith([]);
  screen.params = { season: 1, episode: 2, itemId: "tt6" };
  series.saveSeriesChoice("tt6", { audio: "pt" });
  screen.getAudioEntries = () => entries;
  const applied = [];
  screen.applyAudioTrack = (index) => applied.push(index);
  await menu.applySeriesChoice(screen);
  assert.deepEqual(applied, [2]);
});

test("escolher uma voz e depois Original enquanto bufferiza: vale o Original", async (t) => {
  const main = fresh(t);
  main.readyState = 2;
  const asked = [];
  DirectDebridResolver.resolveDubbedAudioSource = async (s) => {
    asked.push(s.id);
    return { status: "success", url: "u" };
  };
  const screen = screenWith([donor("a")]);
  const p = menu.chooseAudioRow(
    screen,
    menu.audioRows(screen).find((r) => r.kind === "dub")
  );
  await advance(t, 1000);
  await menu.chooseAudioRow(screen, { kind: "track", index: -1 });
  main.readyState = 4;
  await advance(t, 3000);
  await p;
  assert.deepEqual(asked, []);
});

test("áudio de outro título não decide a qualidade deste", () => {
  const screen = {
    playerMountToken: 2,
    audioIntentMount: 1,
    audioIntent: { kind: "original" },
    getAudioEntries: () => [{ selected: true, track: { language: "por" } }]
  };
  assert.equal(menu.currentAudioIntent(screen).kind, "pt");
});

test("faixa sem idioma numa fonte Dual conta como português", () => {
  const screen = {
    getAudioEntries: () => [{ label: "Faixa 2", selected: true, track: { language: "und" } }],
    getCurrentStreamCandidate: () => ({ title: "C.S01E01.1080p.DUBLADO.PT-BR" })
  };
  assert.equal(menu.currentAudioIntent(screen).kind, "pt");
});

test("escolha de áudio da série é por perfil", async () => {
  const { ProfileManager } = await import(root + "core/profile/profileManager.js");
  const old = ProfileManager.getActiveProfileId;
  store.clear();
  try {
    ProfileManager.getActiveProfileId = () => "1";
    series.saveSeriesChoice("tt9", { audio: "original" });
    ProfileManager.getActiveProfileId = () => "2";
    assert.equal(series.loadSeriesChoice("tt9"), null);
    ProfileManager.getActiveProfileId = () => "1";
    assert.equal(series.loadSeriesChoice("tt9").audio, "original");
  } finally {
    ProfileManager.getActiveProfileId = old;
  }
});

async function torboxScreen() {
  const { createPlayerScreenMethods61 } = await import(
    root + "ui/screens/player/playerScreenMethods-61-apply-audio-track.js"
  );
  const candidate = { url: "https://v/a0", torboxStreamMeta: { selectedAudioIndex: 0 } };
  let current = candidate;
  const entries = [{ torboxAudioIndex: 0 }, { torboxAudioIndex: 1 }, { torboxAudioIndex: 2 }];
  const pending = {};
  DirectDebridResolver.switchTorboxAudioTrack = (_meta, i) =>
    new Promise((resolve) => {
      pending[i] = async () => {
        resolve({ status: "success", url: `https://v/a${i}` });
        await flush();
      };
    });
  const screen = {
    ...createPlayerScreenMethods61(),
    plays: [],
    remembered: [],
    getAudioEntries: () => entries,
    isAudioEntryPending: () => false,
    getCurrentStreamCandidate: () => current,
    setCurrent: (next) => (current = next),
    invalidateTrackDialogCaches() {},
    getAudioTrackPreference: (entry) => entry.torboxAudioIndex,
    rememberAudioTrackSelection(value) {
      this.remembered.push(value);
    },
    async playStreamByUrl(url) {
      this.plays.push(url);
    }
  };
  return { screen, pending };
}

test("TorBox: respostas fora de ordem, vale a última faixa pedida (e ela é lembrada)", async () => {
  const { screen, pending } = await torboxScreen();
  screen.applyAudioTrack(1, { rememberSelection: true });
  screen.applyAudioTrack(2, { rememberSelection: true });
  await pending[2]();
  await pending[1]();
  assert.deepEqual(screen.plays, ["https://v/a2"]);
  assert.deepEqual(screen.remembered, [2]);
});

test("TorBox: resposta atrasada não puxa o filme de volta para a fonte antiga", async () => {
  const { screen, pending } = await torboxScreen();
  screen.applyAudioTrack(1, { rememberSelection: true });
  screen.setCurrent({ url: "https://v/outra" });
  await pending[1]();
  assert.deepEqual(screen.plays, []);
});

test("faixa escolhida no diálogo T desliga a voz emprestada", async () => {
  const { screen } = await torboxScreen();
  let stopped = false;
  screen.dubAudio = { active: true, stop: () => (stopped = true) };
  screen.applyAudioTrack(2, { rememberSelection: true });
  assert.ok(stopped);
  assert.equal(screen.dubAudio, null);
});

test("TV: as setas percorrem as linhas de áudio e OK escolhe a linha", async () => {
  const { createPlayerScreenMethods64 } = await import(
    root + "ui/screens/player/playerScreenMethods-64-move-sources-focus.js"
  );
  const clicked = [];
  const rows = [0, 1, 2].map((id) => {
    const classes = new Set();
    return {
      style: {},
      dataset: { audioRow: String(id) },
      getClientRects: () => [{}],
      getBoundingClientRect: () => ({
        left: 0,
        width: 100,
        top: id * 40,
        bottom: id * 40 + 30,
        height: 30
      }),
      closest: () => null,
      classList: {
        contains: (name) => classes.has(name),
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        toggle: (name, on) => (on ? classes.add(name) : classes.delete(name))
      },
      click: () => clicked.push(id)
    };
  });
  const screen = {
    ...createPlayerScreenMethods64(),
    sourcesFocus: { zone: "list", index: 7 },
    uiRefs: {
      sourcesPanel: {
        querySelectorAll: (selector) =>
          selector.includes("[data-audio-row]")
            ? rows
            : selector.includes(".kb-focus")
              ? rows.filter((row) => row.classList.contains("kb-focus"))
              : []
      }
    },
    activateSourcesFocus: () => assert.fail("tocou uma fonte escondida")
  };
  for (const keyCode of [40, 40, 40, 13]) await screen.handleSourcesPanelKey({ keyCode });
  assert.deepEqual(clicked, [2]);
});
