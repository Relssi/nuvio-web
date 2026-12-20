import assert from "node:assert/strict";
import test from "node:test";
import { isPlaceholderStream } from "./placeholderStream.js";

test("a 'no releases found' entry is a placeholder", () => {
  assert.equal(
    isPlaceholderStream({
      name: "Meteor",
      description: "No releases were found for this title yet."
    }),
    true
  );
  assert.equal(isPlaceholderStream({ title: "Nenhum resultado encontrado" }), true);
});

test("real sources are kept", () => {
  assert.equal(
    isPlaceholderStream({ name: "Meteor 1080p", description: "Bake.Off.S01E01.1080p.mkv" }),
    false
  );
  assert.equal(isPlaceholderStream({ infoHash: "abc", description: "No releases found" }), false);
  assert.equal(isPlaceholderStream(null), false);
});
