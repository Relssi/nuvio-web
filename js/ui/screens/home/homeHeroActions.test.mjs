import assert from "node:assert/strict";
import test from "node:test";

import { clickShouldShowHero, HERO_DWELL_MS } from "./homeHeroActions.js";

test("a poster click shows the highlight first when it is off screen", () => {
  assert.equal(clickShouldShowHero({ isPoster: true, sameTitle: true, heroVisibleRatio: 0 }), true);
  assert.equal(
    clickShouldShowHero({ isPoster: true, sameTitle: true, heroVisibleRatio: 0.3 }),
    true
  );
});

test("a poster click shows the highlight first when it shows another title", () => {
  assert.equal(
    clickShouldShowHero({ isPoster: true, sameTitle: false, heroVisibleRatio: 1 }),
    true
  );
});

test("a poster click opens its page when the highlight already shows it", () => {
  assert.equal(
    clickShouldShowHero({ isPoster: true, sameTitle: true, heroVisibleRatio: 1 }),
    false
  );
  assert.equal(
    clickShouldShowHero({ isPoster: true, sameTitle: true, heroVisibleRatio: 0.6 }),
    false
  );
});

test("other cards (Continue Watching, collections) keep their usual click", () => {
  assert.equal(
    clickShouldShowHero({ isPoster: false, sameTitle: false, heroVisibleRatio: 0 }),
    false
  );
});

test("the highlight waits a short pause before following the mouse", () => {
  assert.ok(HERO_DWELL_MS >= 300 && HERO_DWELL_MS <= 800);
});
