// B202: a dubbed MP4 from an addon must be loaded with permission to read it,
// and on iPhone every attempt must reuse the element unlocked by the tap.
import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

class FakeMedia extends EventTarget {
  constructor({ refuse = () => false, duration = 7755 } = {}) {
    super();
    this.refuse = refuse;
    this.loads = [];
    this.attributes = new Map();
    this.style = {};
    this.paused = true;
    this.muted = false;
    this.volume = 1;
    this.playbackRate = 1;
    this.currentTime = 0;
    this.readyState = 0;
    this.duration = NaN;
    this.fileDuration = duration;
    this.crossOrigin = null;
    this.buffered = { length: 1, start: () => 0, end: () => 1e6 };
    this.isConnected = false;
  }
  set src(value) {
    this._src = value;
    this.currentSrc = value;
    const permission = this.crossOrigin;
    this.loads.push(permission);
    setTimeout(() => {
      if (this.refuse(permission)) {
        this.error = { code: 4, message: "Format error" };
        this.dispatchEvent(new Event("error"));
        return;
      }
      this.error = null;
      this.readyState = 4;
      this.duration = this.fileDuration;
      this.dispatchEvent(new Event("loadedmetadata"));
    }, 5);
  }
  get src() {
    return this._src;
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  load() {}
  canPlayType() {
    return "maybe";
  }
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
  removeAttribute(name) {
    this.attributes.delete(name);
    if (name === "crossorigin") this.crossOrigin = null;
  }
  captureStream() {
    const tracks = [{ readyState: "live", stop() {} }];
    return { getAudioTracks: () => tracks, getTracks: () => tracks };
  }
  remove() {
    this.isConnected = false;
  }
}

globalThis.document = {
  createElement: () => new FakeMedia(),
  body: {
    appendChild(node) {
      node.isConnected = true;
    }
  },
  getElementById: () => null,
  addEventListener() {},
  removeEventListener() {}
};

const node = () => ({
  connect() {},
  disconnect() {},
  gain: { value: 1, setTargetAtTime() {}, cancelScheduledValues() {} }
});
globalThis.AudioContext = class {
  constructor() {
    this.state = "running";
    this.currentTime = 0;
    this.destination = {};
  }
  resume() {}
  createMediaStreamSource() {
    return node();
  }
  createAnalyser() {
    return { ...node(), getFloatTimeDomainData() {} };
  }
  createGain() {
    return node();
  }
  createDynamicsCompressor() {
    const param = () => ({ value: 0, setTargetAtTime() {}, cancelScheduledValues() {} });
    return {
      ...node(),
      threshold: param(),
      knee: param(),
      ratio: param(),
      attack: param(),
      release: param()
    };
  }
};

function setAgent(userAgent) {
  Object.defineProperty(globalThis, "navigator", {
    value: { userAgent, maxTouchPoints: 0 },
    configurable: true
  });
}
const DESKTOP = "Mozilla/5.0 (Windows NT 10.0) Chrome/140";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/605";

const { DubAudioSync } = await import("./dubAudioSync.js");
const { mismatchMessage, withMirrors } = await import("./playerDubAudio.js");

function picture() {
  const main = new FakeMedia();
  main.duration = 7755;
  main.readyState = 4;
  main.crossOrigin = "anonymous";
  main.currentSrc = "https://cdn.example/film.m3u8";
  return main;
}

const URL_MP4 = "https://addon.example/ff/r/abc";

test("B202: on a computer the dubbed file is loaded readable and syncs by itself", async () => {
  setAgent(DESKTOP);
  const dub = new FakeMedia();
  const sync = new DubAudioSync(picture());
  const info = await sync.start(URL_MP4, { mediaElement: dub });
  assert.deepEqual(dub.loads, ["anonymous"]);
  assert.equal(info.auto, true);
  sync.stop();
});

test("B202: a server that refuses the permission is loaded again without it", async () => {
  setAgent(DESKTOP);
  const dub = new FakeMedia({ refuse: (permission) => permission === "anonymous" });
  const sync = new DubAudioSync(picture());
  const info = await sync.start(URL_MP4, { mediaElement: dub, allowManualFallback: true });
  assert.deepEqual(dub.loads, ["anonymous", null]);
  assert.equal(info.auto, false);
  sync.stop();
});

test("B202: a file that opens in neither way still fails", async () => {
  setAgent(DESKTOP);
  const dub = new FakeMedia({ refuse: () => true });
  const sync = new DubAudioSync(picture());
  await assert.rejects(sync.start(URL_MP4, { mediaElement: dub }), /dub video error/);
  sync.stop();
});

test("B202: iPhone does not ask for the permission", async () => {
  setAgent(IPHONE);
  const dub = new FakeMedia();
  const sync = new DubAudioSync(picture());
  await sync.start(URL_MP4, { mediaElement: dub, allowManualFallback: true });
  assert.deepEqual(dub.loads, [null]);
  sync.stop();
});

test("B202: the same element can serve a second attempt after the first one failed", async () => {
  setAgent(IPHONE);
  let first = true;
  const dub = new FakeMedia({ refuse: () => first });
  const sync = new DubAudioSync(picture());
  await assert.rejects(sync.start(URL_MP4, { mediaElement: dub, allowManualFallback: true }));
  sync.stop();
  assert.equal(dub.isConnected, false);
  first = false;
  dub.readyState = 0;
  dub.duration = NaN;
  await sync.start(URL_MP4 + "2", { mediaElement: dub, allowManualFallback: true });
  assert.equal(sync.dub, dub);
  assert.equal(dub.isConnected, true);
  sync.stop();
});

test("B202: the other servers of the same addon file are tried too", () => {
  const server = (n, name = "FenixFlix 1080p") => ({
    url: `https://addon.example/${n}`,
    behaviorHints: { filename: name }
  });
  const list = [server(1), server(2), server(3), server(9, "Outro filme 720p")];
  assert.deepEqual(
    withMirrors([list[0]], list).map((s) => s.url),
    ["https://addon.example/1", "https://addon.example/2", "https://addon.example/3"]
  );
});

function blockedSetup() {
  let allowed = false;
  const main = { muted: true, paused: false, seeking: false, readyState: 4, currentTime: 10 };
  const sync = new DubAudioSync(main);
  sync.dub = {
    paused: true,
    muted: false,
    seeking: false,
    readyState: 4,
    currentTime: 10,
    playbackRate: 1,
    duration: 7000,
    play() {
      if (!allowed)
        return Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" }));
      this.paused = false;
      return Promise.resolve();
    }
  };
  sync.active = true;
  sync.mainWasMuted = false;
  sync.autoStatus = "manual-only";
  return { main, sync, allow: () => (allowed = true) };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test("B203: a dub the phone refuses to start leaves the movie's own sound on", async () => {
  const { main, sync } = blockedSetup();
  sync.tick();
  await settle();
  assert.equal(main.muted, false);
  assert.equal(sync.autoStatus, "tap");
  sync.tick();
  assert.equal(main.muted, false);
});

test("B203: once the tap starts the dub, the movie is muted again", async () => {
  const { main, sync, allow } = blockedSetup();
  sync.tick();
  await settle();
  allow();
  sync.playDub();
  await settle();
  assert.equal(sync.dub.paused, false);
  assert.equal(main.muted, true);
  sync.tick();
  assert.notEqual(sync.autoStatus, "tap");
});

test("B204: without the audio engine the delay comes from the server", async () => {
  const { main, sync, allow } = blockedSetup();
  allow();
  sync.dub.paused = false;
  sync.mainUrl = "https://cdn.example/movie.m3u8";
  sync.dub.src = "https://addon.example/dub.mp4";
  sync.findOffset = async () => ({ offset: 2.5, ratio: 1 });
  assert.equal(await sync.findOffsetOnServer(), true);
  assert.equal(sync.offset, 2.5);
  assert.equal(sync.dub.currentTime, main.currentTime + 2.5);
  assert.equal(sync.autoStatus, "found");
});

test("B204: a delay set by hand is not replaced by a late server answer", async () => {
  const { sync } = blockedSetup();
  sync.mainUrl = "https://cdn.example/movie.m3u8";
  let answer;
  sync.findOffset = () => new Promise((resolve) => (answer = resolve));
  const search = sync.findOffsetOnServer();
  sync.serverSearch = null;
  answer({ offset: 9, ratio: 1 });
  assert.equal(await search, false);
  assert.equal(sync.offset, 0);
});

test("B204: no answer from the server leaves the manual adjustment", async () => {
  const { sync } = blockedSetup();
  sync.mainUrl = "https://cdn.example/movie.m3u8";
  sync.findOffset = async () => null;
  assert.equal(await sync.findOffsetOnServer(), false);
  assert.equal(sync.autoStatus, "manual-only");
});

test("B202: a 1h35 picture against a 2h09 dub is explained as another film", () => {
  assert.equal(
    mismatchMessage({ mainDuration: 5725, dubDuration: 7755 }),
    "Este vídeo tem 1h35 e o dublado tem 2h09. Parece ser outro filme ou outra versão."
  );
  assert.match(mismatchMessage(null), /outra versão do filme/);
});

test("dub sources are tried in add-on order: FenixFlix, FrostStream, Meteor, Torrentio, then the rest (B280)", async () => {
  const { findDubSources } = await import("./playerDubAudio.js");
  const make = (addonName, n) => ({
    addonName,
    url: `https://x.test/${n}.mkv`,
    title: "Filme PT-BR Dublado 1080p"
  });
  const list = [
    make("Torrentio", 1),
    make("Outro", 2),
    make("Meteor", 3),
    make("FrostStream", 4),
    make("FenixFlix", 5)
  ];
  const order = findDubSources(null, list, { title: "Filme" }).map((stream) => stream.addonName);
  assert.deepEqual(order, ["FenixFlix", "FrostStream", "Meteor", "Torrentio", "Outro"]);
});
