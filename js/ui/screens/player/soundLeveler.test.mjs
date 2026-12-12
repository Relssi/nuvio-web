import assert from "node:assert/strict";
import test from "node:test";
import { getSoundLevel, setSoundLevel, soundOutput } from "./soundLeveler.js";

const stored = new Map();
globalThis.localStorage = {
  getItem: (key) => stored.get(key) ?? null,
  setItem: (key, value) => stored.set(key, String(value))
};

function node() {
  const param = () => ({ value: 0 });
  return {
    to: null,
    connect(target) {
      this.to = target;
    },
    disconnect() {
      this.to = null;
    },
    gain: param(),
    frequency: param(),
    Q: param(),
    threshold: param(),
    knee: param(),
    ratio: param(),
    attack: param(),
    release: param()
  };
}

test("normal goes straight to the speakers; a level goes through the compressor", () => {
  const context = {
    destination: {},
    createGain: node,
    createBiquadFilter: node,
    createDynamicsCompressor: node
  };
  const input = soundOutput(context);
  assert.equal(getSoundLevel(), "off");
  assert.equal(input.to, context.destination);
  setSoundLevel("strong");
  assert.equal(getSoundLevel(), "strong");
  assert.notEqual(input.to, context.destination);
  assert.equal(soundOutput(context), input);
  setSoundLevel("off");
  assert.equal(input.to, context.destination);
});
