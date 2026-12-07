import assert from "node:assert/strict";
import test from "node:test";
import { ARENA_WIDTH, ARENA_X, ARENA_Y, fanRadius, fanStageClearance, stageClearance } from "./arena-art.ts";
import { positionFans } from "./arena-markers.ts";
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

test("the crowd clears the truss, stage sides and fascia at each fan's drawn size", () => {
  assert.ok(fanStageClearance(ARENA_X, ARENA_Y - 101, 1) < 0);
  assert.equal(fanStageClearance(ARENA_X, ARENA_Y - 103, 1), 1);
  assert.ok(fanStageClearance(ARENA_X + 145, ARENA_Y, 1) < 0);
  assert.equal(fanStageClearance(ARENA_X + 148, ARENA_Y, 1), 1);
  assert.equal(fanStageClearance(ARENA_X - 146, ARENA_Y, 1), 1);
  assert.ok(fanStageClearance(ARENA_X, ARENA_Y + 102, 1.05) < 0);
  assert.ok(fanStageClearance(ARENA_X, ARENA_Y + 102, .69) > 0);
  assert.ok(fanStageClearance(ARENA_X + 133, ARENA_Y + 97, 1) > 0);
});

test("the own marker moves to a nearby ring when its rank ring is blocked on a narrow screen", () => {
  const fan = { ...base, id: "own", percentile: 0.001 };
  const mobile = { width: 375, height: 667, artWidth: 694 };
  const [position] = positionFans([fan], fan.id, mobile);
  assert.equal(position?.entry.id, fan.id);
  assert.ok(Math.hypot(position.x - ARENA_X, (position.y - ARENA_Y) / .78) > fanRadius(fan.percentile) + 48);

  const [desktop] = positionFans([fan], fan.id, { width: 1280, height: 800, artWidth: 1240 });
  const desktopRadius = Math.hypot(desktop.x - ARENA_X, (desktop.y - ARENA_Y) / .78);
  assert.ok(Math.abs(desktopRadius - (fanRadius(fan.percentile) + 48)) < 1e-9);
});

test("five pinned fan markers stay visible and separated on a narrow screen", () => {
  const ids = ["own", "pin1", "pin2", "pin3", "pin4", "pin5", "top1", "top2"];
  const entries = ids.map(id => ({ ...base, id, percentile: 0.5 }));
  const mobile = { width: 375, height: 667, artWidth: 694 };
  const positioned = positionFans(entries, "own", mobile);
  assert.deepEqual(positioned.slice(0, 6).map(({ entry }) => entry.id), ids.slice(0, 6));
  const spacing = 12 * ARENA_WIDTH / mobile.artWidth;
  positioned.forEach((fan, index) => {
    for (const other of positioned.slice(0, index)) {
      assert.ok(Math.hypot(fan.x - other.x, fan.y - other.y) >= fan.clearanceRadius + other.clearanceRadius + spacing);
    }
  });
});

test("a marker above the truss clears the full stage outline", () => {
  const fan = { ...base, id: "clip-21", percentile: 0.005 };
  const mobile = { width: 375, height: 667, artWidth: 694 };
  const [position] = positionFans([fan], undefined, mobile);
  assert.equal(position?.entry.id, fan.id);
  assert.ok(stageClearance(position.x, position.y) >= position.clearanceRadius + 3 * ARENA_WIDTH / mobile.artWidth);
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
