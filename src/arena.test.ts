import assert from "node:assert/strict";
import test from "node:test";
import { fanRadius } from "./arena-art.ts";
import { compareFans, rankCrowdFans } from "./arena-ranking.ts";
import type { Entry } from "./types.ts";

const base: Entry = {
  id: "ada", artistId: "artist-one", artistName: "Artist One", name: "Ada",
  percentile: 0.01, rank: 10, year: 2026, createdAt: "",
};

test("a smaller top fan percentage gives a visibly closer crowd position", () => {
  assert.ok(fanRadius(0.05) - fanRadius(0.01) > 15);
  assert.ok(fanRadius(0.01) < fanRadius(0.05));
  assert.ok(fanRadius(0.05) < fanRadius(1));
  assert.equal(fanRadius(0.05), fanRadius(0.05));
});

test("two exact ranks compare even when only one artist card includes a percentage", () => {
  const friend = { ...base, id: "dev", name: "Dev", rank: 11, percentile: null };
  assert.deepEqual(compareFans(base, friend), { stat: "global fan rank", leader: base });
});

test("shared percentages compare when only one artist card includes an exact rank", () => {
  const friend = { ...base, id: "dev", name: "Dev", rank: null };
  assert.deepEqual(compareFans(base, friend), { stat: "top fan percentage", leader: null });
  assert.equal(compareFans({ ...base, percentile: null }, friend), null);
  assert.equal(compareFans(base, { ...friend, year: 2025 }), null);
  assert.equal(compareFans(base, { ...friend, artistId: "artist-two" }), null);
});

test("the crowd ranks by percentile and then by global rank, including rank-only cards", () => {
  const rankOnly = { ...base, id: "rank-only", percentile: null, rank: 1 };
  const lowerPercentile = { ...base, id: "lower", percentile: 0.1, rank: 5 };
  const tie = { ...base, id: "tie", rank: 20 };
  assert.deepEqual([rankOnly, tie, lowerPercentile, base].sort(rankCrowdFans).map(({ id }) => id),
    ["ada", "tie", "lower", "rank-only"]);
});
