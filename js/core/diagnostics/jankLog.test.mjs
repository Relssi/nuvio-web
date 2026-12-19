import test from "node:test";
import assert from "node:assert/strict";
import { describeTarget, describeScreen, describeTap, installJankLog } from "./jankLog.js";

test("B266: a tapped element is named by tag, class, data attribute and text", () => {
  const node = {
    tagName: "BUTTON",
    id: "",
    className: "home-card  big",
    attributes: [{ name: "class" }, { name: "data-native-click" }, { name: "data-action" }],
    textContent: "  Ver   mais  "
  };
  assert.equal(describeTarget(node), 'button.home-card[data-action]"Ver mais"');
  assert.equal(describeTarget(null), "?");
});

test("B266: the screen is the route name", () => {
  assert.equal(describeScreen("player"), "player");
  assert.equal(describeScreen(""), "?");
});

test("B266: a slow tap says where the time went", () => {
  const text = describeTap({
    name: "click",
    target: { tagName: "DIV", attributes: [], className: "", textContent: "" },
    startTime: 100,
    processingStart: 400,
    processingEnd: 450,
    duration: 380
  });
  assert.match(text, /380ms \(esperou 300ms, rodou 50ms, pintou 30ms\)/);
});

test("B266: only slow taps and long freezes are logged, once per pause", () => {
  const seen = [];
  let handlers = {};
  class FakeObserver {
    constructor(cb) {
      this.cb = cb;
    }
    observe({ type }) {
      handlers[type] = this.cb;
    }
  }
  const logged = [];
  let clock = 10000;
  installJankLog({
    observer: FakeObserver,
    log: (what, detail) => logged.push([what, detail]),
    setTimer: (fn) => fn(),
    now: () => clock
  });
  const fire = (type, entry) => handlers[type]({ getEntries: () => [entry] });
  fire("longtask", { duration: 120 });
  fire("longtask", { duration: 700 });
  clock += 100;
  fire("longtask", { duration: 900 });
  clock += 5000;
  fire("event", { name: "mousemove", duration: 900 });
  fire("event", { name: "click", duration: 500, target: { tagName: "A", attributes: [] } });
  seen.push(...logged.map(([what]) => what));
  assert.deepEqual(seen, ["Travada", "Toque lento"]);
});

test("B266: no observer support means nothing installed", () => {
  assert.equal(installJankLog({ observer: null }), false);
});

test("B267: a freeze names the Home work that overlapped it", async () => {
  const { describeHomeWork } = await import("./jankLog.js");
  assert.equal(describeHomeWork(null), "");
  assert.equal(describeHomeWork({}), " · Home: nada em andamento");
  assert.equal(
    describeHomeWork({ render: true, hydration: true, artworkQueued: 6, artworkActive: 2 }),
    " · Home: montando linhas, carregando capas, capas fila 6/ativas 2"
  );
});

test("B269: a freeze in the player names the dub state and the film position", async () => {
  const { describePlayerWork } = await import("./jankLog.js");
  assert.equal(describePlayerWork(null), "");
  assert.match(describePlayerWork({ dubAudioLoading: true }), /Player: dublagem carregando/);
  assert.match(describePlayerWork({ dubAudio: { active: true } }), /dublagem tocando/);
  assert.match(describePlayerWork({}), /sem dublagem/);
});

test("B270: a long frame names the heaviest script and the forced layout", async () => {
  const { describeFrame } = await import("./jankLog.js");
  const text = describeFrame({
    duration: 400,
    startTime: 0,
    renderStart: 300,
    scripts: [
      {
        sourceURL: "http://x/app.bundle.js?v=1",
        sourceFunctionName: "handleKey",
        duration: 80,
        forcedStyleAndLayoutDuration: 60
      },
      {
        sourceURL: "http://x/app.bundle.js?v=1",
        invoker: "FrameRequestCallback",
        duration: 20,
        forcedStyleAndLayoutDuration: 10
      }
    ]
  });
  assert.match(
    text,
    /400ms parado · app\.bundle\.js:handleKey 80ms · scripts 2 · layout forçado 70ms · pintura 100ms/
  );
  assert.match(describeFrame({ duration: 90, startTime: 0, scripts: [] }), /sem script/);
});
