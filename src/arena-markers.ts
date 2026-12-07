import { ARENA_WIDTH, ARENA_X, ARENA_Y, fanRadius, stageClearance } from "./arena-art.ts";
import type { Entry } from "./types";

export type ArtView = { width: number; height: number; artWidth: number };
type PositionedFan = { entry: Entry; x: number; y: number; clearanceRadius: number };

export const markerSize = 60;
export const ownMarkerSize = 66;
export const ownMarkerLift = 4;

function angleFor(id: string) {
  let seed = 2166136261;
  for (const letter of id) seed = Math.imul(seed ^ letter.codePointAt(0)!, 16777619);
  return (seed >>> 0) / 4294967296 * Math.PI * 2;
}

export function positionFans(entries: Entry[], ownId: string | undefined, view: ArtView): PositionedFan[] {
  const positions: PositionedFan[] = [];
  const unitsPerPixel = ARENA_WIDTH / view.artWidth;
  const markerSpacing = 12 * unitsPerPixel;
  const halfWidth = view.width * unitsPerPixel / 2;
  const halfHeight = view.height * unitsPerPixel / 2;
  for (const entry of entries) {
    const isOwn = entry.id === ownId;
    const clearanceRadius = (isOwn ? ownMarkerSize / 2 + ownMarkerLift : markerSize / 2) * unitsPerPixel;
    const gap = 2 * clearanceRadius + markerSpacing;
    const rankRadius = entry.percentile === null ? 250 : fanRadius(entry.percentile) + 48;
    const start = isOwn ? 2.4 : angleFor(entry.id);

    // A narrow viewport or a crowded ring can block every spot at the exact rank radius.
    search: for (let ring = 0; ring <= 10; ring++) {
      const radius = rankRadius + ring * markerSpacing;
      for (let slot = 0; slot < 72; slot++) {
        const angle = start + slot * 2.399963;
        const dx = Math.cos(angle) * radius;
        const dy = Math.sin(angle) * radius * .78;
        const x = ARENA_X + dx;
        const y = ARENA_Y + dy;
        if (Math.abs(dx) + gap / 2 > halfWidth || Math.abs(dy) + gap > halfHeight) continue;
        if (Math.abs(dx) < 130 + clearanceRadius && y > 243 - clearanceRadius && y < 420 + clearanceRadius) continue;
        // Clear the full stage outline, including the marker's visible shadow.
        if (stageClearance(x, y) < clearanceRadius + 3 * unitsPerPixel) continue;
        if (Math.abs(dx) < 144 * unitsPerPixel && y > 396 && y < 412 + 2 * gap) continue;
        if (positions.some(fan => (x - fan.x) ** 2 + (y - fan.y) ** 2 < (clearanceRadius + fan.clearanceRadius + markerSpacing) ** 2)) continue;
        positions.push({ entry, x, y, clearanceRadius });
        break search;
      }
    }
  }
  return positions;
}
