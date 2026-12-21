// Keeps a download going with the site minimized (B328). An iPhone stops a
// page as soon as it leaves the screen, unless the page is playing sound; so,
// while something downloads, a silent sound plays in a loop. The lock screen
// then shows the download and its progress, with a pause button.
export const KEEP_ALIVE_KEY = "nuvio.downloads.background";

// A WAV file of silence: 8 kHz, 16-bit mono.
export function silentWav(seconds = 1, rate = 8000) {
  const samples = Math.max(1, Math.round(seconds * rate));
  const dataSize = samples * 2;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  const ascii = (offset, text) => {
    for (let i = 0; i < text.length; i += 1) bytes[offset + i] = text.charCodeAt(i);
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, dataSize, true);
  return bytes;
}

export function isMobileDevice(nav = globalThis.navigator) {
  const agent = String(nav?.userAgent || "");
  return (
    /iPhone|iPad|iPod|Android/i.test(agent) ||
    (/Macintosh/i.test(agent) && Number(nav?.maxTouchPoints || 0) > 1)
  );
}

export function isAppleMobile(nav = globalThis.navigator) {
  const agent = String(nav?.userAgent || "");
  return (
    /iPhone|iPad|iPod/i.test(agent) ||
    (/Macintosh/i.test(agent) && Number(nav?.maxTouchPoints || 0) > 1)
  );
}

export function createKeepAlive({
  nav = globalThis.navigator,
  storage = globalThis.localStorage,
  createAudio = () => new Audio(),
  makeUrl = (bytes) => URL.createObjectURL(new Blob([bytes], { type: "audio/wav" })),
  isOnPlayer = () => globalThis.document?.documentElement?.classList?.contains("nv-on-player")
} = {}) {
  let audio = null;
  let wanted = false;
  let shownMetadata = false;
  let handlers = { onPause: () => {}, onPlay: () => {} };

  const element = () => {
    if (audio) return audio;
    audio = createAudio();
    audio.loop = true;
    audio.preload = "auto";
    audio.setAttribute?.("playsinline", "");
    audio.src = makeUrl(silentWav());
    return audio;
  };

  const session = () => nav?.mediaSession || null;

  const bindSession = () => {
    const media = session();
    if (!media?.setActionHandler) return;
    const set = (action, run) => {
      try {
        media.setActionHandler(action, run);
      } catch (_) {}
    };
    set("pause", () => {
      audio?.pause();
      handlers.onPause();
      if (media) media.playbackState = "paused";
    });
    set("play", () => {
      void audio?.play().catch(() => {});
      handlers.onPlay();
      if (media) media.playbackState = "playing";
    });
  };

  const api = {
    // On for iPhone and iPad unless turned off; off elsewhere unless turned on.
    enabled() {
      const saved = storage?.getItem?.(KEEP_ALIVE_KEY);
      if (saved === "1") return true;
      if (saved === "0") return false;
      return isAppleMobile(nav);
    },
    setEnabled(value) {
      try {
        storage?.setItem?.(KEEP_ALIVE_KEY, value ? "1" : "0");
      } catch (_) {}
      if (!value) api.stop();
    },
    isPlaying: () => Boolean(audio && !audio.paused),

    // Must run inside a tap: a phone only lets sound start from one.
    ensure() {
      if (!api.enabled() || isOnPlayer()) return false;
      wanted = true;
      const sound = element();
      if (!sound.paused) return true;
      try {
        const started = sound.play();
        started?.catch?.(() => {});
        bindSession();
      } catch (_) {}
      return true;
    },

    stop() {
      wanted = false;
      audio?.pause?.();
      const media = session();
      if (shownMetadata && media) {
        try {
          media.metadata = null;
          media.playbackState = "none";
        } catch (_) {}
      }
      shownMetadata = false;
    },

    // The player has the sound while it is open; the download sound comes
    // back when it closes (a sound started once can start again without a tap).
    pauseForPlayer() {
      audio?.pause?.();
    },
    resumeAfterPlayer() {
      if (!wanted || !api.enabled() || !audio) return;
      void audio.play()?.catch?.(() => {});
    },

    // What the lock screen shows.
    show({ title = "", artist = "", artwork = "" } = {}, nextHandlers = null) {
      if (nextHandlers) handlers = { ...handlers, ...nextHandlers };
      const media = session();
      if (!media || !api.isPlaying() || isOnPlayer()) return;
      try {
        const Metadata = globalThis.MediaMetadata;
        media.metadata = Metadata
          ? new Metadata({
              title,
              artist,
              album: "Downloads",
              artwork: artwork ? [{ src: artwork, sizes: "512x512" }] : []
            })
          : { title, artist };
        media.playbackState = "playing";
        shownMetadata = true;
      } catch (_) {}
    }
  };
  return api;
}
