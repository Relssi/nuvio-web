// Regressoes do ciclo de reproducao do player: le os modulos reais e roda em vm, com stubs.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const REPO = new URL("../../../../", import.meta.url);
const strip = (s) =>
  s
    .replace(/^import [\s\S]*?from\s+["'][^"']+["'];\r?\n/gm, "")
    .replace(/^import\s+["'][^"']+["'];\r?\n/gm, "")
    .replace(/^export /gm, "");
const src = async (p) => strip(await readFile(new URL(p, REPO), "utf8"));
const load = async (path, factory, globals) => {
  const ctx = vm.createContext({
    console: { ...console, warn() {}, info() {} },
    setTimeout,
    clearTimeout,
    ...globals
  });
  vm.runInContext(`${await src(path)}\nglobalThis.__f = ${factory};`, ctx);
  return ctx.__f;
};
const loose = (target) =>
  new Proxy(target, {
    get: (t, p) => (p in t ? t[p] : typeof p === "string" ? () => {} : undefined)
  });
const tick = async (n = 6) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
};
const browser = { isBrowser: () => true, isWebOS: () => false, isTizen: () => false };
const P = "js/ui/screens/player/";

test("browser inicia a mídia sem aguardar a descoberta de faixas", async () => {
  const events = [];
  const make = await load(
    P + "playerScreenMethods-34-play-stream-by-url.js",
    "createPlayerScreenMethods34",
    {
      LastPlaybackStore: { remember() {} },
      startSilentAudioWatch() {},
      internals: {
        PlayerController: { video: {} },
        shouldAllowNativePlaybackDuringStartupAudioGate: () => false,
        isExpiredStreamUrl: () => false,
        Environment: browser,
        claimEngineFsPlayback: () => ""
      }
    }
  );
  const source = { id: "a", url: "https://example.test/video.mp4" };
  const screen = loose(
    Object.assign(make(), {
      params: {},
      streamCandidates: [source],
      silentAudioFallbackAttempts: new Set(),
      isActiveMountToken: () => true,
      isExternalFrameMode: () => false,
      getCurrentStreamCandidate: () => source,
      getStreamCandidateByUrl: () => source,
      shouldPreserveWebOsTrackSelections: () => false,
      getEngineFsStateForStream: () => null,
      isSameEngineFsState: () => true,
      buildPlaybackContext: () => ({}),
      fetchSkipIntervals: () => Promise.resolve(),
      loadEmbeddedSubtitleTracks: () => {
        events.push("tracks");
        return new Promise(() => {});
      },
      waitForInitialEmbeddedTrackBootstrap: () => {
        events.push("wait");
        return new Promise(() => {});
      },
      startPlayerControllerPlayback: () => {
        events.push("play");
        return Promise.resolve();
      }
    })
  );
  await screen.playStreamByUrl(source.url, { sourceCandidate: source });
  await tick();
  assert.deepEqual(events, ["play", "tracks"]);
});

test("1. fallback em andamento passa por cima da fonte escolhida pela pessoa", async () => {
  let releaseAddons;
  const started = [];
  const make = await load(
    P + "playerScreenMethods-35-play-stream-candidate.js",
    "createPlayerScreenMethods35",
    {
      PlayerController: {},
      Environment: browser,
      isFakeVideo: () => false,
      orderStreamsForAutoPlay: (s) => s,
      hideBrokenStreams: (s) => s,
      markBrokenStream() {},
      loadSeriesChoice: () => null,
      orderForSeries: (s) => s,
      playSettings: () => ({ streamAutoPlayFallbackMaxSources: 3 }),
      canResolveMediaServerStream: () => false,
      stopDubAudio() {},
      StreamLinkCacheStore: { remove() {} },
      isSourceFallbackActive: () => true,
      sourceFallbackKey: (c) => c.url,
      nextSourceFallbackCandidate: ({ streams, triedKeys }) =>
        streams.find((s) => !triedKeys.has(s.url) && s.auto) || null,
      internals: loose({
        streamRepository: { setLocalPluginSearchPaused() {} },
        streamDirectPlaybackUrl: (c) => c.url || "",
        mergeStreamItems: (a, b) => [...a],
        t: (k, a, f) => f,
        addonRepository: { getInstalledAddons: () => new Promise((r) => (releaseAddons = r)) },
        DirectDebridResolver: { canResolveStream: () => false },
        TorrentSettingsStore: { get: () => ({}) },
        PlayerSettingsStore: { get: () => ({}) }
      })
    }
  );
  const A = { id: "a", url: "https://x/auto-quebrada.mp4" };
  const B = { id: "b", url: "https://x/auto-proxima.mp4", auto: true };
  const C = { id: "c", url: "https://x/escolhida-pela-pessoa.mp4" };
  let current = A;
  const screen = Object.assign(Object.create(make()), {
    params: {},
    playerMountToken: 1,
    playerRouteActive: true,
    completedSourceRequestKey: "k",
    getSourceRequestKey: () => "k",
    sourceFallbackAttempts: 0,
    autoSelectedSourceKey: A.url,
    streamCandidates: [A, B, C],
    getCurrentStreamCandidate: () => current,
    isActiveMountToken: (t) => t == null || t === 1,
    rememberSelectedStreamPreference() {},
    playStreamByUrl: async (url) => {
      started.push(url);
      current = screen.streamCandidates.find((s) => s.url === url);
    },
    showStartupError() {}
  });

  assert.equal(screen.tryFallbackToNextSourceAfterError("falhou"), true);
  // A pessoa abre Fontes (tecla C) e escolhe C enquanto o fallback espera.
  screen.rearmSourceFallback(C); // mesmo passo de playerScreenMethods-64:137
  await screen.playStreamCandidate(C, {});
  screen.hasPresentedPlaybackFrame = true; // C ja esta tocando
  releaseAddons([]);
  await tick();
  assert.deepEqual(started, [C.url], "o fallback nao podia trocar a fonte escolhida");
});

async function midPlaybackErrorScreen(mark) {
  const video = {
    error: { code: 2 },
    paused: true,
    play: () =>
      Promise.reject(
        Object.assign(new Error("no supported source"), { name: "NotSupportedError" })
      ),
    pause() {}
  };
  const ctrlFactory = await load(
    "js/core/player/playerControllerMethods-19-pause.js",
    "createPlayerControllerMethods19",
    {
      internals: {}
    }
  );
  const PC = Object.assign(ctrlFactory(), {
    video,
    playbackSessionActive: true,
    isPlaying: true,
    playRequestToken: 1,
    flushCurrentProgress() {},
    cancelProgressSyncAfterSeek() {},
    startProgressSaving() {},
    stopProgressSaving() {},
    syncPlaybackKeepAwake() {},
    isUsingAvPlay: () => false,
    setWebOsExactSeekPaused: () => false,
    isExpectedPlayInterruption: (e) => e.name === "AbortError",
    getLastPlaybackErrorCode: () => 0
  });
  const mk = await load(P + "playerVideoEventHandlers.js", "createPlayerVideoEventHandlers", {
    internals: {
      PlayerController: PC,
      isExpiredStreamUrl: () => false,
      isTerminalHlsHttpStatus: () => false,
      logEngineFsDebug() {},
      claimEngineFsPlayback() {}
    }
  });
  const stream = {
    id: "s1",
    addonName: "TorBox",
    infoHash: "a".repeat(40),
    fileIdx: 0,
    url: "https://x/filme.mp4"
  };
  const calls = [];
  const screen = loose({
    hasPresentedPlaybackFrame: true,
    currentEngineFsStream: null,
    pendingPlaybackRestore: null,
    paused: false,
    activePlaybackUrl: stream.url,
    playerMountToken: 1,
    lastPlaybackErrorAt: 0,
    startupErrorMessage: "",
    sourcesPanelVisible: false,
    sourcesError: "",
    isStartupErrorVisible: () => false,
    getStreamCandidateByUrl: () => stream,
    getCurrentStreamCandidate: () => stream,
    getPlaybackEventErrorDetail: () => "",
    tryServerPlaybackFallback: () => false,
    markPlaybackSourceFailed: () => mark(stream),
    mediaErrorMessage: () => "Network error",
    formatPlaybackErrorForSources: (m) => m,
    playStreamByUrl: () => calls.push("playStreamByUrl"),
    showStartupError: () => calls.push("showStartupError"),
    openSourcesPanel: () => calls.push("openSourcesPanel")
  });
  const { onError } = mk.call(screen, video, () => false);
  await onError({ type: "error" });
  return { screen, PC, calls, video, stream };
}

test("2. erro de rede no meio do filme: nenhum aviso, nenhuma retentativa, Play nao faz nada", async () => {
  const { screen, PC, calls } = await midPlaybackErrorScreen(() => {});
  assert.equal(screen.paused, true);
  const make32 = await load(
    P + "playerScreenMethods-32-update-ui-tick.js",
    "createPlayerScreenMethods32",
    {
      internals: loose({ PlayerController: PC }),
      Environment: browser
    }
  );
  const m = make32();
  Object.assign(screen, {
    togglePauseLocally: m.togglePauseLocally,
    getPlaybackControlPaused() {
      return this.paused;
    }
  });
  screen.togglePauseLocally();
  await tick();
  assert.ok(
    calls.includes("playStreamByUrl") ||
      calls.includes("showStartupError") ||
      calls.includes("openSourcesPanel"),
    "Play num video com MediaError tinha que recarregar a fonte ou mostrar o problema"
  );
});

test("3. queda de rede no meio do filme esconde a fonte boa por 3 dias", async () => {
  const data = new Map();
  globalThis.localStorage = {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k)
  };
  const store = await import("../../../core/streams/brokenStreamStore.js");
  const { stream } = await midPlaybackErrorScreen((s) => store.markBrokenStream(s));
  const outra = { addonName: "X", infoHash: "b".repeat(40), fileIdx: 0 };
  const visiveis = store.hideBrokenStreams([stream, outra]);
  assert.ok(
    visiveis.includes(stream),
    "um MEDIA_ERR_NETWORK depois de o filme tocar nao prova fonte quebrada"
  );
});

test("4. travada de 9s: UI diz pausado + painel de fontes, mas o video nunca foi pausado", async () => {
  const calls = [];
  const PC = {
    playbackEngine: "native-file",
    getPlaybackReadyState: () => 2,
    getAlternativePlaybackEngine: () => null,
    getLastPlaybackErrorCode: () => 0,
    video: { networkState: 2, paused: false, pause: () => calls.push("video.pause") },
    pause: () => calls.push("PlayerController.pause")
  };
  const make = await load(
    P + "playerScreenMethods-38-schedule-playback-stall-guard.js",
    "createPlayerScreenMethods38",
    {
      internals: {
        PlayerController: PC,
        isRecoverableHlsFragmentTimeout: () => false,
        isExpiredStreamUrl: () => false,
        isTerminalHlsHttpStatus: () => false,
        Environment: browser,
        logEngineFsDebug() {},
        t: (k, a, f) => f
      },
      logProblem() {},
      setProblemTitle() {}
    }
  );
  const screen = loose(
    Object.assign(make(), {
      hasPresentedPlaybackFrame: true,
      bufferingActive: true,
      loadingVisible: false,
      paused: false,
      playerMountToken: 1,
      activePlaybackUrl: "https://x/filme.mp4",
      currentEngineFsStream: null,
      streamCandidates: [{}, {}],
      isExternalFrameMode: () => false,
      isPlaybackEngineValidated: () => false,
      clearPlaybackStallGuard() {},
      tryServerPlaybackFallback: () => false,
      mediaErrorMessage: () => "Playback error",
      formatPlaybackErrorForSources: (m) => m,
      openSourcesPanel() {
        this.sourcesPanelVisible = true;
        calls.push("openSourcesPanel");
      }
    })
  );
  screen.schedulePlaybackStallGuard({ timeoutMs: 20 });
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(screen.paused, true);
  assert.ok(
    calls.includes("PlayerController.pause") || calls.includes("video.pause"),
    "se a tela declara pausado, o video tem que estar pausado (senao o som volta atras do painel)"
  );
});

test("5. duas trocas em menos de 900ms: a antiga inicia a URL nova com headers/fonte antigos", async () => {
  const starts = [];
  const make = await load(
    P + "playerScreenMethods-34-play-stream-by-url.js",
    "createPlayerScreenMethods34",
    {
      LastPlaybackStore: { remember() {} },
      startSilentAudioWatch() {},
      internals: {
        PlayerController: { video: {} },
        shouldAllowNativePlaybackDuringStartupAudioGate: () => false,
        isExpiredStreamUrl: () => false,
        Environment: { ...browser, isBrowser: () => false, isTizen: () => true },
        claimEngineFsPlayback: () => ""
      }
    }
  );
  const waits = [];
  const A = { id: "a", url: "https://a.example/v.mkv", headers: { Referer: "https://a.example/" } };
  const B = { id: "b", url: "https://b.example/v.mp4", headers: { Referer: "https://b.example/" } };
  const screen = loose(
    Object.assign(make(), {
      params: {},
      streamCandidates: [A, B],
      silentAudioFallbackAttempts: new Set(),
      isActiveMountToken: () => true,
      isExternalFrameMode: () => false,
      getCurrentStreamCandidate: () => A,
      getStreamCandidateByUrl: (u) => [A, B].find((s) => s.url === u),
      shouldPreserveWebOsTrackSelections: () => false,
      getEngineFsStateForStream: () => null,
      isSameEngineFsState: () => true,
      buildPlaybackContext: (c) => ({ requestHeaders: c.headers }),
      loadEmbeddedSubtitleTracks: () => Promise.resolve(),
      waitForInitialEmbeddedTrackBootstrap: () => new Promise((r) => waits.push(r)),
      fetchSkipIntervals: () => Promise.resolve(),
      startPlayerControllerPlayback: (url, ctx, opts) => {
        starts.push({ url, referer: ctx.requestHeaders.Referer, fonte: opts.sourceCandidate.id });
        return Promise.resolve();
      }
    })
  );
  const pa = screen.playStreamByUrl(A.url, { sourceCandidate: A }); // MKV: sonda demora
  await tick();
  const pb = screen.playStreamByUrl(B.url, { sourceCandidate: B }); // MP4: sonda volta na hora
  await tick();
  assert.equal(waits.length, 2);
  waits[1]();
  await pb;
  waits[0]();
  await pa;
  assert.deepEqual(starts, [{ url: B.url, referer: "https://b.example/", fonte: "b" }]);
});

test("6. refresh de link expirado em andamento passa por cima da fonte escolhida pela pessoa", async () => {
  let release;
  const started = [];
  const old = { id: "a", url: "https://x/velho.mp4" };
  const fresh = { id: "a2", url: "https://x/novo.mp4" };
  const C = { id: "c", url: "https://x/escolhida.mp4" };
  const make = await load(
    P + "playerScreenMethods-35-play-stream-candidate.js",
    "createPlayerScreenMethods35",
    {
      PlayerController: {},
      Environment: browser,
      canResolveMediaServerStream: () => false,
      stopDubAudio() {},
      StreamLinkCacheStore: { remove() {} },
      hasLikelyExpiringPlaybackCredentials: () => true,
      findSourceRefreshCandidate: () => fresh,
      sourceFallbackKey: (c) => c.url,
      internals: loose({
        streamRepository: {
          setLocalPluginSearchPaused() {},
          getStreamsFromAllAddons: () => new Promise((r) => (release = r))
        },
        normalizeItemType: (x) => x,
        flattenStreamGroups: () => [fresh],
        streamDirectPlaybackUrl: (c) => c.url || "",
        mergeStreamItems: (a) => [...a],
        DirectDebridResolver: { canResolveStream: () => false }
      })
    }
  );
  let current = old;
  const screen = Object.assign(Object.create(make()), {
    params: { videoId: "tt1", streamRouteParams: {} },
    playerMountToken: 1,
    streamCandidates: [old, C],
    getCurrentStreamCandidate: () => current,
    isActiveMountToken: (t) => t == null || t === 1,
    rememberSelectedStreamPreference() {},
    playStreamByUrl: async (url) => {
      started.push(url);
      current = screen.streamCandidates.find((s) => s.url === url) || current;
    },
    showStartupError() {}
  });
  const realSetTimeout = setTimeout;
  assert.equal(screen.tryRefreshExpiredLinkAfterError("expirou"), true);
  await screen.playStreamCandidate(C, {});
  screen.hasPresentedPlaybackFrame = true;
  release({});
  await tick();
  assert.deepEqual(started, [C.url]);
});

test("7. hls.js: recuperacao saudavel cancela reinicio de rede e devolve a recuperacao de midia", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000000 });
  const handlers = {};
  let recoveries = 0;
  let restarts = 0;
  const hls = {
    on: (e, fn) => (handlers[e] = fn),
    recoverMediaError: () => (recoveries += 1),
    stopLoad() {},
    startLoad: () => (restarts += 1)
  };
  const Events = new Proxy({}, { get: (_, p) => p });
  const make = await load(
    "js/core/player/playerControllerMethods-13-resolve-remote-media-source-type.js",
    "createPlayerControllerMethods13",
    {
      Date,
      createStreamRedirectReporter: () => () => {},
      internals: {
        isTerminalHlsHttpStatus: () => false,
        hlsJsEngine: {
          getConstructor: () => ({
            Events,
            ErrorTypes: { MEDIA_ERROR: "media", NETWORK_ERROR: "net" }
          }),
          create: () => hls
        }
      }
    }
  );
  const errors = [];
  const pc = Object.assign(make(), {
    video: {},
    canUseHlsJs: () => true,
    isPlaybackRequestActive: () => true,
    teardownHlsInstance() {},
    teardownDashInstance() {},
    buildHlsConfig: () => ({}),
    captureHlsErrorDiagnostic() {},
    emitVideoEvent: (name) => errors.push(name)
  });
  try {
    pc.playWithHlsJs("https://x/a.m3u8");
  } catch (_) {
    // Stubs may not cover the attach step; the handlers are registered before it.
  }
  const networkFail = () => handlers.ERROR(null, { fatal: true, type: "net" });
  networkFail();
  networkFail();
  handlers.FRAG_BUFFERED();
  t.mock.timers.tick(1500);
  assert.equal(restarts, 0, "um fragmento recuperado cancela o reinício já agendado");
  networkFail();
  networkFail();
  t.mock.timers.tick(1500);
  assert.equal(restarts, 1, "erros repetidos agendam somente um reinício");
  handlers.FRAG_BUFFERED();
  const fail = () => handlers.ERROR(null, { fatal: true, type: "media" });
  fail();
  assert.equal(recoveries, 1);
  t.mock.timers.tick(5000);
  handlers.FRAG_BUFFERED();
  t.mock.timers.tick(90 * 60 * 1000);
  handlers.FRAG_BUFFERED();
  fail();
  assert.equal(recoveries, 2);
  assert.deepEqual(errors, []);
  t.mock.timers.tick(5000);
  handlers.FRAG_BUFFERED();
  fail();
  assert.deepEqual(errors, ["error"], "dois erros seguidos continuam fatais");
});

test("8. video falso e gravado como quebrado sem segunda chance", async () => {
  const marks = [];
  const problems = [];
  let cleared = false;
  const candidate = { id: "f", url: "https://x/fake.mp4" };
  const make = await load(
    P + "playerScreenMethods-35-play-stream-candidate.js",
    "createPlayerScreenMethods35",
    {
      PlayerController: {},
      Environment: browser,
      isFakeVideo: () => true,
      logProblem: (...args) => problems.push(args),
      describePlayingSource: () => "AIOStreams",
      StreamLinkCacheStore: {
        remove: () => {
          cleared = true;
        }
      },
      markBrokenStream: (stream, options) =>
        marks.push({ id: stream.id, sure: options?.sure === true }),
      sourceFallbackKey: (c) => c.url,
      internals: loose({})
    }
  );
  const screen = Object.assign(Object.create(make()), {
    params: {},
    activePlaybackUrl: candidate.url,
    getCurrentStreamCandidate: () => candidate,
    showStartupError() {}
  });
  assert.equal(screen.rejectFakeVideo(30), true);
  assert.deepEqual(marks.at(-1), { id: "f", sure: true });
  assert.match(problems[0][1], /30s · AIOStreams/);
  assert.equal(cleared, true);
});
