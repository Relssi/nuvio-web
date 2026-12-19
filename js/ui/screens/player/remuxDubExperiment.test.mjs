import test from "node:test";
import assert from "node:assert/strict";
import {
  REMUX_DUB_EXPERIMENT,
  endRemuxDub,
  isAppleMobileDevice,
  remuxExperimentApplies
} from "./remuxDubExperiment.js";

test("the joined-stream experiment is only for iPhone and iPad (B287)", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const set = (userAgent, maxTouchPoints = 0) =>
    Object.defineProperty(globalThis, "navigator", {
      value: { userAgent, maxTouchPoints },
      configurable: true
    });
  try {
    set("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)");
    assert.equal(isAppleMobileDevice(), true);
    assert.equal(remuxExperimentApplies(), REMUX_DUB_EXPERIMENT);
    set("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5);
    assert.equal(isAppleMobileDevice(), true);
    set("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131");
    assert.equal(remuxExperimentApplies(), false);
    set("Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0)");
    assert.equal(remuxExperimentApplies(), false);
  } finally {
    if (original) Object.defineProperty(globalThis, "navigator", original);
  }
});

test("turning the joined stream off goes back to the original file at the same moment", async () => {
  const calls = [];
  const screen = {
    remuxDub: {
      sessionId: "",
      originalUrl: "https://x.test/film.mkv",
      originalCandidate: { id: 1 },
      startAt: 120
    },
    playStreamByUrl: async (url, options) => calls.push([url, options.sourceCandidate])
  };
  await endRemuxDub(screen, { restore: true });
  assert.equal(screen.remuxDub, null);
  assert.deepEqual(calls, [["https://x.test/film.mkv", { id: 1 }]]);
  // Switching source (not the person's choice) only forgets it.
  screen.remuxDub = { sessionId: "", originalUrl: "u", originalCandidate: null, startAt: 0 };
  await endRemuxDub(screen, { restore: false });
  assert.equal(screen.remuxDub, null);
  assert.equal(calls.length, 1);
});
