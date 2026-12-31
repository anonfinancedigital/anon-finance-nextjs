import type { Result } from "./result";

const NEGATIVE =
  "Não é possível ajustar esta categoria: o valor ficaria negativo";

/**
 * Amount (in cents) a row needs so the whole set sums to the reference income: its current value
 * plus whatever the sum lacks (or minus the excess). Used only to let one category absorb the
 * difference manually when no category is elected as the adjustment category.
 */
export function adjustToIncome(rowCents: number, sumCents: number, incomeCents: number): Result<number> {
  const cents = rowCents + incomeCents - sumCents;
  if (cents < 0) return { ok: false, error: NEGATIVE };
  return { ok: true, value: cents };
}
