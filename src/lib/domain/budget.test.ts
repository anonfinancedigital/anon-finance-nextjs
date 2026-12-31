import { describe, expect, it } from "vitest";
import {
  allocateCents,
  buildMonthlySummary,
  formatRemaining,
  resolveCategoryTargets,
  shareBp,
  validateCategorySet,
} from "./budget";

/** Plain (non-adjustment) categories for readability; the domain only needs name/isAdjustment here. */
const cats = (...names: string[]) => names.map((name) => ({ name, isAdjustment: false }));

describe("validateCategorySet", () => {
  it("accepts a set with no adjustment category", () => {
    expect(validateCategorySet(cats("A", "B", "C", "D", "E"))).toEqual({ ok: true });
  });

  it("accepts a set with exactly one adjustment category", () => {
    const set = cats("A", "B", "C");
    set[1] = { ...set[1], isAdjustment: true };
    expect(validateCategorySet(set)).toEqual({ ok: true });
  });

  it("rejects a set with two adjustment categories with the spec message", () => {
    const set = cats("A", "B", "C");
    set[0] = { ...set[0], isAdjustment: true };
    set[2] = { ...set[2], isAdjustment: true };
    expect(validateCategorySet(set)).toMatchObject({
      ok: false,
      error: "Apenas uma categoria pode ser a categoria de ajuste",
    });
  });

  it("accepts an empty set", () => {
    expect(validateCategorySet([])).toEqual({ ok: true });
  });

  it("rejects an empty name with an error on that field", () => {
    const result = validateCategorySet([
      { name: "  ", isAdjustment: false },
      { name: "Lazer", isAdjustment: false },
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.fieldErrors ?? {})).toEqual(["0.name"]);
    expect(result.fieldErrors?.["0.name"]).toEqual(expect.any(String));
  });

  it("rejects a 41-character name with an error on that field", () => {
    const result = validateCategorySet([
      { name: "Lazer", isAdjustment: false },
      { name: "a".repeat(41), isAdjustment: false },
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.fieldErrors ?? {})).toEqual(["1.name"]);
  });

  it("accepts a 40-character name", () => {
    expect(
      validateCategorySet([
        { name: "a".repeat(40), isAdjustment: false },
        { name: "Lazer", isAdjustment: false },
      ]),
    ).toEqual({ ok: true });
  });

  it("rejects case-insensitive duplicate names (Lazer/lazer) on the repeated field", () => {
    const result = validateCategorySet([
      { name: "Lazer", isAdjustment: false },
      { name: "lazer", isAdjustment: false },
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.fieldErrors ?? {})).toEqual(["1.name"]);
  });

  it("reports both the two-adjustment error and field errors when both apply", () => {
    const result = validateCategorySet([
      { name: "Lazer", isAdjustment: true },
      { name: "lazer", isAdjustment: true },
    ]);
    expect(result).toMatchObject({
      ok: false,
      error: "Apenas uma categoria pode ser a categoria de ajuste",
      fieldErrors: { "1.name": "Já existe uma categoria com este nome" },
    });
  });
});

describe("buildMonthlySummary", () => {
  const conforto = { id: "c1", name: "Conforto", percentMicro: 30000000, color: 1, subcategories: [] };
  const lazer = { id: "c2", name: "Lazer", percentMicro: 70000000, color: 2, subcategories: [] };

  const summarize = (incomeCents: number, spent: [string, number][], categories = [conforto]) =>
    buildMonthlySummary({ categories, incomeCents, spentByCategory: new Map(spent) });

  it("flags overspending: income 5.000, Conforto 30%, spent 1.600", () => {
    const [row] = summarize(500000, [["c1", 160000]]).rows;
    expect(row).toMatchObject({
      id: "c1",
      percentMicro: 30000000,
      targetCents: 150000,
      spentCents: 160000,
      remainingCents: -10000,
      overspent: true,
      overspentCents: 10000,
    });
  });

  it("is not overspent when spending equals the target and consumes 100%", () => {
    const [row] = summarize(500000, [["c1", 150000]]).rows;
    expect(row).toMatchObject({ overspent: false, overspentCents: 0, consumedPct: 100 });
  });

  it("reports the consumed percentage of the target while under it", () => {
    const [row] = summarize(500000, [["c1", 75000]]).rows;
    expect(row).toMatchObject({ overspent: false, consumedPct: 50, remainingCents: 75000 });
  });

  it("with income 0 any spending is overspent against a 0 target", () => {
    const [row] = summarize(0, [["c1", 1]]).rows;
    expect(row).toMatchObject({ targetCents: 0, overspent: true, overspentCents: 1 });
  });

  it("with income 0 and no spending the category is not overspent", () => {
    const [row] = summarize(0, []).rows;
    expect(row).toMatchObject({ targetCents: 0, spentCents: 0, overspent: false });
  });

  it("a category without expenses has spent 0 and remaining equal to the target", () => {
    const rows = summarize(500000, [["c1", 1000]], [conforto, lazer]).rows;
    expect(rows[1]).toMatchObject({
      id: "c2",
      targetCents: 350000,
      spentCents: 0,
      remainingCents: 350000,
      overspent: false,
    });
  });

  it.each([
    [500000, 160000, 40000, 300000],
    [100000, 160000, 40000, -100000],
  ])(
    "totals: income %i, spent %i + %i → balance %i (may be negative)",
    (income, a, b, balance) => {
      const summary = summarize(income, [["c1", a], ["c2", b]], [conforto, lazer]);
      expect(summary).toMatchObject({
        incomeCents: income,
        spentCents: a + b,
        balanceCents: balance,
      });
    },
  );

  it.each([
    [100001, 33330000, 33330],
    [100001, 50000000, 50001],
  ])("rounds the target with Math.round: %i × %i micro → %i", (income, percentMicro, target) => {
    const [row] = summarize(income, [], [{ ...conforto, percentMicro }]).rows;
    expect(row.targetCents).toBe(target);
  });
});

describe("allocateCents", () => {
  it("income 5.000,00 and 7,5% → R$ 375,00", () => {
    expect(allocateCents(500000, 7500000)).toBe(37500);
  });

  it.each([
    [30000000, 150000],
    [30000000, 150000],
    [25000000, 125000],
    [7500000, 37500],
    [2500000, 12500],
    [5000000, 25000],
  ])("income 5.000,00 and %i micro → %i cents", (percentMicro, cents) => {
    expect(allocateCents(500000, percentMicro)).toBe(cents);
  });

  it("rounds a fraction of a cent: 100001 × 33,33% → 33330", () => {
    expect(allocateCents(100001, 33330000)).toBe(33330);
  });

  it("rounds half a cent up: 100001 × 50% → 50001", () => {
    expect(allocateCents(100001, 50000000)).toBe(50001);
  });

  it("uses six decimals: R$ 5.000,00 × 6,666667% → 33333 cents", () => {
    expect(allocateCents(500000, 6666667)).toBe(33333);
  });

  it("stays exact for the largest income: 99.999.999.999 cents × 33,333333%", () => {
    expect(allocateCents(99_999_999_999, 33_333_333)).toBe(33333333000);
  });
});

describe("validateCategorySet subcategories", () => {
  const withSubs = (...subs: string[][]) =>
    subs.map((names, i) => ({
      name: `Categoria ${i + 1}`,
      isAdjustment: false,
      subcategories: names.map((name) => ({ name })),
    }));
  const fieldErrorsOf = (result: ReturnType<typeof validateCategorySet>) =>
    result.ok ? undefined : result.fieldErrors;

  it("accepts valid subcategories and items without subcategories", () => {
    expect(validateCategorySet(withSubs(["Restaurante", "Streaming"], []))).toEqual({ ok: true });
    expect(validateCategorySet(cats("A", "B"))).toEqual({ ok: true });
  });

  it("rejects an empty subcategory name on that field", () => {
    expect(fieldErrorsOf(validateCategorySet(withSubs(["Ok", ""], [])))).toEqual({
      "0.subcategories.1.name": "Informe o nome da subcategoria",
    });
  });

  it("rejects a whitespace-only subcategory name", () => {
    expect(fieldErrorsOf(validateCategorySet(withSubs(["   "], [])))).toEqual({
      "0.subcategories.0.name": "Informe o nome da subcategoria",
    });
  });

  it("accepts 40 characters and rejects 41", () => {
    expect(validateCategorySet(withSubs(["a".repeat(40)], []))).toEqual({ ok: true });
    expect(fieldErrorsOf(validateCategorySet(withSubs(["a".repeat(41)], [])))).toEqual({
      "0.subcategories.0.name": "O nome deve ter no máximo 40 caracteres",
    });
  });

  it("measures the 40 characters after trimming", () => {
    expect(validateCategorySet(withSubs([`  ${"a".repeat(40)}  `], []))).toEqual({ ok: true });
  });

  it("rejects a repeated name in the same category ignoring case", () => {
    expect(fieldErrorsOf(validateCategorySet(withSubs(["Restaurante", "restaurante"], [])))).toEqual(
      { "0.subcategories.1.name": "Já existe uma subcategoria com esse nome nesta categoria" },
    );
  });

  it("accepts the same name in different categories", () => {
    expect(validateCategorySet(withSubs(["Restaurante"], ["Restaurante"]))).toEqual({ ok: true });
  });

  it("accepts 30 subcategories in a category", () => {
    const names = Array.from({ length: 30 }, (_, k) => `Sub ${k}`);
    expect(validateCategorySet(withSubs(names, []))).toEqual({ ok: true });
  });

  it("rejects 31 subcategories with the limit message on the category", () => {
    const names = Array.from({ length: 31 }, (_, k) => `Sub ${k}`);
    expect(fieldErrorsOf(validateCategorySet(withSubs(names, [])))).toEqual({
      "0.subcategories": "Máximo de 30 subcategorias por categoria",
    });
  });

  it("keeps the at-most-one-adjustment rule independent of the subcategories", () => {
    const set = [
      { name: "A", isAdjustment: true, subcategories: [{ name: "X" }] },
      { name: "B", isAdjustment: true, subcategories: [{ name: "Y" }] },
    ];
    expect(validateCategorySet(set)).toMatchObject({
      ok: false,
      error: "Apenas uma categoria pode ser a categoria de ajuste",
    });
  });
});

describe("shareBp", () => {
  it("rounds part × 10000 / total to basis points", () => {
    expect(shareBp(30000, 50000)).toBe(6000);
    expect(shareBp(1, 3)).toBe(3333);
    expect(shareBp(2, 3)).toBe(6667);
  });

  it("is 0 when the total is 0", () => {
    expect(shareBp(0, 0)).toBe(0);
  });
});

describe("buildMonthlySummary breakdown", () => {
  const sub = (id: string, name: string) => ({ id, name });
  const conforto = {
    id: "c1",
    name: "Conforto",
    percentMicro: 30000000,
    color: 1,
    subcategories: [sub("s1", "Restaurante"), sub("s2", "Streaming"), sub("s3", "Cinema")],
  };

  const breakdownOf = (spent: [string | null, number][], total?: number) => {
    const spentCents = total ?? spent.reduce((sum, [, cents]) => sum + cents, 0);
    const [row] = buildMonthlySummary({
      categories: [conforto],
      incomeCents: 500000,
      spentByCategory: new Map([["c1", spentCents]]),
      spentBySubcategory: new Map([["c1", new Map(spent)]]),
    }).rows;
    return row.breakdown;
  };

  it("details Restaurante 300, Streaming 100 and Sem subcategoria 100 of a 500 spend", () => {
    expect(
      breakdownOf([
        ["s1", 30000],
        ["s2", 10000],
        [null, 10000],
      ]),
    ).toEqual([
      { subcategoryId: "s1", name: "Restaurante", spentCents: 30000, shareBp: 6000 },
      { subcategoryId: "s2", name: "Streaming", spentCents: 10000, shareBp: 2000 },
      { subcategoryId: null, name: "Sem subcategoria", spentCents: 10000, shareBp: 2000 },
    ]);
  });

  it("lists only lines with spending above zero", () => {
    const lines = breakdownOf([
      ["s1", 5000],
      ["s2", 0],
    ]);
    expect(lines.map((l) => l.subcategoryId)).toEqual(["s1"]);
  });

  it("orders by spending descending, whichever line is largest", () => {
    const lines = breakdownOf([
      ["s1", 1000],
      ["s3", 3000],
      [null, 5000],
      ["s2", 2000],
    ]);
    expect(lines.map((l) => l.subcategoryId)).toEqual([null, "s3", "s2", "s1"]);
  });

  it("breaks ties by creation order with Sem subcategoria last", () => {
    const lines = breakdownOf([
      [null, 1000],
      ["s3", 1000],
      ["s1", 1000],
    ]);
    expect(lines.map((l) => l.subcategoryId)).toEqual(["s1", "s3", null]);
  });

  it("sums the breakdown to the category spending even when shares round", () => {
    const lines = breakdownOf([
      ["s1", 1],
      ["s2", 1],
      [null, 1],
    ]);
    expect(lines.reduce((sum, l) => sum + l.spentCents, 0)).toBe(3);
    expect(lines.map((l) => l.shareBp)).toEqual([3333, 3333, 3333]);
  });

  it("keeps a line that rounds to 0 bp when its spending is above zero", () => {
    const lines = breakdownOf([
      ["s1", 1],
      ["s2", 99999],
    ]);
    expect(lines.find((l) => l.subcategoryId === "s1")).toMatchObject({
      spentCents: 1,
      shareBp: 0,
    });
  });

  it("is empty when no subcategory spending is given", () => {
    const [row] = buildMonthlySummary({
      categories: [conforto],
      incomeCents: 500000,
      spentByCategory: new Map([["c1", 5000]]),
    }).rows;
    expect(row.breakdown).toEqual([]);
  });

  it("leaves target, remaining and overspending untouched by the breakdown", () => {
    const base = {
      categories: [conforto],
      incomeCents: 500000,
      spentByCategory: new Map([["c1", 160000]]),
    };
    const withSubs = buildMonthlySummary({
      ...base,
      spentBySubcategory: new Map([["c1", new Map([["s1", 160000]])]]),
    });
    const { breakdown, ...rowWithSubs } = withSubs.rows[0];
    const { breakdown: none, ...rowWithout } = buildMonthlySummary(base).rows[0];
    expect(breakdown).toHaveLength(1);
    expect(none).toEqual([]);
    expect(rowWithSubs).toEqual(rowWithout);
    expect(rowWithSubs).toMatchObject({ targetCents: 150000, overspentCents: 10000 });
  });
});

describe("buildMonthlySummary without percent in force", () => {
  const base = { subcategories: [] };
  const conforto = { ...base, id: "c1", name: "Conforto", percentMicro: 100000000, color: 1 };
  const nova = { ...base, id: "c2", name: "Nova", percentMicro: 0, color: 2, hasPercent: false };

  it("keeps a category with hasPercent false and no spending at target 0, not overspent", () => {
    const { rows } = buildMonthlySummary({
      categories: [conforto, nova],
      incomeCents: 500000,
      spentByCategory: new Map([["c1", 1000]]),
    });
    expect(rows.map((r) => r.id)).toEqual(["c1", "c2"]);
    expect(rows[1]).toMatchObject({
      hasPercent: false,
      targetCents: 0,
      spentCents: 0,
      overspent: false,
      overspentCents: 0,
      exceeded: false,
      consumedPct: 0,
    });
  });

  it("leaves the target and spending of a category with a percent unchanged", () => {
    const { rows } = buildMonthlySummary({
      categories: [conforto, nova],
      incomeCents: 500000,
      spentByCategory: new Map([["c1", 1000]]),
    });
    expect(rows[0]).toMatchObject({ targetCents: 500000, spentCents: 1000, overspent: false });
  });

  it("never marks a category with hasPercent false as overspent, even with spending", () => {
    const { rows } = buildMonthlySummary({
      categories: [conforto, nova],
      incomeCents: 500000,
      spentByCategory: new Map([["c2", 2500]]),
    });
    expect(rows.map((r) => r.id)).toEqual(["c1", "c2"]);
    expect(rows[1]).toMatchObject({
      targetCents: 0,
      spentCents: 2500,
      overspent: false,
      overspentCents: 0,
      exceeded: false,
      exceededCents: 0,
      consumedPct: 0,
    });
  });

  it("counts the spending of a category with hasPercent false in the month total", () => {
    const summary = buildMonthlySummary({
      categories: [conforto, nova],
      incomeCents: 500000,
      spentByCategory: new Map([["c1", 1000], ["c2", 2500]]),
    });
    expect(summary.spentCents).toBe(3500);
    expect(summary.balanceCents).toBe(496500);
  });

  it("omits a deleted category with hasPercent false and no spending", () => {
    const { rows } = buildMonthlySummary({
      categories: [conforto, { ...nova, deleted: true }],
      incomeCents: 500000,
      spentByCategory: new Map([["c1", 1000]]),
    });
    expect(rows.map((r) => r.id)).toEqual(["c1"]);
  });

  it("keeps a deleted category with hasPercent false and spending, at target 0", () => {
    const { rows } = buildMonthlySummary({
      categories: [conforto, { ...nova, deleted: true }],
      incomeCents: 500000,
      spentByCategory: new Map([["c2", 2500]]),
    });
    expect(rows.map((r) => r.id)).toEqual(["c1", "c2"]);
    expect(rows[1]).toMatchObject({ targetCents: 0, spentCents: 2500, overspent: false });
  });

  it("keeps a deleted category that has a percent in force", () => {
    const { rows } = buildMonthlySummary({
      categories: [{ ...conforto, deleted: true }],
      incomeCents: 500000,
      spentByCategory: new Map(),
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].targetCents).toBe(500000);
  });

  it("treats an omitted hasPercent as true", () => {
    const { rows } = buildMonthlySummary({
      categories: [conforto],
      incomeCents: 500000,
      spentByCategory: new Map(),
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].targetCents).toBe(500000);
  });

  it("does not change the total spent when a category has no percent and no spending", () => {
    const summary = buildMonthlySummary({
      categories: [conforto, nova],
      incomeCents: 500000,
      spentByCategory: new Map([["c1", 1000]]),
    });
    expect(summary.spentCents).toBe(1000);
    expect(summary.balanceCents).toBe(499000);
  });
});

describe("buildMonthlySummary with investment categories", () => {
  const base = { id: "c1", name: "Liberdade Financeira", percentMicro: 30000000, color: 1, subcategories: [] };
  const summarize = (spentCents: number, isInvestment?: boolean, incomeCents = 500000) =>
    buildMonthlySummary({
      categories: [{ ...base, isInvestment }],
      incomeCents,
      spentByCategory: new Map([["c1", spentCents]]),
    }).rows[0];

  it("an expense above the target is overspent and not exceeded", () => {
    expect(summarize(160000, false)).toMatchObject({
      overspent: true,
      overspentCents: 10000,
      exceeded: false,
      exceededCents: 0,
    });
  });

  it("an investment above the target is exceeded and not overspent", () => {
    expect(summarize(160000, true)).toMatchObject({
      overspent: false,
      overspentCents: 0,
      exceeded: true,
      exceededCents: 10000,
    });
  });

  it.each([
    ["equal to", 150000],
    ["below", 100000],
  ])("an investment with spending %s the target is neither overspent nor exceeded", (_, spent) => {
    expect(summarize(spent, true)).toMatchObject({
      overspent: false,
      overspentCents: 0,
      exceeded: false,
      exceededCents: 0,
    });
  });

  it("an investment with target 0 and spending 5000 is exceeded by 5000", () => {
    expect(summarize(5000, true, 0)).toMatchObject({
      targetCents: 0,
      overspent: false,
      exceeded: true,
      exceededCents: 5000,
    });
  });

  it("an omitted isInvestment behaves as an expense", () => {
    expect(summarize(160000)).toMatchObject({ overspent: true, exceeded: false });
  });
});

describe("formatRemaining", () => {
  const nbsp = "\u00a0";
  const row = (targetCents: number, spentCents: number, isInvestment: boolean) =>
    buildMonthlySummary({
      categories: [{ id: "c1", name: "X", percentMicro: 100000000, color: 1, subcategories: [], isInvestment }],
      incomeCents: targetCents,
      spentByCategory: new Map([["c1", spentCents]]),
    }).rows[0];

  it("shows an exceeded investment with a plus sign", () => {
    expect(formatRemaining(row(183918, 300000, true))).toBe(`+R$${nbsp}1.160,82`);
  });

  it("shows an overspent expense with a minus sign", () => {
    expect(formatRemaining(row(37782, 100000, false))).toBe(`-R$${nbsp}622,18`);
  });

  it("shows a category within target without a prefix", () => {
    expect(formatRemaining(row(187800, 136890, false))).toBe(`R$${nbsp}509,10`);
  });

  it.each([true, false])("shows spending equal to the target as zero without a prefix (investment: %s)", (inv) => {
    expect(formatRemaining(row(10000, 10000, inv))).toBe(`R$${nbsp}0,00`);
  });

  it("shows a one-cent excess as +R$ 0,01", () => {
    expect(formatRemaining(row(10000, 10001, true))).toBe(`+R$${nbsp}0,01`);
  });

  it("shows a 5000 excess over a zero target as +R$ 50,00", () => {
    expect(formatRemaining(row(0, 5000, true))).toBe(`+R$${nbsp}50,00`);
  });
});

describe("resolveCategoryTargets", () => {
  const base = { id: "c1", name: "Aluguel", percentMicro: 0, color: 1, subcategories: [] };

  it("a non-adjustment category with a resolved fixed amount ignores income changes", () => {
    const cat = { ...base, fixedCentsResolved: 120000 };
    expect(resolveCategoryTargets([cat], 500000)).toEqual([{ targetCents: 120000, adjustmentClamped: false }]);
    expect(resolveCategoryTargets([cat], 200000)).toEqual([{ targetCents: 120000, adjustmentClamped: false }]);
    expect(resolveCategoryTargets([cat], 0)).toEqual([{ targetCents: 120000, adjustmentClamped: false }]);
  });

  it("the adjustment category is income minus the sum of the other categories' fixed targets", () => {
    const fixed = { ...base, id: "c1", fixedCentsResolved: 120000 };
    const adjustment = { ...base, id: "c2", isAdjustment: true };
    expect(resolveCategoryTargets([fixed, adjustment], 500000)).toEqual([
      { targetCents: 120000, adjustmentClamped: false },
      { targetCents: 380000, adjustmentClamped: false },
    ]);
  });

  it("the adjustment category recomputes every call as income changes", () => {
    const fixed = { ...base, id: "c1", fixedCentsResolved: 120000 };
    const adjustment = { ...base, id: "c2", isAdjustment: true };
    expect(resolveCategoryTargets([fixed, adjustment], 200000)[1]).toEqual({
      targetCents: 80000,
      adjustmentClamped: false,
    });
    expect(resolveCategoryTargets([fixed, adjustment], 900000)[1]).toEqual({
      targetCents: 780000,
      adjustmentClamped: false,
    });
  });

  it("clamps the adjustment category to 0 and flags adjustmentClamped when the fixed sum exceeds income", () => {
    const fixed = { ...base, id: "c1", fixedCentsResolved: 120000 };
    const adjustment = { ...base, id: "c2", isAdjustment: true };
    expect(resolveCategoryTargets([fixed, adjustment], 100000)[1]).toEqual({
      targetCents: 0,
      adjustmentClamped: true,
    });
  });

  it("a category without a resolved fixed amount falls back to the legacy percent allocation, identical to allocateCents", () => {
    const legacy = { ...base, percentMicro: 30000000 };
    expect(resolveCategoryTargets([legacy], 500000)).toEqual([
      { targetCents: allocateCents(500000, 30000000), adjustmentClamped: false },
    ]);
  });
});

describe("buildMonthlySummary with fixed amounts and an adjustment category", () => {
  const aluguel = {
    id: "c1",
    name: "Aluguel",
    percentMicro: 0,
    color: 1,
    subcategories: [],
    fixedCentsResolved: 120000,
  };
  const lazer = { id: "c2", name: "Lazer", percentMicro: 0, color: 2, subcategories: [], isAdjustment: true };

  it("a fixed category's target does not move when income changes, only the adjustment category's does", () => {
    const low = buildMonthlySummary({
      categories: [aluguel, lazer],
      incomeCents: 500000,
      spentByCategory: new Map(),
    });
    const high = buildMonthlySummary({
      categories: [aluguel, lazer],
      incomeCents: 900000,
      spentByCategory: new Map(),
    });
    expect(low.rows[0].targetCents).toBe(120000);
    expect(high.rows[0].targetCents).toBe(120000);
    expect(low.rows[1].targetCents).toBe(380000);
    expect(high.rows[1].targetCents).toBe(780000);
  });

  it("flags adjustmentClamped on the adjustment row and clamps it to 0 when fixed amounts exceed income", () => {
    const { rows } = buildMonthlySummary({
      categories: [aluguel, lazer],
      incomeCents: 100000,
      spentByCategory: new Map(),
    });
    expect(rows[1]).toMatchObject({ targetCents: 0, adjustmentClamped: true });
    expect(rows[0]).toMatchObject({ adjustmentClamped: false });
  });

  it("a category without category_fixed/category_adjustment versions falls back to the legacy percent target, same as before this feature", () => {
    const legacy = { id: "c3", name: "Conforto", percentMicro: 30000000, color: 3, subcategories: [] };
    const { rows } = buildMonthlySummary({
      categories: [legacy],
      incomeCents: 500000,
      spentByCategory: new Map([["c3", 1000]]),
    });
    expect(rows[0]).toMatchObject({ targetCents: allocateCents(500000, 30000000), adjustmentClamped: false });
  });

  it("still reports remainingCents/overspent/exceeded correctly off the resolved target", () => {
    const { rows } = buildMonthlySummary({
      categories: [aluguel],
      incomeCents: 500000,
      spentByCategory: new Map([["c1", 160000]]),
    });
    expect(rows[0]).toMatchObject({
      targetCents: 120000,
      remainingCents: -40000,
      overspent: true,
      overspentCents: 40000,
      exceeded: false,
    });
  });
});
