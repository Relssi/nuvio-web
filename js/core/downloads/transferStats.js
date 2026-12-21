// Download speed over the last few seconds, and the time left at that speed.
export function createSpeedMeter({ windowMs = 6000, now = () => Date.now() } = {}) {
  let samples = [];

  const trim = (at) => {
    const from = at - windowMs;
    while (samples.length && samples[0].at < from) samples.shift();
  };

  return {
    add(bytes) {
      if (!(bytes > 0)) return;
      const at = now();
      samples.push({ at, bytes });
      trim(at);
    },
    // Bytes per second; 0 until there is at least a second of data.
    bytesPerSecond() {
      const at = now();
      trim(at);
      if (samples.length < 2) return 0;
      const span = Math.max(1000, at - samples[0].at);
      const sum = samples.reduce((total, sample) => total + sample.bytes, 0);
      return Math.round((sum * 1000) / span);
    },
    reset() {
      samples = [];
    }
  };
}

export function secondsLeft(remainingBytes, bytesPerSecond) {
  if (!(remainingBytes > 0) || !(bytesPerSecond > 0)) return null;
  return Math.ceil(remainingBytes / bytesPerSecond);
}

export function formatDuration(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return "";
  if (seconds < 60) return `${Math.max(1, seconds)} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function formatBytes(bytes) {
  if (!(bytes > 0)) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1).replace(".", ",")} MB`;
  return `${(mb / 1024).toFixed(2).replace(".", ",")} GB`;
}

export function formatSpeed(bytesPerSecond) {
  if (!(bytesPerSecond > 0)) return "";
  const mb = bytesPerSecond / (1024 * 1024);
  return mb >= 1
    ? `${mb.toFixed(1).replace(".", ",")} MB/s`
    : `${Math.round(bytesPerSecond / 1024)} KB/s`;
}
