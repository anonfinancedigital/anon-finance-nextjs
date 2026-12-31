import { describe, expect, it } from "vitest";
import { categorySetSchema } from "./category";

const ID = "7d9e1f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a";

const set = (...amounts: string[]) =>
  amounts.map((fixedCents, i) => ({ name: `Cat ${i + 1}`, fixedCents, color: i + 1 }));

/** Issues as "path → message" pairs, path joined with ".". */
function issues(input: unknown) {
  const result = categorySetSchema.safeParse(input);
  expect(result.success).toBe(false);
  if (result.success) return [];
  return result.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));
}

describe("categorySetSchema isInvestment", () => {
  const one = (extra: Record<string, unknown>) => [{ name: "Tudo", fixedCents: "100", color: 1, ...extra }];

  it("defaults to false when the field is missing", () => {
    expect(categorySetSchema.parse(one({}))[0].isInvestment).toBe(false);
  });

  it.each([[true], [false]])("keeps %s in the output", (value) => {
    expect(categorySetSchema.parse(one({ isInvestment: value }))[0].isInvestment).toBe(value);
  });

  it("rejects a non-boolean value", () => {
    expect(categorySetSchema.safeParse(one({ isInvestment: "sim" })).success).toBe(false);
  });
});

describe("categorySetSchema isAdjustment", () => {
  const one = (extra: Record<string, unknown>) => [{ name: "Tudo", fixedCents: "100", color: 1, ...extra }];

  it("defaults to false when the field is missing", () => {
    expect(categorySetSchema.parse(one({}))[0].isAdjustment).toBe(false);
  });

  it("rejects a non-boolean value", () => {
    expect(categorySetSchema.safeParse(one({ isAdjustment: "sim" })).success).toBe(false);
  });

  it("the adjustment category does not need fixedCents: its amount is always null (derived)", () => {
    const [first] = categorySetSchema.parse([{ name: "Ajuste", color: 1, isAdjustment: true }]);
    expect(first).toMatchObject({ isAdjustment: true, fixedCents: null });
  });

  it("ignores fixedCents sent for the adjustment category (always derived, never stored)", () => {
    const [first] = categorySetSchema.parse([
      { name: "Ajuste", fixedCents: "999", color: 1, isAdjustment: true },
    ]);
    expect(first.fixedCents).toBeNull();
  });

  it("rejects a set with two categories marked isAdjustment with the spec message", () => {
    expect(
      issues([
        { name: "A", color: 1, isAdjustment: true },
        { name: "B", color: 2, isAdjustment: true },
      ]),
    ).toEqual([{ path: "", message: "Apenas uma categoria pode ser a categoria de ajuste" }]);
  });

  it("accepts a set with zero adjustment categories (the income-sum check lives client-side, not here)", () => {
    expect(categorySetSchema.safeParse(set("10", "999999")).success).toBe(true);
  });
});

describe("categorySetSchema", () => {
  it("converts a valid set into { name, fixedCents }[] in cents, keeping an existing id", () => {
    const input = set("30", "30,50", "10", "10", "20");
    input[0] = { ...input[0], id: ID } as (typeof input)[0];
    expect(categorySetSchema.parse(input)).toEqual([
      { id: ID, name: "Cat 1", fixedCents: 3000, color: 1, isInvestment: false, isAdjustment: false, subcategories: [] },
      { name: "Cat 2", fixedCents: 3050, color: 2, isInvestment: false, isAdjustment: false, subcategories: [] },
      { name: "Cat 3", fixedCents: 1000, color: 3, isInvestment: false, isAdjustment: false, subcategories: [] },
      { name: "Cat 4", fixedCents: 1000, color: 4, isInvestment: false, isAdjustment: false, subcategories: [] },
      { name: "Cat 5", fixedCents: 2000, color: 5, isInvestment: false, isAdjustment: false, subcategories: [] },
    ]);
  });

  it("accepts a fixed amount of zero (R$ 0,00 is a valid fixed amount)", () => {
    expect(categorySetSchema.parse(set("0"))[0].fixedCents).toBe(0);
  });

  it("rejects a missing fixedCents for a non-adjustment category with an error on the item", () => {
    expect(issues([{ name: "Lazer", color: 1 }])).toEqual([
      { path: "0.fixedCents", message: "Informe o valor previsto" },
    ]);
  });

  it.each([["-1"], ["abc"], ["1,234"]])("rejects fixedCents %j with an error on the item", (bad) => {
    const result = issues([{ name: "Lazer", fixedCents: bad, color: 1 }, ...set("50")]);
    expect(result.map((i) => i.path)).toEqual(["0.fixedCents"]);
  });

  it.each([[1], [2], [3], [4], [5], [6], [7], [8]])("accepts color %i", (color) => {
    const [first] = categorySetSchema.parse([{ name: "Tudo", fixedCents: "100", color }]);
    expect(first.color).toBe(color);
  });

  it.each([[0], [9], [2.5], ["3"]])(
    "rejects color %j with \"Cor inválida\" on the item",
    (color) => {
      expect(issues([...set("50"), { name: "Lazer", fixedCents: "50", color }])).toEqual([
        { path: "1.color", message: "Cor inválida" },
      ]);
    },
  );

  it("rejects an item without the color key with \"Cor inválida\"", () => {
    expect(issues([{ name: "Tudo", fixedCents: "100" }])).toEqual([
      { path: "0.color", message: "Cor inválida" },
    ]);
  });

  it("accepts a set whose fixed amounts do not sum to anything in particular (no income-sum rule here)", () => {
    expect(categorySetSchema.safeParse(set("30", "30", "10", "10", "20", "5")).success).toBe(true);
  });

  it("rejects duplicate names (Lazer/lazer) on the repeated item plus a set-level message", () => {
    const result = issues([
      { name: "Lazer", fixedCents: "50", color: 1 },
      { name: "lazer", fixedCents: "50", color: 2 },
    ]);
    expect(result.map((i) => i.path)).toEqual(["1.name", ""]);
  });

  describe("subcategories", () => {
    const withSubs = (subcategories: unknown) => [
      { name: "Conforto", fixedCents: "50", color: 1, subcategories },
      { name: "Lazer", fixedCents: "50", color: 2 },
    ];

    it("accepts valid subcategories, keeping an existing id and trimming names", () => {
      const [first] = categorySetSchema.parse(
        withSubs([{ id: ID, name: "  Restaurante " }, { name: "Streaming" }]),
      );
      expect(first.subcategories).toEqual([
        { id: ID, name: "Restaurante" },
        { name: "Streaming" },
      ]);
    });

    it("defaults to no subcategories when the payload omits them", () => {
      expect(categorySetSchema.parse(set("100"))[0].subcategories).toEqual([]);
    });

    it("reports an invalid name at [i, subcategories, j, name]", () => {
      expect(issues(withSubs([{ name: "Ok" }, { name: "  " }]))).toEqual([
        { path: "0.subcategories.1.name", message: "Informe o nome da subcategoria" },
        { path: "", message: "Corrija os nomes das categorias" },
      ]);
    });

    it("reports a repeated name at the repeated subcategory", () => {
      expect(issues(withSubs([{ name: "Restaurante" }, { name: "restaurante" }]))[0]).toEqual({
        path: "0.subcategories.1.name",
        message: "Já existe uma subcategoria com esse nome nesta categoria",
      });
    });

    it("reports more than 30 subcategories at [i, subcategories]", () => {
      const many = Array.from({ length: 31 }, (_, k) => ({ name: `Sub ${k}` }));
      expect(issues(withSubs(many))[0]).toEqual({
        path: "0.subcategories",
        message: "Máximo de 30 subcategorias por categoria",
      });
    });

    it("rejects a subcategory id that is not a uuid", () => {
      expect(issues(withSubs([{ id: "abc", name: "Restaurante" }]))).toEqual([
        { path: "0.subcategories.0.id", message: "Identificador inválido" },
      ]);
    });
  });
});

describe("categorySetSchema empty set", () => {
  it("accepts an empty set, which removes every category", () => {
    expect(categorySetSchema.safeParse([])).toMatchObject({ success: true, data: [] });
  });

  it("accepts a single category with any fixed amount (no sum rule for a non-empty set)", () => {
    expect(categorySetSchema.safeParse(set("40")).success).toBe(true);
  });
});
