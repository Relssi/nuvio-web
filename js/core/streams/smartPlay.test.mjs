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

test("4K automatico com voz separada, respeitando o limite do celular", () => {
  const foreign = s("Movie 2160p Italian");
  assert.equal(smart.languageTier(foreign), 3);
  for (const quality of [0, 2160]) {
    assert.equal(smart.orderSmart([list[2], foreign], quality, false)[0], foreign);
  }
  assert.equal(smart.automaticQuality(list, false), 2160);
  assert.equal(smart.orderSmart(list, 0, false)[0], list[1]);
  assert.equal(smart.orderSmart(list, 0, true)[0], list[2]);
});

test("B205: escolheu 4K sem 4K dublado: toca o 4K (a voz vem emprestada), e CAM vai pro fim", () => {
  const ordered = names(smart.orderSmart(list, 2160, false));
  assert.match(ordered[0], /2160p|4K/);
  assert.doesNotMatch(ordered[0], /Dublado/);
  assert.equal(ordered.at(-1), "Filme 2160p HDCAM Dublado");
});

test("B205: entre dois 4K iguais, toca o que já tem a dublagem preparada", () => {
  const a = { ...s("Movie 2160p WEB-DL"), infoHash: "aaa" };
  const b = { ...s("Movie 2160p WEB-DL"), infoHash: "bbb" };
  assert.equal(smart.orderSmart([a, b], 2160, false)[0], a);
  data.set(
    "nuvioDubOffsets",
    JSON.stringify({ "bbb:*>voz": { offset: 1, ratio: 1, server: true } })
  );
  assert.equal(smart.orderSmart([a, b], 2160, false)[0], b);
  data.delete("nuvioDubOffsets");
});

test("B205: 4K que o TorBox não tem não passa na frente do dublado", () => {
  const off = { ...s("Movie 2160p WEB-DL"), debridCacheStatus: { state: "NOT_CACHED" } };
  const dub = s("Filme 1080p Dublado");
  assert.equal(smart.orderSmart([off, dub], 2160, false)[0], dub);
});

test("escolheu 4K e existe 4K dublado: toca o 4K dublado", () => {
  const all = [...list, s("Filme 2160p Dublado")];
  assert.equal(smart.orderSmart(all, 2160, false)[0].name, "Filme 2160p Dublado");
});

test("dentro da qualidade, português antes; depois desce de qualidade", () => {
  assert.deepEqual(names(smart.orderSmart(list, 1080, false)).slice(0, 3), [
    "Filme 1080p Dublado",
    "Filme 720p Dublado",
    "Filme 1080p WEB"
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

test("anime: só outro idioma que não o japonês vai pro fim", () => {
  for (const lang of ["Hindi", "ITA", "Russian"]) {
    assert.equal(smart.languageTier(s(`Anime 1080p ${lang}`), true), 3);
  }
  assert.equal(smart.languageTier(s("Anime 1080p JPN"), true), 1);
  assert.equal(smart.languageTier(s("Anime 1080p Dublado PT-BR"), true), 2);
});

test("uma fonte pequena confirmada em português não derruba o 4K dublado", async () => {
  const probe = await import("../debrid/torboxDubProbeStore.js");
  probe.resetDubProbeStoreForTests();
  const low = { ...s("Filme 480p Dublado"), infoHash: "aaa" };
  const all = [s("Filme 2160p Dublado"), low];
  probe.setDubProbe(low, true);
  assert.equal(smart.automaticQuality(all, false), 2160);
  probe.resetDubProbeStoreForTests();
});

test("a qualidade escolhida vale só em filme e só no perfil que escolheu", () => {
  const all = [s("X 720p Dublado"), s("X 1080p Dublado")];
  smart.applySmartPlayLink("?teste=1");
  broken.setBrokenStreamScope({ itemId: "tt1", itemType: "movie" });
  smart.chooseQuality(720);
  assert.equal(orderStreamsForAutoPlay(all)[0].name, "X 720p Dublado");
  broken.setBrokenStreamScope({ itemId: "tt9", itemType: "series", season: 1, episode: 1 });
  assert.equal(orderStreamsForAutoPlay(all)[0].name, "X 1080p Dublado");
  broken.setBrokenStreamScope({ itemId: "tt1", itemType: "movie" });
  data.set("activeProfileId", "2");
  assert.equal(smart.chosenQuality(), 0);
  data.delete("activeProfileId");
  assert.equal(smart.chosenQuality(), 720);
  smart.chooseQuality(0);
  smart.applySmartPlayLink("?teste=0");
});

test("com o teste ligado, a fonte certamente quebrada some na hora, só naquele título", () => {
  smart.applySmartPlayLink("?teste=1");
  data.delete("nuvioBrokenStreamsPorTitulo");
  const a = s("morta 1080p");
  const b = s("boa 1080p");
  broken.setBrokenStreamScope({ itemId: "tt3" });
  broken.markBrokenStream(a);
  broken.markBrokenStream(a, { sure: true });
  assert.deepEqual(names(broken.hideBrokenStreams([a, b])), ["boa 1080p"]);
  broken.setBrokenStreamScope({ itemId: "tt4" });
  assert.equal(broken.hideBrokenStreams([a, b]).length, 2);
  smart.applySmartPlayLink("?teste=0");
});

test("dublada sem resolução no nome vem antes de qualquer fonte em inglês", () => {
  const dub = s("FenixFlix Dublado");
  const all = [s("Movie 2160p"), s("Movie 1080p WEB-DL"), s("Movie 720p"), dub];
  for (const quality of [1080, 720]) {
    assert.equal(smart.orderSmart(all, quality, false)[0], dub);
  }
  // With a dubbed file that does say the target size, that one is first.
  const known = s("Filme 1080p Dublado");
  assert.equal(smart.orderSmart([...all, known], 1080, false)[0], known);
});

test("fonte que o TorBox não tem não decide a qualidade nem é prometida na página", () => {
  for (const state of ["CHECKING", "NOT_CACHED", "UNKNOWN"]) {
    const off = { ...s("Filme 2160p Dublado"), debridCacheStatus: { state } };
    const all = [s("Filme 720p Dublado"), off];
    assert.equal(smart.automaticQuality(all, false), 720);
    const summary = smart.summarizeQualities([off]);
    assert.equal(summary.find((entry) => entry.value === 2160).count, 0);
  }
});

test("sem escolha, prefere 4K dublado disponivel", () => {
  const both = [s("Filme 4K PT-BR"), s("Filme 1080p Dublado")];
  assert.equal(smart.automaticQuality(both, false), 2160);
  assert.equal(smart.orderSmart(both, 0, false)[0].name, "Filme 4K PT-BR");
  assert.equal(smart.automaticQuality([both[0], s("Filme 720p Dublado")], false), 2160);
  assert.equal(smart.orderSmart(both, 2160, false)[0].name, "Filme 4K PT-BR");
});
