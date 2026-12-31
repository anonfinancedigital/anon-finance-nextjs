import { formatBRL } from "./money";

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
 * nothing to warn about. Replaces the retired percent-based `sumGap`/`SumGap` (removed in T14 once
 * `sum-status-bar.tsx` switched to this cents-based comparison).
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
