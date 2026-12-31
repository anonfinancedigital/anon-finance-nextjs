import { mulDivRound, TOTAL_MICRO } from "./percent";
import { formatBRL } from "./money";

export const TOTAL_BP = 10000;
export const MAX_CATEGORY_NAME = 40;
export const MAX_SUBCATEGORY_NAME = 40;
export const MAX_SUBCATEGORIES = 30;

export type CategoryInput = { name: string; isAdjustment: boolean; subcategories?: { name: string }[] };

/**
 * Failure carries field errors keyed by "<index>.name", "<index>.subcategories.<j>.name" and
 * "<index>.subcategories" so callers can show them next to the item.
 */
export type CategorySetResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/**
 * Rules of the whole set: at most one category is marked `isAdjustment` (FIXALOC-05/06/07), and
 * names are 1..40 chars, unique ignoring case. Subcategories (at most 30 per category) follow the
 * same name rule within their category. Whether the fixed amounts sum to the reference income is
 * not checked here: it depends on the income, which the server never sees (AD-011), so it is only
 * checked client-side in `allocationView`.
 */
export function validateCategorySet(cats: CategoryInput[]): CategorySetResult {
  const fieldErrors: Record<string, string> = {};
  const seen = new Set<string>();

  cats.forEach((cat, i) => {
    const name = cat.name.trim();
    const key = name.toLocaleLowerCase("pt-BR");
    if (name === "") fieldErrors[`${i}.name`] = "Informe o nome da categoria";
    else if (name.length > MAX_CATEGORY_NAME)
      fieldErrors[`${i}.name`] = `O nome deve ter no máximo ${MAX_CATEGORY_NAME} caracteres`;
    else if (seen.has(key)) fieldErrors[`${i}.name`] = "Já existe uma categoria com este nome";
    seen.add(key);

    const subs = cat.subcategories ?? [];
    if (subs.length > MAX_SUBCATEGORIES)
      fieldErrors[`${i}.subcategories`] = `Máximo de ${MAX_SUBCATEGORIES} subcategorias por categoria`;
    const seenSubs = new Set<string>();
    subs.forEach((sub, j) => {
      const subName = sub.name.trim();
      const subKey = subName.toLocaleLowerCase("pt-BR");
      const path = `${i}.subcategories.${j}.name`;
      if (subName === "") fieldErrors[path] = "Informe o nome da subcategoria";
      else if (subName.length > MAX_SUBCATEGORY_NAME)
        fieldErrors[path] = `O nome deve ter no máximo ${MAX_SUBCATEGORY_NAME} caracteres`;
      else if (seenSubs.has(subKey))
        fieldErrors[path] = "Já existe uma subcategoria com esse nome nesta categoria";
      seenSubs.add(subKey);
    });
  });

  const adjustmentCount = cats.filter((cat) => cat.isAdjustment).length;
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;

  if (adjustmentCount > 1) {
    return {
      ok: false,
      error: "Apenas uma categoria pode ser a categoria de ajuste",
      ...(hasFieldErrors && { fieldErrors }),
    };
  }
  if (hasFieldErrors) return { ok: false, error: "Corrija os nomes das categorias", fieldErrors };
  return { ok: true };
}

/** Share of an income given to a category: round(income × micro / TOTAL_MICRO). */
export function allocateCents(incomeCents: number, percentMicro: number): number {
  return mulDivRound(incomeCents, percentMicro, TOTAL_MICRO);
}

export type Subcategory = { id: string; name: string };

/** `color` is the palette index 1..8 (see `./color`). `subcategories` are in creation order. */
export type Category = {
  id: string;
  name: string;
  percentMicro: number;
  color: number;
  subcategories: Subcategory[];
  /** False when no percent version covers the month (the category shows with no target); omitted means true. */
  hasPercent?: boolean;
  /** Soft-deleted category still in force in the month being shown; omitted means false. */
  deleted?: boolean;
  /** Investment/contribution category: going above the target is good news, not an overspend. Omitted means false. */
  isInvestment?: boolean;
  /** Fixed amount resolved for the month shown; null/undefined falls back to the legacy percent-based target. */
  fixedCentsResolved?: number | null;
  /** The single category that absorbs income variation (income minus the sum of the other categories' targets). Omitted means false. */
  isAdjustment?: boolean;
};

export type SubcategorySpend = {
  /** `null` is the "Sem subcategoria" line. */
  subcategoryId: string | null;
  name: string;
  spentCents: number;
  /** Share of the category's spending, in basis points: round(spent × 10000 / category spent). */
  shareBp: number;
};

export const NO_SUBCATEGORY_NAME = "Sem subcategoria";

/** round(part × 10000 / total) in basis points; 0 when total is 0. */
export function shareBp(partCents: number, totalCents: number): number {
  return totalCents > 0 ? Math.round((partCents * TOTAL_BP) / totalCents) : 0;
}

export type CategorySummary = Category & {
  targetCents: number;
  spentCents: number;
  remainingCents: number;
  /** Expense above its target; always false for an investment category. */
  overspent: boolean;
  overspentCents: number;
  /** Investment above its target; always false for an expense category. */
  exceeded: boolean;
  exceededCents: number;
  /** Share of the target already spent, in whole percent (may exceed 100). */
  consumedPct: number;
  /**
   * Spending by subcategory, only lines with spending, highest first (ties: creation order,
   * "Sem subcategoria" last). Sums to `spentCents`. Empty without `spentBySubcategory`.
   */
  breakdown: SubcategorySpend[];
  /** True when this is the adjustment category and income minus the others would be negative (target was clamped to 0). Always false otherwise. */
  adjustmentClamped: boolean;
};

/** "Restante" cell text: an exceeded investment reads as a positive surplus ("+R$ 10,00"); otherwise the signed remainder. */
export function formatRemaining(row: Pick<CategorySummary, "remainingCents" | "exceeded" | "exceededCents">): string {
  return row.exceeded ? `+${formatBRL(row.exceededCents)}` : formatBRL(row.remainingCents);
}

export type MonthlySummary = {
  rows: CategorySummary[];
  incomeCents: number;
  spentCents: number;
  balanceCents: number;
};

function buildBreakdown(
  cat: Category,
  categorySpentCents: number,
  spent: Map<string | null, number> | undefined,
): SubcategorySpend[] {
  if (!spent) return [];
  const line = (subcategoryId: string | null, name: string): SubcategorySpend[] => {
    const spentCents = spent.get(subcategoryId) ?? 0;
    return spentCents > 0
      ? [{ subcategoryId, name, spentCents, shareBp: shareBp(spentCents, categorySpentCents) }]
      : [];
  };
  const lines = [
    ...cat.subcategories.flatMap((sub) => line(sub.id, sub.name)),
    ...line(null, NO_SUBCATEGORY_NAME),
  ];
  // Array.sort is stable: equal spending keeps creation order, "Sem subcategoria" last.
  return lines.sort((a, b) => b.spentCents - a.spentCents);
}

/**
 * Target per category, resolved through one of three paths: the adjustment category (at most one)
 * gets `income - sum of the other categories' targets`, clamped to 0 when that would be negative
 * (`adjustmentClamped: true` in that case); a non-adjustment category with a resolved fixed amount
 * uses it as-is, unaffected by `incomeCents`; everything else falls back to the legacy
 * `allocateCents(incomeCents, percentMicro)`.
 */
export function resolveCategoryTargets(
  categories: Category[],
  incomeCents: number,
): { targetCents: number; adjustmentClamped: boolean }[] {
  const others = categories.map((cat) =>
    cat.isAdjustment
      ? null
      : cat.fixedCentsResolved !== null && cat.fixedCentsResolved !== undefined
        ? cat.fixedCentsResolved
        : allocateCents(incomeCents, cat.percentMicro),
  );
  const sumOthers = others.reduce((total: number, cents) => total + (cents ?? 0), 0);

  return categories.map((cat, i) => {
    if (cat.isAdjustment) {
      const raw = incomeCents - sumOthers;
      return { targetCents: Math.max(0, raw), adjustmentClamped: raw < 0 };
    }
    return { targetCents: others[i] as number, adjustmentClamped: false };
  });
}

/** Target per category resolved by `resolveCategoryTargets`; overspent when an expense's spent > target (an investment is `exceeded` instead). */
export function buildMonthlySummary(input: {
  categories: Category[];
  incomeCents: number;
  spentByCategory: Map<string, number>;
  spentBySubcategory?: Map<string, Map<string | null, number>>;
}): MonthlySummary {
  const { categories, incomeCents, spentByCategory, spentBySubcategory } = input;

  // A deleted category with no target and no spending in the month has nothing to show.
  const shown = categories.filter(
    (cat) => !(cat.deleted && cat.hasPercent === false && (spentByCategory.get(cat.id) ?? 0) === 0),
  );
  const targets = resolveCategoryTargets(shown, incomeCents);
  const rows = shown.map((cat, i): CategorySummary => {
    const isLegacy = !cat.isAdjustment && (cat.fixedCentsResolved === null || cat.fixedCentsResolved === undefined);
    const noTarget = isLegacy && cat.hasPercent === false;
    const { targetCents, adjustmentClamped } = targets[i];
    const spentCents = spentByCategory.get(cat.id) ?? 0;
    const consumedPct = noTarget
      ? 0
      : targetCents > 0
        ? Math.round((spentCents * 100) / targetCents)
        : spentCents > 0
          ? 100
          : 0;
    // Without a target there is nothing to overspend.
    const over = !noTarget && spentCents > targetCents;
    const investment = cat.isInvestment === true;
    return {
      ...cat,
      targetCents,
      adjustmentClamped,
      spentCents,
      remainingCents: targetCents - spentCents,
      overspent: over && !investment,
      overspentCents: over && !investment ? spentCents - targetCents : 0,
      exceeded: over && investment,
      exceededCents: over && investment ? spentCents - targetCents : 0,
      consumedPct,
      breakdown: buildBreakdown(cat, spentCents, spentBySubcategory?.get(cat.id)),
    };
  });

  const spentCents = [...spentByCategory.values()].reduce((total, cents) => total + cents, 0);
  return { rows, incomeCents, spentCents, balanceCents: incomeCents - spentCents };
}
