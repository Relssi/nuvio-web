import assert from "node:assert/strict";
import test from "node:test";

import { buildHoverCardMeta, placeHoverCard, readHoverCardData } from "./homeHoverCard.js";

const bounds = { left: 100, right: 1500, top: -1e6, bottom: 1e6 };
const view = { top: 0, bottom: 900 };
const size = { width: 336, height: 290 };

test("the card opens centered on the poster", () => {
  const card = { left: 600, top: 400, width: 192, height: 290 };
  const pos = placeHoverCard({ card, bounds, view, ...size });
  assert.equal(pos.left, 600 + 96 - 168);
  assert.equal(pos.top, 400);
});

test("a poster at the start of the row does not push the card out of the row", () => {
  const card = { left: 110, top: 400, width: 192, height: 290 };
  const pos = placeHoverCard({ card, bounds, view, ...size });
  assert.equal(pos.left, 108);
});

test("a poster at the end of the row keeps the card inside the row", () => {
  const card = { left: 1400, top: 400, width: 192, height: 290 };
  const pos = placeHoverCard({ card, bounds, view, ...size });
  assert.equal(pos.left, 1500 - 336 - 8);
});

test("a poster near the bottom of the window keeps the whole card visible", () => {
  const card = { left: 600, top: 760, width: 192, height: 290 };
  const pos = placeHoverCard({ card, bounds, view, ...size });
  assert.equal(pos.top, 900 - 290 - 8);
});

test("a poster partly above the window keeps the card below the top edge", () => {
  const card = { left: 600, top: -120, width: 192, height: 290 };
  const pos = placeHoverCard({ card, bounds, view, ...size });
  assert.equal(pos.top, 8);
});

test("the card reads its title, picture, year and score from the poster", () => {
  const node = {
    dataset: {
      itemTitle: "Interestelar",
      backdropSrc: "https://img/back.jpg",
      posterSrc: "https://img/poster.jpg",
      logoSrc: "https://img/logo.png"
    },
    querySelector(selector) {
      if (selector.includes("home-poster-subtitle")) return { textContent: " 2014  " };
      if (selector.includes("rt-poster-badge"))
        return { outerHTML: '<span class="rt-poster-badge">92%</span>' };
      return null;
    }
  };
  const data = readHoverCardData(node);
  assert.equal(data.title, "Interestelar");
  assert.equal(data.picture, "https://img/back.jpg");
  assert.equal(data.logo, "https://img/logo.png");
  assert.equal(data.meta, "2014");
  assert.ok(data.badgeHtml.includes("92%"));
});

test("without a wide picture the poster is used", () => {
  const node = {
    dataset: { itemTitle: "X", posterSrc: "https://img/poster.jpg" },
    querySelector: () => null
  };
  assert.equal(readHoverCardData(node).picture, "https://img/poster.jpg");
});

test("the line under the picture joins type, length, year and IMDb", () => {
  assert.equal(
    buildHoverCardMeta({
      leadingMeta: ["Movie", "Drama"],
      trailingMeta: ["2h 22m", "2012"],
      imdbText: "7.2"
    }),
    "Movie • Drama • 2h 22m • 2012 • IMDb 7.2"
  );
  assert.equal(buildHoverCardMeta({ leadingMeta: ["Movie", ""], trailingMeta: [] }), "Movie");
  assert.equal(buildHoverCardMeta(), "");
});

test("the card takes title, synopsis and logo from what the Home knows about the title", () => {
  const node = { dataset: { itemTitle: "Fallback" }, querySelector: () => null };
  const screen = { getNodeHeroSource: () => null };
  const data = readHoverCardData(node, screen);
  assert.equal(data.title, "Fallback");
  assert.equal(data.description, "");
});
