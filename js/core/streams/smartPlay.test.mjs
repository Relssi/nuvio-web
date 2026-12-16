import assert from "node:assert/strict";
import test from "node:test";

const data = new Map();
globalThis.localStorage = {
  getItem: (k) => (data.has(k) ? data.get(k) : null),
  setItem: (k, v) => data.set(k, String(v)),
  removeItem: (k) => data.delete(k)
};
const smart = await import("./smartPlay.js");
const broken = await import("./brokenStreamStore.js");
const { orderStreamsForAutoPlay } = await import("./streamCategories.js");

const s = (name) => ({ name, behaviorHints: { filename: name } });
const list = [
  s("Filme 720p Dublado"),
  s("Filme 2160p WEB"),
  s("Filme 1080p Dublado"),
  s("Filme 2160p HDCAM Dublado"),
  s("Filme 1080p WEB")
];
const names = (streams) => streams.map((x) => x.name);

test("sem escolha, pega a melhor qualidade que tem português", () => {
  assert.equal(smart.automaticQuality(list, false), 1080);
  assert.equal(smart.orderSmart(list, 0, false)[0].name, "Filme 1080p Dublado");
});

test("escolheu 4K: fica no 4K mesmo em inglês, e CAM vai pro fim", () => {
  const ordered = names(smart.orderSmart(list, 2160, false));
  assert.equal(ordered[0], "Filme 2160p WEB");
  assert.equal(ordered.at(-1), "Filme 2160p HDCAM Dublado");
});

test("dentro da qualidade, português antes; depois desce de qualidade", () => {
  assert.deepEqual(names(smart.orderSmart(list, 1080, false)).slice(0, 3), [
    "Filme 1080p Dublado",
    "Filme 1080p WEB",
    "Filme 720p Dublado"
  ]);
});

test("?teste=1 liga e ?teste=0 desliga", () => {
  smart.applySmartPlayLink("?teste=1");
  assert.equal(data.get("nuvioSmartPlay"), "1");
  smart.applySmartPlayLink("?teste=0");
  assert.equal(smart.isSmartPlayOn(), false);
});

test("com o teste ligado, a falha vale só naquele título e só na segunda vez", (t) => {
  globalThis.window ??= globalThis;
  smart.applySmartPlayLink("?teste=1");
  if (!smart.isSmartPlayOn()) return t.skip("o ambiente de teste não se vê como navegador");
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const a = s("1080p Dublado");
  const b = s("outra");
  broken.setBrokenStreamScope({ itemId: "tt1" });
  broken.markBrokenStream(a);
  assert.equal(broken.hideBrokenStreams([a, b]).length, 2);
  now += 60000;
  broken.markBrokenStream(a);
  assert.deepEqual(names(broken.hideBrokenStreams([a, b])), ["outra"]);
  broken.setBrokenStreamScope({ itemId: "tt2" });
  assert.equal(broken.hideBrokenStreams([a, b]).length, 2);
});

test("desligado, a ordem é a de sempre", () => {
  smart.applySmartPlayLink("?teste=0");
  assert.equal(orderStreamsForAutoPlay(list)[0].name, "Filme 1080p Dublado");
});
