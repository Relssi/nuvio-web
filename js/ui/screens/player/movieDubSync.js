import { DubAudioSync, DubDurationMismatch, canAutoSyncDub, hasNoSound } from "./dubAudioSync.js";
import { pickTorboxAudioIndex } from "../../../core/debrid/torboxAudioChoice.js";
import { COMMON_SPEED_RATIOS } from "./dubOffsetEstimator.js";

export function canSyncMovieDub(video) {
  return Boolean(video && typeof video.captureStream === "function" && canAutoSyncDub(video));
}

export function durationCompatibility(picture, voice) {
  const a = Number(picture),
    b = Number(voice);
  if (!(a > 0) || !(b > 0) || !Number.isFinite(a) || !Number.isFinite(b))
    return { compatible: true, known: false };
  const best = COMMON_SPEED_RATIOS.map((ratio) => ({
    ratio,
    difference: Math.abs(b / ratio - a)
  })).sort((left, right) => left.difference - right.difference)[0];
  const tolerance = Math.min(180, Math.max(5, a * 0.03));
  return { compatible: best.difference <= tolerance, known: true, ...best, tolerance };
}

export function planMovieAudioCorrection(drift, factor = 1, elapsedMs = Infinity, nudging = false) {
  const size = Math.abs(drift);
  if (size > 1) return { action: "jump" };
  if (elapsedMs < 900) return { action: "none" };
  if (size < 0.025 || (!nudging && size < 0.065))
    return Math.abs(factor - 1) > 0.0005
      ? { action: "rate", factor: 1, nudging: false }
      : { action: "none" };
  const next = 1 + Math.max(-0.03, Math.min(0.03, drift * 0.3));
  return Math.abs(next - factor) > 0.0025
    ? { action: "rate", factor: next, nudging: true }
    : { action: "none" };
}

export function choosePortugueseTrack(tracks = []) {
  const descriptions = tracks.map((track) => ({
    language: track.lang || track.language || "",
    title: track.name || track.label || track.title || ""
  }));
  const eligible = descriptions
    .map((track, index) => ({ track, index }))
    .filter(
      ({ track }) =>
        !/\b(pt[-_]pt|portugal|europeu|european)\b/i.test(`${track.language} ${track.title}`)
    );
  const chosen = pickTorboxAudioIndex(
    eligible.map(({ track }) => track),
    ["pt-br"]
  );
  if (chosen >= 0) return { index: eligible[chosen].index, explicit: true };
  const explicitlyForeign =
    descriptions.length > 0 &&
    descriptions.every(
      (track) =>
        /^[a-z]{2,3}(?:[-_][a-z]{2})?$/i.test(track.language) &&
        !/^(und|unk|mis|mul)$/i.test(track.language)
    );
  return { index: -1, explicit: explicitlyForeign };
}

// The tested movie synchronization keeps the picture as the master clock.
// Only the donor audio moves.
export class MovieDubSync extends DubAudioSync {
  async setupGraph() {
    if (!durationCompatibility(this.main.duration, this.dub.duration).compatible) {
      throw new Error("Duração incompatível");
    }
    const hlsTracks = this.hls?.audioTracks || [];
    const nativeTracks = Array.from(this.dub.audioTracks || []);
    const tracks = hlsTracks.length ? hlsTracks : nativeTracks;
    const choice = choosePortugueseTrack(tracks);
    if (choice.index < 0 && choice.explicit)
      throw new Error("Nenhuma faixa PT-BR informada nesta fonte");
    if (choice.index >= 0) {
      if (hlsTracks.length && this.hls.audioTrack !== choice.index) {
        const hls = this.hls;
        const event = globalThis.Hls.Events.AUDIO_TRACK_SWITCHED;
        await new Promise((resolve, reject) => {
          const finish = (error) => {
            clearTimeout(timer);
            hls.off(event, switched);
            error ? reject(error) : resolve();
          };
          const switched = (_, data) => {
            if (data.id === choice.index) finish();
          };
          const timer = setTimeout(() => finish(new Error("A faixa PT-BR não carregou")), 10000);
          hls.on(event, switched);
          hls.audioTrack = choice.index;
        });
      } else if (!hlsTracks.length) {
        nativeTracks.forEach((track, index) => {
          track.enabled = index === choice.index;
        });
      }
    }
    await super.setupGraph();
    if (!this.graph) throw new Error("O navegador não permite analisar o áudio desta fonte");
  }

  setPictureFactor() {
    this.pictureFactor = 1;
  }

  jumpDubTo(target) {
    const lastMain = this.mainSamples.at(-1)?.t;
    const lastDub = this.dubSamples.at(-1)?.t;
    // A seek or an edition change creates a discontinuity. Sampling across
    // it would compare unrelated scenes (or even out-of-order timestamps).
    if (
      (Number.isFinite(lastMain) && Math.abs(this.main.currentTime - lastMain) > 1) ||
      (Number.isFinite(lastDub) && Math.abs(target - lastDub) > 1)
    ) {
      this.mainSamples = [];
      this.dubSamples = [];
      this.pendingEstimate = null;
      this.lastEstimateAt = 0;
    }
    this.setHeard(false);
    this.audioCorrection = 1;
    super.jumpDubTo(target);
  }

  seekPicture() {
    this.jumpDubTo(this.main.currentTime * this.ratio + this.offset);
  }

  realign(ratio, offset) {
    this.ratio = ratio;
    this.offset = offset;
    const target = this.main.currentTime * this.ratio + this.offset;
    if (Math.abs(this.dub.currentTime - target) >= 0.06) this.jumpDubTo(target);
    this.setStatus(this.autoOffset ? "synced" : "manual");
    if (this.autoStatus === "manual") this.setHeard(false);
  }

  nudgeOffset(seconds) {
    this.autoOffset = false;
    this.serverSearch = null;
    this.realign(this.ratio, Math.round((this.offset + Number(seconds)) * 100) / 100);
    return this.offset;
  }

  tick() {
    const { main, dub, graph } = this;
    if (!this.active || !main || !dub || !graph) return;
    const now = Date.now();
    const target = main.currentTime * this.ratio + this.offset;
    if (graph.context.state !== "running") {
      this.setHeard(false);
      if (this.autoStatus !== "tap") {
        this.statusBeforeTap = this.autoStatus;
        this.setStatus("tap");
      }
      void graph.context.resume?.().catch(() => {});
      return;
    }
    if (this.autoStatus === "tap" && !this.dubBlocked)
      this.setStatus(this.statusBeforeTap || "listening");
    if (main.paused || main.seeking || main.readyState < 3 || target < 0) {
      if (!dub.paused) dub.pause();
      if (this.heard) this.setHeard(false);
      this.starvedSince = null;
      return;
    }
    if (Number.isFinite(dub.duration) && target >= dub.duration - 0.25) {
      if (!dub.paused) dub.pause();
      if (this.heard) this.setHeard(false);
      if (main.duration - main.currentTime > 2 && this.autoStatus !== "unsure")
        this.setStatus("unsure");
      return;
    }
    if (dub.paused) this.playDub();
    if (dub.readyState < 3 || dub.seeking || this.dubBlocked || dub.paused) {
      if (this.heard) this.setHeard(false);
      this.starvedSince ??= now;
      if (!this.dubBlocked && now - this.starvedSince > 20000 && this.autoStatus !== "unsure")
        this.setStatus("unsure");
      return;
    }
    this.starvedSince = null;
    if (hasNoSound(dub)) {
      this.silentSince ??= now;
      if (now - this.silentSince > 4000) {
        this.setHeard(false);
        this.setStatus("unsure");
        return;
      }
    } else this.silentSince = null;
    if (now < this.settleUntil) return;
    const drift = dub.currentTime - target;
    this.smoothDrift = this.smoothDrift == null ? drift : this.smoothDrift * 0.7 + drift * 0.3;
    this.logDriftSample(this.smoothDrift);
    if (Math.abs(drift) > 1) {
      this.jumpDubTo(target);
      return;
    }
    if (this.heard && Math.abs(drift) > 0.25) this.setHeard(false);
    const plan = planMovieAudioCorrection(
      this.smoothDrift,
      this.audioCorrection || 1,
      now - this.lastRateChangeAt,
      this.nudging
    );
    if (plan.action === "jump") {
      this.jumpDubTo(target);
      return;
    }
    if (plan.action === "rate") {
      this.audioCorrection = plan.factor;
      this.nudging = plan.nudging;
      this.lastRateChangeAt = now;
      this.rateChanges += 1;
    }
    const audioSpeed = (this.userRate * this.ratio) / (this.audioCorrection || 1);
    if (Math.abs(dub.playbackRate - audioSpeed) > 0.004) dub.playbackRate = audioSpeed;
    if (!this.heard && ["synced", "manual"].includes(this.autoStatus) && Math.abs(drift) < 0.1)
      this.setHeard(true);
  }
}
