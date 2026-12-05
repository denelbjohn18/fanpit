import type { Entry } from "./types.ts";

type RankingStat = "global fan rank" | "top fan percentage";

export function rankCrowdFans(left: Entry, right: Entry): number {
  // Match the stage API's cursor order, including cards that only have a rank.
  return (left.percentile ?? 101) - (right.percentile ?? 101) ||
    (left.rank ?? 1_000_000_001) - (right.rank ?? 1_000_000_001) ||
    left.createdAt.localeCompare(right.createdAt) ||
    left.id.localeCompare(right.id);
}

export function compareFans(left: Entry, right: Entry): { stat: RankingStat; leader: Entry | null } | null {
  if (left.artistId !== right.artistId || left.year !== right.year) return null;
  if (left.rank !== null && right.rank !== null) {
    return { stat: "global fan rank", leader: left.rank === right.rank ? null : left.rank < right.rank ? left : right };
  }
  if (left.percentile !== null && right.percentile !== null) {
    return {
      stat: "top fan percentage",
      leader: left.percentile === right.percentile ? null : left.percentile < right.percentile ? left : right,
    };
  }
  return null;
}
