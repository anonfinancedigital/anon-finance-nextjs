/** `fromMonth` is the first day of the month (AAAA-MM-01); `0001-01-01` means "since ever". */
export type FixedVersion = { fromMonth: string; fixedCents: number };

/** `fromMonth` is the first day of the month (AAAA-MM-01); `0001-01-01` means "since ever". */
export type AdjustmentVersion = { fromMonth: string; isAdjustment: boolean };

/** Fixed amount of the version with the greatest `fromMonth` <= `monthStart`; null when none applies. */
export function resolveFixed(versions: FixedVersion[], monthStart: string): number | null {
  let best: FixedVersion | null = null;
  for (const v of versions) {
    if (v.fromMonth <= monthStart && (best === null || v.fromMonth > best.fromMonth)) best = v;
  }
  return best ? best.fixedCents : null;
}

/** Adjustment flag of the version with the greatest `fromMonth` <= `monthStart`; false when none applies. */
export function resolveAdjustment(versions: AdjustmentVersion[], monthStart: string): boolean {
  let best: AdjustmentVersion | null = null;
  for (const v of versions) {
    if (v.fromMonth <= monthStart && (best === null || v.fromMonth > best.fromMonth)) best = v;
  }
  return best ? best.isAdjustment : false;
}
