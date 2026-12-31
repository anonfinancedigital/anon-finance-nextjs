import { MICRO_PER_PERCENT, mulDivRound, sumLabel, TOTAL_MICRO } from "./percent";
import { incomeGap } from "./sum-warning";

export type AllocationView = {
  /** No category rows: show the empty state instead of the table. */
  empty: boolean;
  /** The fixed bar with the sum status, the correction and "Salvar": while there is something to save or fix. */
  showBar: boolean;
  /** Select and "Descontar"/"Acrescentar": only when there are at least two rows to rebalance between and no adjustment category is elected. */
  showAdjust: boolean;
  /** Save is blocked while rows exist, no adjustment category is elected and the sum does not match the reference income; an empty set has no sum to check. */
  saveDisabled: boolean;
  /** Why saving is blocked, or null when it is allowed (or the bar is hidden). */
  saveHint: string | null;
  /** Bar fill in percent (of the reference income), clamped to 0..100. */
  progressValue: number;
  /** Where the sum stands against the reference income: above, below or exactly at it. */
  progressTone: "over" | "under" | "exact";
  progressText: string;
};

/**
 * What the allocation editor shows, from its number of rows, the sum (in cents) of the
 * non-adjustment categories' fixed amounts, the reference income (in cents) and whether a
 * category is elected as the adjustment category. With one elected, the set always sums to the
 * reference income by construction (the adjustment category absorbs any gap): the view is always
 * complete, saving is never blocked by the sum, and the manual rebalance control never shows.
 * Without one, `sumCents` must equal `incomeCents` to save, same rule as before but compared in
 * cents instead of percent. `savedCount` is how many categories are stored: with no rows, saving
 * stays available to store their removal. `dirty` is whether the rows differ from the stored set.
 */
export function allocationView(
  rowCount: number,
  sumCents: number,
  incomeCents: number,
  hasAdjustment: boolean,
  savedCount = 0,
  dirty = false,
): AllocationView {
  const complete = hasAdjustment || sumCents === incomeCents;
  const showSave = rowCount >= 1 || savedCount >= 1;
  const gap = incomeGap(sumCents, incomeCents);
  const sumMicroEquivalent = incomeCents > 0 ? mulDivRound(sumCents, TOTAL_MICRO, incomeCents) : 0;
  const placed = `${complete ? "100%" : sumCents === 0 ? "0%" : sumLabel(sumMicroEquivalent)} alocado`;
  const progressText =
    rowCount === 0 || complete
      ? placed
      : `${placed} · ${gap.direction === "over" ? `${gap.amount} acima da receita` : `faltam ${gap.amount} para a receita`}`;
  return {
    empty: rowCount === 0,
    showBar: showSave && (dirty || (rowCount >= 1 && !complete)),
    showAdjust: !hasAdjustment && rowCount >= 2 && !complete,
    saveDisabled: !hasAdjustment && rowCount >= 1 && !complete,
    saveHint: !hasAdjustment && rowCount >= 1 && !complete ? "Some a receita para salvar" : null,
    progressValue: Math.min(100, Math.max(0, sumMicroEquivalent / MICRO_PER_PERCENT)),
    progressTone: hasAdjustment ? "exact" : gap.direction,
    progressText,
  };
}
