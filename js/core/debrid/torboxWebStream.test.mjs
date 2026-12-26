import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = {
  getItem: () => null,
  setItem() {},
  removeItem() {}
};

const { DebridApi } = await import("../../data/remote/api/debridApi.js");
const { DebridSettingsStore } = await import("../../data/local/debridSettingsStore.js");
const {
  DirectDebridResolver,
  hasUnplayableAudio,
  requestTorboxWebStream,
  resetTorboxWebStreamAvailability,
  torboxStreamMetaFor
} = await import("./directDebridResolver.js");

function fakeCreateStream(response) {
  const calls = [];
  DebridApi.torboxCreateStream = async (apiKey, options) => {
    calls.push({ apiKey, ...options });
    return response;
  };
  return calls;
}

test("uses the TorBox HLS stream when the file needs converting", async () => {
  resetTorboxWebStreamAvailability();
  const calls = fakeCreateStream({
    ok: true,
    status: 200,
    data: {
      success: true,
      data: { hls_url: "https://cdn.example/hls/abc", needs_transcoding: true }
    }
  });
  const url = await requestTorboxWebStream("key", 12, 3, { enabled: true });
  assert.equal(url, "https://cdn.example/hls/abc");
  assert.deepEqual(calls, [{ apiKey: "key", id: 12, fileId: 3 }]);
});

test("keeps the direct link when TorBox says the file already plays", async () => {
  resetTorboxWebStreamAvailability();
  fakeCreateStream({
    ok: true,
    status: 200,
    data: { data: { hls_url: "https://cdn.example/x", needs_transcoding: false } }
  });
  assert.equal(await requestTorboxWebStream("key", 12, 3, { enabled: true }), null);
});

test("stops asking after TorBox refuses the plan (not Pro)", async () => {
  resetTorboxWebStreamAvailability();
  const calls = fakeCreateStream({
    ok: false,
    status: 403,
    data: { success: false, error: "PLAN_RESTRICTED_FEATURE" }
  });
  assert.equal(await requestTorboxWebStream("key", 1, 1, { enabled: true }), null);
  assert.equal(await requestTorboxWebStream("key", 2, 2, { enabled: true }), null);
  assert.equal(calls.length, 1);
});

test("TV apps (not a browser) never ask for the converted stream", async () => {
  resetTorboxWebStreamAvailability();
  const calls = fakeCreateStream({
    ok: true,
    status: 200,
    data: { data: { hls_url: "https://cdn.example/x" } }
  });
  assert.equal(await requestTorboxWebStream("key", 1, 1, { enabled: false }), null);
  assert.equal(calls.length, 0);
});

test("asks TorBox for the Portuguese track when it is not the first one", async () => {
  resetTorboxWebStreamAvailability();
  const calls = [];
  DebridApi.torboxCreateStream = async (apiKey, options) => {
    calls.push(options);
    const index = options.audioIndex ?? 0;
    return {
      ok: true,
      status: 200,
      data: {
        data: {
          hls_url: `https://cdn.example/hls/audio-${index}`,
          needs_transcoding: true,
          metadata: {
            audios: [
              { index: 1, language: "eng", language_full: "English" },
              {
                index: 2,
                language: "por",
                language_full: "Portuguese",
                title: "Português (Brasil)"
              }
            ]
          }
        }
      }
    };
  };
  const url = await requestTorboxWebStream("key", 7, 1, { enabled: true, audioTargets: ["pt-br"] });
  assert.equal(url, "https://cdn.example/hls/audio-1");
  assert.equal(calls.length, 2);
  assert.equal(calls[1].audioIndex, 1);
});

test("converts anyway when TorBox says it plays but the sound is DTS", async () => {
  resetTorboxWebStreamAvailability();
  fakeCreateStream({
    ok: true,
    status: 200,
    data: {
      data: {
        hls_url: "https://cdn.example/x",
        needs_transcoding: false,
        metadata: { audios: [{ codec: "dts", language: "eng" }] }
      }
    }
  });
  assert.equal(
    await requestTorboxWebStream("key", 12, 3, { enabled: true }),
    "https://cdn.example/x"
  );
});

test("Dolby is converted only where the browser cannot play it, never on a TV", () => {
  const none = () => false;
  assert.equal(hasUnplayableAudio({ codec: "eac3" }, none, false), true);
  assert.equal(
    hasUnplayableAudio({ codec: "eac3" }, () => true, false),
    false
  );
  assert.equal(hasUnplayableAudio({ codec: "ac3" }, none, false), true);
  assert.equal(hasUnplayableAudio({ codec: "eac3" }, none, true), false);
  assert.equal(hasUnplayableAudio({ codec: "aac" }, none, false), false);
  assert.equal(
    hasUnplayableAudio(undefined, () => false),
    false
  );
});

test("tries once more when TorBox fails to answer", async () => {
  resetTorboxWebStreamAvailability();
  let calls = 0;
  DebridApi.torboxCreateStream = async () => {
    calls += 1;
    return calls === 1
      ? { ok: false, status: 500, data: {} }
      : { ok: true, status: 200, data: { data: { hls_url: "https://cdn.example/y" } } };
  };
  assert.equal(
    await requestTorboxWebStream("key", 4, 4, { enabled: true }),
    "https://cdn.example/y"
  );
  assert.equal(calls, 2);
});

test("B307: a file kept direct still carries TorBox's HLS, for when the browser does not open it", async () => {
  resetTorboxWebStreamAvailability();
  fakeCreateStream({
    ok: true,
    status: 200,
    data: { data: { hls_url: "https://cdn.example/4k", needs_transcoding: false } }
  });
  assert.equal(await requestTorboxWebStream("key", 21, 5, { enabled: true }), null);
  assert.equal(torboxStreamMetaFor(21, 5).hlsUrl, "https://cdn.example/4k");
  fakeCreateStream({
    ok: true,
    status: 200,
    data: { data: { hls_url: "https://cdn.example/conv", needs_transcoding: true } }
  });
  assert.equal(
    await requestTorboxWebStream("key", 22, 5, { enabled: true }),
    "https://cdn.example/conv"
  );
  assert.equal(torboxStreamMetaFor(22, 5).hlsUrl, undefined);
});

test("B307: on iPhone an MKV file is always played from TorBox's HLS", async () => {
  const real = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    value: {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      language: "pt-BR"
    },
    configurable: true
  });
  try {
    resetTorboxWebStreamAvailability();
    fakeCreateStream({
      ok: true,
      status: 200,
      data: { data: { hls_url: "https://cdn.example/mkv", needs_transcoding: false } }
    });
    assert.equal(
      await requestTorboxWebStream("key", 23, 1, { enabled: true, fileName: "Filme.2160p.mkv" }),
      "https://cdn.example/mkv"
    );
    assert.equal(
      await requestTorboxWebStream("key", 24, 1, { enabled: true, fileName: "Filme.2160p.mp4" }),
      null
    );
  } finally {
    if (real) Object.defineProperty(globalThis, "navigator", real);
    else delete globalThis.navigator;
  }
});

test("B307: the voices measured together ask TorBox once for the same file's link", async () => {
  const realGet = DebridSettingsStore.get;
  const realLink = DebridApi.torboxRequestDownloadLink;
  let asked = 0;
  DebridSettingsStore.get = () => ({ enabled: true, torboxApiKey: "key" });
  DebridApi.torboxRequestDownloadLink = async () => {
    asked += 1;
    await new Promise((done) => setTimeout(done, 5));
    return { ok: true, status: 200, data: { data: "https://file.example/movie.mkv" } };
  };
  try {
    const links = await Promise.all(
      [1, 2, 3, 4].map(() => DirectDebridResolver.torboxFileLink({ torrentId: 31, fileId: 2 }))
    );
    assert.deepEqual(links, Array(4).fill("https://file.example/movie.mkv"));
    assert.equal(asked, 1);
  } finally {
    DebridSettingsStore.get = realGet;
    DebridApi.torboxRequestDownloadLink = realLink;
  }
});
