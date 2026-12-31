import { allocateCents } from "./budget";
import { formatBRL } from "./money";
import { formatPercent, formatPercentFixed, TOTAL_MICRO } from "./percent";

export type SumGap = {
  direction: "over" | "under" | "exact";
  /** The gap alone, e.g. "4,96%"; empty when the sum is exactly 100%. */
  percent: string;
  /** "Passou 1,10% (+R$ 200,00)" / "Faltam 5,00% (R$ 900,00 para distribuir)"; empty when the sum is exactly 100%. */
  text: string;
};

/** The gap in percent: two decimals, except one that would show as "0,00" (a few micro-percent), which keeps up to 6. */
function gapPercent(diffMicro: number): string {
  const label = formatPercentFixed(diffMicro);
  return label === "0,00" ? formatPercent(diffMicro) : `${label}%`;
}

/**
 * How far a category sum is from 100%: its direction and a sentence with the gap in percent, plus R$ when
 * there is a reference income and the gap is at least R$ 0,01.
 */
export function sumGap(sumMicro: number, incomeCents: number | null): SumGap {
  if (sumMicro === TOTAL_MICRO) return { direction: "exact", percent: "", text: "" };
  const over = sumMicro > TOTAL_MICRO;
  const diffMicro = Math.abs(TOTAL_MICRO - sumMicro);
  const percent = gapPercent(diffMicro);
  const base = `${over ? "Passou" : "Faltam"} ${percent}`;
  const direction = over ? "over" : "under";
  if (incomeCents === null) return { direction, percent, text: base };
  const diffCents = allocateCents(incomeCents, diffMicro);
  if (diffCents === 0) return { direction, percent, text: base };
  const amount = formatBRL(diffCents).replace(/\u00a0/g, " ");
  return { direction, percent, text: over ? `${base} (+${amount})` : `${base} (${amount} para distribuir)` };
}

export type IncomeGap = {
  direction: "over" | "under" | "exact";
  /** The gap alone, e.g. "R$ 200,00"; empty when the sum is exactly the reference income. */
  amount: string;
  /** "Passou R$ 200,00" / "Faltam R$ 900,00 para distribuir"; empty when the sum is exactly the reference income. */
  text: string;
};

/**
 * How far the sum of the non-adjustment categories' fixed amounts is from the reference income, in
 * cents: direction and a sentence with the gap in R$. Used only when no category is elected as the
 * adjustment category (FIXALOC-12) - with one elected, it absorbs any gap instead, so there is
 * nothing to warn about.
 *
 * SPEC_DEVIATION: this is a new function, not a rewrite of `sumGap` in place. `sum-status-bar.tsx`
 * (Phase 3, not yet implemented) still imports `sumGap`/`SumGap` for its percent-based display;
 * replacing them now would break its typecheck, the same cross-phase issue already hit and
 * deferred to T14 for `adjustToTotal`/`defaultAdjustIndex`/`resolveAdjustKey` (see T3's note in
 * tasks.md). T14 is where `sum-status-bar.tsx` switches to `incomeGap`; `sumGap`/`SumGap` can be
 * removed then, once nothing calls them anymore.
 */
export function incomeGap(sumCents: number, incomeCents: number): IncomeGap {
  if (sumCents === incomeCents) return { direction: "exact", amount: "", text: "" };
  const over = sumCents > incomeCents;
  const diffCents = Math.abs(incomeCents - sumCents);
  const amount = formatBRL(diffCents).replace(/\u00a0/g, " ");
  const direction = over ? "over" : "under";
  const text = over ? `Passou ${amount}` : `Faltam ${amount} para distribuir`;
  return { direction, amount, text };
}
