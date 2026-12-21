import assert from "node:assert/strict";
import test from "node:test";

import { rankSearchResults, titleMatch } from "./searchRanking.js";

const known = new Map([
  ["dune21", { tomatometer: 83, audience: 90, criticsCount: 480, audienceCount: 5000 }],
  ["dune24", { tomatometer: 92, audience: 95, criticsCount: 400, audienceCount: 5000 }],
  ["dune84", { tomatometer: 36, audience: 64, criticsCount: 90, audienceCount: null }],
  ["house", { tomatometer: 80, audience: 60, criticsCount: null, audienceCount: null }],
  ["lk94", { tomatometer: 93, audience: 93 }],
  ["lk19", { tomatometer: 52, audience: 88 }],
  ["mufasa", { tomatometer: 57, audience: 88 }]
]);
const getScore = (item) => known.get(item.id) || null;
const names = (list) => list.map((item) => item.name);

test("B331: titles that match the search come before unrelated ones", () => {
  const results = [
    { id: "dune21", name: "Dune" },
    { id: "dune24", name: "Dune: Part Two" },
    { id: "dune26", name: "Dune: Part Three" },
    { id: "dune84", name: "Dune" },
    { id: "house", name: "A House of Dynamite" },
    { id: "danube", name: "The Danube" },
    { id: "duna", name: "Duna" },
    { id: "dunav", name: "Dunav most" }
  ];
  const ranked = names(rankSearchResults(results, "duna", { getScore }));
  assert.deepEqual(ranked.slice(0, 2), ["Dune", "Dune: Part Two"], "the known films first");
  assert.ok(
    ranked.indexOf("A House of Dynamite") > ranked.indexOf("Dunav most"),
    "the unrelated film goes after"
  );
  assert.ok(ranked.indexOf("The Danube") >= 6);
});

test("B331: a translated title the addon found first keeps its place", () => {
  const results = [
    { id: "lk94", name: "The Lion King" },
    { id: "lk19", name: "The Lion King" },
    { id: "mufasa", name: "Mufasa: The Lion King" },
    { id: "simhadri", name: "Simhadri" },
    { id: "baadshah", name: "Baadshah" },
    { id: "me", name: "The Lion King and Me!" }
  ];
  assert.deepEqual(names(rankSearchResults(results, "o rei leão", { getScore })).slice(0, 3), [
    "The Lion King",
    "The Lion King",
    "Mufasa: The Lion King"
  ]);
});

test("B331: a popular exact match beats an obscure one", () => {
  const results = [
    { id: "x1", name: "Batman: Knightfall" },
    { id: "x2", name: "Batman Ninja" },
    { id: "x3", name: "Batman Unlimited" },
    { id: "lk94", name: "The Batman" }
  ];
  const getPopularity = (item) => (item.id === "lk94" ? { popularity: 150, votes: 9000 } : null);
  assert.equal(
    rankSearchResults(results, "batman", { getScore, getPopularity })[0].name,
    "The Batman"
  );
});

test("B331: title matching", () => {
  assert.equal(titleMatch("Dune", "dune"), 4);
  assert.equal(titleMatch("Batman Begins", "batman"), 3);
  assert.equal(titleMatch("O Poderoso Chefão", "poderoso chefao"), 2.5);
  assert.equal(titleMatch("Dune", "duna"), 1.5);
  assert.equal(titleMatch("Simhadri", "o rei leão"), 0);
});

import { buildPopularityMap, lookupPopularity } from "./tmdbSearchPopularity.js";

const TMDB_DUNA = [
  {
    id: 1,
    title: "Duna",
    original_title: "Dune",
    release_date: "2021-09-15",
    popularity: 120,
    vote_count: 12000
  },
  {
    id: 2,
    title: "Duna: Parte Dois",
    original_title: "Dune: Part Two",
    release_date: "2024-02-27",
    popularity: 300,
    vote_count: 7000
  },
  {
    id: 3,
    title: "Duna",
    original_title: "Dune",
    release_date: "1984-12-14",
    popularity: 40,
    vote_count: 3000
  },
  {
    id: 4,
    title: "Duna",
    original_title: "Duna",
    release_date: "2021-03-01",
    popularity: 0.6,
    vote_count: 1
  }
];

test("B331: TMDB popularity puts the films people mean first", () => {
  const map = buildPopularityMap(TMDB_DUNA);
  // Cinemeta order for "duna".
  const results = [
    { id: "f", name: "Dune", releaseInfo: "2021" },
    { id: "e", name: "Dune: Part Two", releaseInfo: "2024" },
    { id: "c", name: "Dune", releaseInfo: "1984" },
    { id: "d", name: "A House of Dynamite", releaseInfo: "2025" },
    { id: "a", name: "Duna", releaseInfo: "2021" },
    { id: "b", name: "Dunav most", releaseInfo: "1999" }
  ];
  const ranked = rankSearchResults(results, "duna", {
    getPopularity: (item) => lookupPopularity(map, item)
  });
  const label = (item) => `${item.name} ${item.releaseInfo}`;
  assert.deepEqual(ranked.slice(0, 2).map(label).sort(), ["Dune 2021", "Dune: Part Two 2024"]);
  assert.equal(label(ranked[2]), "Dune 1984");
  assert.equal(label(ranked[3]), "Duna 2021", "the exact but obscure title after the popular ones");
  assert.equal(
    lookupPopularity(map, results[4]).popularity,
    0.6,
    "the obscure Duna keeps its own popularity"
  );
  assert.equal(ranked.at(-1).name, "A House of Dynamite");
});

test("B331: a Portuguese search finds the original title", () => {
  const map = buildPopularityMap([
    {
      id: 9,
      title: "O Rei Leão",
      original_title: "The Lion King",
      release_date: "1994-06-23",
      popularity: 90,
      vote_count: 18000
    }
  ]);
  const results = [
    { id: "x", name: "Simhadri", releaseInfo: "2003" },
    { id: "y", name: "Tires", releaseInfo: "2024" },
    { id: "z", name: "The Lion King", releaseInfo: "1994" }
  ];
  assert.equal(
    rankSearchResults(results, "o rei leão", {
      getPopularity: (item) => lookupPopularity(map, item)
    })[0].name,
    "The Lion King"
  );
});
