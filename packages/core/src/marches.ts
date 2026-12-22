import { UNIT_DEFINITIONS } from "./data/units.js";
import type { UnitId } from "./types.js";

/**
 * Computes march travel time in milliseconds.
 * Lower UnitStats.speed = faster (from legacy repo: Scout = 8, Cavalry = 10, Infantry = 20).
 */
export function calculateMarchDurationMs(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  units: Partial<Record<UnitId, number>>,
  speedScale = 0.25 // snappy default for browser gameplay
): number {
  const distance = Math.max(1, Math.hypot(toX - fromX, toY - fromY));
  let slowest = 8;
  for (const [id, count] of Object.entries(units) as Array<[UnitId, number]>) {
    if (!count || count <= 0) continue;
    const sp = UNIT_DEFINITIONS[id].stats.speed;
    if (sp > slowest) slowest = sp;
  }
  const seconds = Math.max(4, Math.min(45, Math.round(distance * slowest * speedScale)));
  return seconds * 1000;
}
