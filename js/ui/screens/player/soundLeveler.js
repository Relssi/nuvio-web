// Volume leveling (website): quiet speech comes up, loud scenes come down.
// Every sound that goes through the audio engine ends in one "bus"; with a
// level chosen the bus runs through a voice boost and a compressor.
export const SOUND_LEVELS = [
  { id: "off", label: "Normal" },
  { id: "soft", label: "Nivelado" },
  { id: "strong", label: "Noite" }
];

// threshold/ratio: how hard loud parts are held back. voice/bass: dB.
// trim: final gain, set from measurements in the browser.
export const LEVEL_SETTINGS = {
  // B324: "Nivelado" was too gentle, speech stayed below explosions. It now
  // holds loud parts much harder, lifts the voice and brings speech back up;
  // a limiter at the end catches the start of a blast the compressor misses.
  soft: { threshold: -36, knee: 6, ratio: 10, release: 0.25, voice: 5, bass: -5, trim: 2 },
  strong: { threshold: -46, knee: 4, ratio: 20, release: 0.3, voice: 7, bass: -8, trim: 2.6 }
};

const STORE_KEY = "nuvioSoundLevel";
let bus = null;

export function getSoundLevel() {
  try {
    const stored = globalThis.localStorage?.getItem(STORE_KEY);
    return LEVEL_SETTINGS[stored] ? stored : "off";
  } catch (_) {
    return "off";
  }
}

export function setSoundLevel(level) {
  try {
    globalThis.localStorage?.setItem(STORE_KEY, level);
  } catch (_) {
    // Private mode: kept only until the page is closed.
  }
  wire(level);
}

// The compressor must see the sound as it is in the film, not as quiet as the
// volume slider left it: undo the slider before it, apply it again after.
export function followVolume(media) {
  if (!bus?.chain || !media?.addEventListener) return;
  const update = () => {
    const volume = Math.max(0.05, Math.min(1, Number(media.volume ?? 1)));
    bus.chain.pre.gain.value = 1 / volume;
    bus.chain.post.gain.value = volume;
  };
  if (bus.media !== media) {
    bus.media?.removeEventListener?.("volumechange", bus.update);
    media.addEventListener("volumechange", update);
    bus.media = media;
    bus.update = update;
  }
  update();
}

function buildChain(context) {
  if (!context.createDynamicsCompressor || !context.createBiquadFilter) return null;
  const chain = {
    pre: context.createGain(),
    bass: context.createBiquadFilter(),
    voice: context.createBiquadFilter(),
    compressor: context.createDynamicsCompressor(),
    post: context.createGain(),
    trim: context.createGain(),
    limiter: context.createDynamicsCompressor()
  };
  chain.limiter.threshold.value = -4;
  chain.limiter.knee.value = 0;
  chain.limiter.ratio.value = 20;
  chain.limiter.attack.value = 0.001;
  chain.limiter.release.value = 0.12;
  chain.bass.type = "lowshelf";
  chain.bass.frequency.value = 160;
  chain.voice.type = "peaking";
  chain.voice.frequency.value = 2200;
  chain.voice.Q.value = 0.8;
  chain.pre.connect(chain.bass);
  chain.bass.connect(chain.voice);
  chain.voice.connect(chain.compressor);
  chain.compressor.connect(chain.trim);
  chain.trim.connect(chain.limiter);
  chain.limiter.connect(chain.post);
  chain.post.connect(context.destination);
  return chain;
}

function wire(level) {
  if (!bus) return;
  const settings = LEVEL_SETTINGS[level];
  try {
    bus.input.disconnect();
  } catch (_) {
    // Not connected yet.
  }
  if (!settings || !bus.chain) {
    bus.input.connect(bus.context.destination);
    return;
  }
  const { compressor, bass, voice, trim } = bus.chain;
  compressor.threshold.value = settings.threshold;
  compressor.knee.value = settings.knee;
  compressor.ratio.value = settings.ratio;
  compressor.attack.value = 0.003;
  compressor.release.value = settings.release;
  bass.gain.value = settings.bass;
  voice.gain.value = settings.voice;
  trim.gain.value = settings.trim;
  bus.input.connect(bus.chain.pre);
}

// Where every sound of the page must be connected instead of the speakers.
export function soundOutput(context) {
  if (!context.createGain) return context.destination;
  if (bus?.context !== context) {
    bus = { context, input: context.createGain(), chain: buildChain(context) };
    wire(getSoundLevel());
  }
  return bus.input;
}
