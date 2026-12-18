import test from "node:test";
import assert from "node:assert/strict";
import { friendlySourceInfo, friendlySourceMarkup } from "./friendlySourceCard.js";

test("translates noisy addon labels into comparable source information", () => {
  const source = {
    label: "FHD TB Instant",
    description:
      "BluRay AVC DD | AAC | 5.1 2.9 GB Ready (TB) Godzilla.Minus.One.2023.1080p.BluRay.DUAL.5.1-SF.mkv | JP / PT",
    addonName: "Meteor"
  };
  const info = friendlySourceInfo(source);
  assert.equal(info.quality, "1080p Full HD");
  assert.equal(info.portuguese, true);
  assert.match(info.audio, /Português/);
  assert.match(info.audio, /Japonês/);
  assert.equal(info.availability, "Pronto segundo a fonte");
  assert.ok(info.summary.includes("2,9 GB"));
  assert.ok(info.summary.includes("Blu-ray"));
  assert.ok(info.technical.includes("H.264"));
  assert.match(friendlySourceMarkup(source), /<details.*Detalhes técnicos/);
});

test("unknown or unconfirmed metadata stays explicit and raw text is escaped", () => {
  const info = friendlySourceInfo({ description: "<script>alert(1)</script>" });
  assert.equal(info.quality, "Qualidade não informada");
  assert.equal(info.audio, "Idioma não informado");
  assert.equal(info.availability, "Disponibilidade a confirmar");
  assert.deepEqual(info.technical, []);
  assert.deepEqual(info.summary, []);
  assert.doesNotMatch(friendlySourceMarkup({ description: "<script>" }), /<script>/);
  assert.equal(
    friendlySourceInfo({ label: "Instant", debridCacheStatus: { state: "UNCACHED" } }).ready,
    false
  );
});
