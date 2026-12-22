import { UNIT_DEFINITIONS } from "./data/units.js";
import type { UnitId } from "./types.js";

/**
 * Computes march travel time in milliseconds for the 100×100 world grid.
 * Nearby raids stay snappy (~6–15s); cross-map campaigns scale up smoothly (capped at 90s).
 */
export function calculateMarchDurationMs(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  units: Partial<Record<UnitId, number>>,
  speedScale = 0.08
): number {
  const distance = Math.max(1, Math.hypot(toX - fromX, toY - fromY));
  let slowest = 8;
  for (const [id, count] of Object.entries(units) as Array<[UnitId, number]>) {
    if (!count || count <= 0) continue;
    const sp = UNIT_DEFINITIONS[id].stats.speed;
    if (sp > slowest) slowest = sp;
  }
  const seconds = Math.max(5, Math.min(90, Math.round(distance * slowest * speedScale)));
  return seconds * 1000;
}
