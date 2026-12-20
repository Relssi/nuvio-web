import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = {
  data: new Map(),
  getItem(key) {
    return this.data.has(key) ? this.data.get(key) : null;
  },
  setItem(key, value) {
    this.data.set(key, String(value));
  },
  removeItem(key) {
    this.data.delete(key);
  }
};

const {
  cinemaSwitchMarkup,
  isCinemaFixOn,
  isCinemaRecording,
  isCinemaSoundOn,
  screenTransform,
  setCinemaFixOn,
  setCinemaSoundOn
} = await import("./cinemaEnhance.js");

test("B318: cinema recordings are known by their names, others are not", () => {
  for (const title of [
    "Filme.2026.HDCAM.x264",
    "Filme 2026 CAM 720p",
    "Filme.2026.TS.Dublado",
    "Filme (2026) TELESYNC",
    "Filme.2026.HDTS.1080p",
    "Filme 2026 CAMRip"
  ])
    assert.equal(isCinemaRecording({ title }), true, title);
  for (const title of [
    "Filme.2026.1080p.WEB-DL",
    "Filme 2026 BluRay",
    "Camera.Obscura.2026.WEBRip",
    "Filme 2026 HDTV"
  ])
    assert.equal(isCinemaRecording({ title }), false, title);
  assert.equal(isCinemaRecording(null), false);
});

test("B318: the switch is on by default, kept, and only shown for a recording", () => {
  assert.equal(isCinemaFixOn(), true);
  const screen = { getCurrentStreamCandidate: () => ({ title: "Filme HDCAM" }) };
  const switches = (markup) =>
    [
      ...markup.matchAll(
        /data-cinema-(fix|sound)-switch role="switch" aria-checked="(true|false)"/g
      )
    ].map((m) => `${m[1]}:${m[2]}`);
  assert.match(cinemaSwitchMarkup(screen), /Melhorar imagem da gravação/);
  assert.match(cinemaSwitchMarkup(screen), /Melhorar som da gravação/);
  // B319: the picture on, the sound off until the person turns it on.
  assert.equal(isCinemaSoundOn(), false);
  assert.deepEqual(switches(cinemaSwitchMarkup(screen)), ["fix:true", "sound:false"]);
  setCinemaFixOn(false);
  setCinemaSoundOn(true);
  assert.equal(isCinemaFixOn(), false);
  assert.equal(isCinemaSoundOn(), true);
  assert.deepEqual(switches(cinemaSwitchMarkup(screen)), ["fix:false", "sound:true"]);
  setCinemaFixOn(true);
  setCinemaSoundOn(false);
  assert.equal(
    cinemaSwitchMarkup({ getCurrentStreamCandidate: () => ({ title: "Filme WEB-DL" }) }),
    ""
  );
});

test("B318: the cinema's screen is zoomed to fill the picture, centered", () => {
  // 1920x1080, the screen 1440x600 at (240, 300): zoom 1.333, moved up a little.
  assert.equal(
    screenTransform({ w: 1440, h: 600, x: 240, y: 300, width: 1920, height: 1080 }),
    "scale(1.333) translate(0.00%, -5.56%)"
  );
  // Almost the whole picture: nothing to do.
  assert.equal(screenTransform({ w: 1900, h: 1070, x: 10, y: 5, width: 1920, height: 1080 }), "");
  // Never zoomed past 1.8.
  assert.match(
    screenTransform({ w: 400, h: 200, x: 760, y: 440, width: 1920, height: 1080 }),
    /^scale\(1\.800\)/
  );
  assert.equal(screenTransform(null), "");
});
