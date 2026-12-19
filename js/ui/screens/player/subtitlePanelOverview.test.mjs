import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeSubtitleSearch,
  renderSubtitleOverview,
  subtitleSizePreset
} from "./subtitlePanelOverview.js";

test("subtitle search ignores accents and case", () => {
  assert.equal(normalizeSubtitleSearch("  Português  "), "portugues");
  assert.equal(normalizeSubtitleSearch("CHINÊS"), "chines");
});

test("size presets match the nearest saved subtitle size", () => {
  assert.equal(subtitleSizePreset(90), "small");
  assert.equal(subtitleSizePreset(120), "medium");
  assert.equal(subtitleSizePreset(150), "large");
});

test("overview includes quick choices, all languages and size controls without search", () => {
  const markup = renderSubtitleOverview(
    { subtitleStyleSettings: { fontSize: 120 } },
    {
      languages: [
        { key: "__off__", label: "Desativar" },
        { key: "pt-BR", label: "Português (BR)", count: 2 },
        { key: "en", label: "Inglês", count: 9 }
      ],
      selectedKey: "pt-BR",
      locale: "pt-BR",
      escapeHtml: String,
      escapeAttribute: String,
      t: (_key, _params, fallback) => fallback
    }
  );
  assert.doesNotMatch(markup, /type="search"|Buscar idioma/);
  assert.match(markup, /Todos os idiomas/);
  assert.match(markup, /data-subtitle-panel-focus="language:en"/);
  assert.match(markup, /data-subtitle-panel-action="size:medium" aria-pressed="true"/);
  assert.match(markup, /data-subtitle-panel-language="pt-BR" aria-pressed="true"/);
});
