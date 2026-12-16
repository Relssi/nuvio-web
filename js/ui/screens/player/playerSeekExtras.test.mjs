// Toque duplo para pular e miniatura do quadro na barra.
import assert from "node:assert/strict";
import test from "node:test";

const store = new Map();
globalThis.localStorage ??= {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k)
};
const tap = await import("./doubleTapSeek.js");
const frame = await import("./seekFramePreview.js");

const setNavigator = (value) =>
  Object.defineProperty(globalThis, "navigator", { value, configurable: true, writable: true });
const phone = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)", maxTouchPoints: 5 };

test("zonas: terco esquerdo, meio e terco direito", () => {
  assert.equal(tap.zoneForX(10, 390), "left");
  assert.equal(tap.zoneForX(195, 390), "center");
  assert.equal(tap.zoneForX(380, 390), "right");
  assert.equal(tap.zoneForX(undefined, 390), "center");
});

test("dois toques = 10 s, cada toque a mais soma 10", () => {
  const t = tap.createTapTracker();
  assert.equal(t.tap("right", 1000).type, "wait");
  assert.deepEqual(t.tap("right", 1200), { type: "seek", zone: "right", count: 1, start: true });
  assert.equal(t.tap("right", 1900).count, 2);
  assert.equal(t.tap("right", 2600).count, 3);
  assert.equal(t.tap("right", 3500).type, "wait");
});

test("toques lentos, lado trocado e toque no meio nao saltam", () => {
  const t = tap.createTapTracker();
  t.tap("right", 0);
  assert.equal(t.tap("right", 400).type, "wait");
  assert.equal(t.tap("left", 500).type, "wait");
  assert.equal(t.tap("left", 600).type, "seek");
  assert.equal(t.tap("center", 700).type, "single");
  assert.equal(t.tap("left", 750).type, "wait");
});

test("alvo do salto respeita inicio e fim", () => {
  assert.equal(tap.targetSeconds(100, "right", 3, 600), 130);
  assert.equal(tap.targetSeconds(15, "left", 2, 600), 0);
  assert.equal(tap.targetSeconds(595, "right", 1, 600), 599.5);
});

test("so celular e tablet", () => {
  const is = (userAgent, maxTouchPoints, coarse = false) =>
    tap.isTouchPhoneOrTablet({
      navigator: { userAgent, maxTouchPoints },
      matchMedia: () => ({ matches: coarse })
    });
  assert.equal(is(phone.userAgent, 5), true);
  assert.equal(is("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5), true);
  assert.equal(is("Mozilla/5.0 (Linux; Android 14; SM-X710)", 5), true);
  assert.equal(is("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0), false);
  assert.equal(is("Mozilla/5.0 (Windows NT 10.0) Chrome/130", 0), false);
  assert.equal(is("Mozilla/5.0 (Windows NT 10.0) Chrome/130", 10, false), false);
  assert.equal(is("Mozilla/5.0 (Linux; Android 11; TCL Smart TV)", 1, true), false);
  assert.equal(is("Mozilla/5.0 (SMART-TV; Tizen 6.0)", 0, true), false);
});

function fakeScreen(overrides = {}) {
  const calls = { single: 0, seeks: [], actions: [] };
  const screen = {
    calls,
    uiRefs: { root: null },
    controlsVisible: false,
    onPointerSurfaceActivate() {
      calls.single += 1;
      return true;
    },
    cleanup() {},
    getControlDefinitions() {
      return [{ action: "speed" }, { action: "backFromMore" }];
    },
    performControlAction(action) {
      calls.actions.push(action);
    },
    isSeekBarAvailable: () => true,
    isDialogOpen: () => false,
    getPlaybackDurationSeconds: () => 600,
    getPlaybackCurrentSeconds: () => 100,
    userSeekTo(seconds) {
      calls.seeks.push(seconds);
      return true;
    },
    renderControlButtons() {},
    ...overrides
  };
  let clock = 1000;
  tap.installDoubleTapSeek(screen, { now: () => clock });
  const target = { closest: (sel) => (sel.startsWith("#playerUiRoot") ? {} : null) };
  const click = (x, at, extra = {}) => {
    clock = at;
    return screen.onPointerSurfaceActivate(target, { pointerType: "touch", clientX: x, ...extra });
  };
  return { screen, click, calls };
}

test("instalado: toque duplo vira um userSeekTo com o total", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  setNavigator(phone);
  globalThis.innerWidth = 390;
  globalThis.document = undefined;
  const { click, calls } = fakeScreen();
  click(380, 1000);
  click(380, 1150);
  click(380, 1400);
  t.mock.timers.tick(500);
  assert.deepEqual(calls.seeks, [120]);
  assert.equal(calls.single, 0);
});

test("instalado: toque simples no lado vale uma vez, depois da espera", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  setNavigator(phone);
  globalThis.innerWidth = 390;
  const { click, calls } = fakeScreen();
  click(20, 1000);
  assert.equal(calls.single, 0);
  t.mock.timers.tick(320);
  assert.equal(calls.single, 1);
  click(195, 3000);
  assert.equal(calls.single, 2);
  assert.deepEqual(calls.seeks, []);
});

test("instalado: mouse, aviso 'ainda esta ai', dialogo e opcao desligada nao saltam", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  setNavigator(phone);
  globalThis.innerWidth = 390;
  for (const [overrides, extra] of [
    [{}, { pointerType: "mouse" }],
    [{ stillWatchingPromptVisible: true }, {}],
    [{ isDialogOpen: () => true }, {}],
    [{ sourcesPanelVisible: true }, {}]
  ]) {
    const { click, calls } = fakeScreen(overrides);
    click(380, 1000, extra);
    click(380, 1150, extra);
    t.mock.timers.tick(1000);
    assert.deepEqual(calls.seeks, []);
    assert.equal(calls.single, 2);
  }
  tap.setDoubleTapSeekEnabled(false);
  const { click, calls } = fakeScreen();
  click(380, 1000);
  click(380, 1150);
  t.mock.timers.tick(1000);
  assert.deepEqual(calls.seeks, []);
  tap.setDoubleTapSeekEnabled(true);
});

test("instalado: aviso que abre antes do salto ser aplicado cancela o salto", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  setNavigator(phone);
  globalThis.innerWidth = 390;
  const { screen, click, calls } = fakeScreen();
  click(380, 1000);
  click(380, 1150);
  screen.stillWatchingPromptVisible = true;
  t.mock.timers.tick(1000);
  assert.deepEqual(calls.seeks, []);
});

test("instalado: sair do player cancela o salto pendente", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  setNavigator(phone);
  globalThis.innerWidth = 390;
  const { screen, click, calls } = fakeScreen();
  click(380, 1000);
  click(380, 1150);
  screen.cleanup();
  t.mock.timers.tick(1000);
  assert.deepEqual(calls.seeks, []);
});

test("opcao aparece em Mais opcoes so no toque", () => {
  setNavigator(phone);
  const { screen } = fakeScreen({ moreActionsVisible: true });
  assert.deepEqual(
    screen.getControlDefinitions().map((c) => c.action),
    ["speed", "doubleTapSeek", "backFromMore"]
  );
  screen.performControlAction("doubleTapSeek");
  assert.equal(tap.isDoubleTapSeekEnabled(), false);
  screen.performControlAction("doubleTapSeek");
  assert.equal(tap.isDoubleTapSeekEnabled(), true);
  setNavigator({ userAgent: "Mozilla/5.0 (Windows NT 10.0)", maxTouchPoints: 0 });
  assert.equal(screen.getControlDefinitions().length, 2);
});

test("fonte da miniatura", () => {
  const video = { currentSrc: "https://cdn.test/a.mp4" };
  assert.deepEqual(frame.resolvePreviewSource({ video }), {
    url: "https://cdn.test/a.mp4",
    kind: "file"
  });
  assert.deepEqual(
    frame.resolvePreviewSource({
      video: { currentSrc: "blob:x" },
      hlsInstance: { url: "https://cdn.test/a.m3u8" }
    }),
    { url: "https://cdn.test/a.m3u8", kind: "hls" }
  );
  assert.equal(frame.resolvePreviewSource({ video: { currentSrc: "blob:x" } }), null);
  assert.equal(frame.resolvePreviewSource({ video, dashInstance: {} }), null);
  assert.equal(frame.resolvePreviewSource({ video, playbackEngine: "tizen-avplay" }), null);
  assert.equal(
    frame.resolvePreviewSource({ video: { currentSrc: "http://127.0.0.1:11470/abc/0" } }),
    null
  );
});

test("fila de busca: uma por vez, o ultimo pedido ganha", () => {
  const applied = [];
  const q = frame.createSeekQueue((s) => applied.push(s));
  q.request(10);
  assert.deepEqual(applied, []);
  q.ready();
  q.request(20);
  q.request(30);
  q.request(40);
  assert.deepEqual(applied, [10]);
  q.done();
  assert.deepEqual(applied, [10, 40]);
  q.done();
  q.request(40);
  assert.deepEqual(applied, [10, 40]);
});

test("duracao diferente descarta a miniatura", () => {
  assert.equal(frame.durationsMatch(3600, 3590), true);
  assert.equal(frame.durationsMatch(120, 3600), false);
  assert.equal(frame.durationsMatch(Infinity, 3600), true);
});

test("onde mostrar", () => {
  const base = {
    uiRefs: {},
    isSeekBarAvailable: () => true,
    getPlaybackDisplayDurationSeconds: () => 1000,
    controlsVisible: true,
    seekPreviewSeconds: null
  };
  assert.equal(frame.previewTarget(base, null), null);
  assert.deepEqual(frame.previewTarget(base, 0.25), { where: "bar", seconds: 250, duration: 1000 });
  const tv = { ...base, controlsVisible: false, seekOverlayVisible: true, seekPreviewSeconds: 42 };
  assert.deepEqual(frame.previewTarget(tv, null), {
    where: "overlay",
    seconds: 42,
    duration: 1000
  });
  assert.equal(frame.previewTarget({ ...base, controlsVisible: false }, 0.5), null);
  assert.equal(frame.previewTarget({ ...tv, stillWatchingPromptVisible: true }, null), null);
  assert.equal(frame.previewTarget({ ...tv, isLivePlayback: () => true }, null), null);
});

function fakeDom() {
  const videos = [];
  const make = (tag) => {
    const listeners = {};
    const classes = new Set();
    const node = {
      tag,
      style: {},
      children: [],
      parentNode: null,
      videoWidth: 320,
      duration: 1000,
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c)
      },
      setAttribute() {},
      removeAttribute(name) {
        if (name === "src") node.src = "";
      },
      appendChild(child) {
        node.children.push(child);
        child.parentNode = node;
      },
      remove() {
        node.parentNode?.children.splice(node.parentNode.children.indexOf(node), 1);
        node.parentNode = null;
      },
      addEventListener: (type, fn) => (listeners[type] = fn),
      removeEventListener() {},
      emit: (type) => listeners[type]?.(),
      pause() {},
      load() {}
    };
    if (tag === "video") videos.push(node);
    return node;
  };
  return { doc: { createElement: make }, videos, anchor: make("div") };
}

test("miniatura: so cria o video depois de interagir e destroi na saida", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { doc, videos, anchor } = fakeDom();
  const view = frame.createFramePreview({
    doc,
    getSource: () => ({ url: "https://cdn.test/a.mp4", kind: "file" }),
    getMainVideo: () => null,
    isTv: () => false
  });
  view.hide();
  assert.equal(videos.length, 0);
  view.show({ anchor, seconds: 100, duration: 1000 });
  assert.equal(videos.length, 0);
  t.mock.timers.tick(250);
  assert.equal(videos.length, 1);
  assert.equal(videos[0].muted, true);
  videos[0].emit("loadedmetadata");
  assert.equal(videos[0].currentTime, 100);
  view.destroy();
  assert.equal(view.media(), null);
  assert.equal(videos[0].src, "");
});

test("miniatura: sem quadro em 6 s fica so o horario e nao tenta de novo", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { doc, videos, anchor } = fakeDom();
  const view = frame.createFramePreview({
    doc,
    getSource: () => ({ url: "https://cdn.test/a.mkv", kind: "file" }),
    getMainVideo: () => null,
    isTv: () => false
  });
  view.show({ anchor, seconds: 100, duration: 1000 });
  t.mock.timers.tick(250);
  t.mock.timers.tick(6500);
  assert.equal(view.media(), null);
  assert.equal(view.isVisible(), true);
  view.show({ anchor, seconds: 200, duration: 1000 });
  t.mock.timers.tick(500);
  assert.equal(videos.length, 1);
});

test("miniatura: na TV o segundo video morre logo depois do salto", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { doc, anchor } = fakeDom();
  const view = frame.createFramePreview({
    doc,
    getSource: () => ({ url: "https://cdn.test/a.mp4", kind: "file" }),
    getMainVideo: () => null,
    isTv: () => true
  });
  view.show({ anchor, seconds: 100, duration: 1000 });
  t.mock.timers.tick(250);
  assert.ok(view.media());
  view.hide();
  t.mock.timers.tick(350);
  assert.equal(view.media(), null);
});
