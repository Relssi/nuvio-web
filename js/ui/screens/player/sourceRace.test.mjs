import test from "node:test";
import assert from "node:assert/strict";

const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: (key) => memory.delete(key)
};

const {
  pickRunners,
  pickLaterRunners,
  probeDirect,
  playlistVerdict,
  isSourceRaceOn,
  setSourceRaceOn,
  describeRace,
  raceSources
} = await import("./sourceRace.js");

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

function fakeDoc(behavior) {
  return {
    createElement() {
      const video = {
        videoWidth: behavior.width ?? 1280,
        videoHeight: behavior.height ?? 720,
        duration: behavior.duration ?? 7200,
        error: behavior.error ? { code: 4 } : null,
        removeAttribute() {},
        load() {},
        set src(_) {
          setTimeout(() => (behavior.error ? video.onerror?.() : video.onloadedmetadata?.()), 0);
        }
      };
      return video;
    }
  };
}

test("B264: a file the browser cannot open fails the probe at once", async () => {
  await assert.rejects(
    probeDirect("https://x/a.mkv", null, "movie", fakeDoc({ error: true })),
    /erro de vídeo 4/
  );
});

test("B264: a file with no picture the browser plays, or only minutes long, is refused", async () => {
  await assert.rejects(
    probeDirect("https://x/a.mp4", null, "movie", fakeDoc({ width: 0, height: 0 })),
    /sem imagem/
  );
  await assert.rejects(
    probeDirect("https://x/a.mp4", null, "movie", fakeDoc({ duration: 120 })),
    /curto demais/
  );
  await probeDirect("https://x/a.mp4", null, "movie", fakeDoc({}));
});

test("B264: a later round takes the next add-ons the choice would take", () => {
  const a = { id: "a", addonName: "A", title: "x" };
  const b = { id: "b", addonName: "B", title: "y" };
  const c = { id: "c", addonName: "A", title: "z" };
  const later = pickLaterRunners([a, b, c], new Set([a]));
  assert.deepEqual(
    later.map((stream) => stream.id),
    ["b"]
  );
});

test("B307: a TorBox file the browser does not open races on with TorBox's HLS of the same file", async () => {
  const realDoc = globalThis.document;
  const realFetch = globalThis.fetch;
  globalThis.document = fakeDoc({ error: true });
  globalThis.fetch = async (url) => ({
    ok: true,
    status: 200,
    text: async () =>
      String(url).includes("master")
        ? "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nlevel.m3u8"
        : "#EXTM3U\n#EXTINF:4,\na.ts"
  });
  try {
    const stream = {
      addonName: "Torrentio",
      url: "https://torbox.example/file.mp4",
      raw: { torboxStreamMeta: { hlsUrl: "https://torbox.example/master.m3u8" } }
    };
    const won = await raceSources([stream], {}, { timeoutMs: 2000 });
    assert.equal(won.winner, stream);
    assert.equal(stream.url, "https://torbox.example/master.m3u8");
    assert.match(stream.mimeType, /mpegurl/);
    // Without TorBox's HLS the file's failure stands, as before.
    const plain = { addonName: "X", url: "https://x.example/file.mp4" };
    const lost = await raceSources([plain], {}, { timeoutMs: 2000 });
    assert.equal(lost.winner, null);
    assert.match(lost.report[0].state, /erro de vídeo/);
  } finally {
    globalThis.document = realDoc;
    globalThis.fetch = realFetch;
  }
});
