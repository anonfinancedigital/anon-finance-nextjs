import { describe, expect, it } from "vitest";
import { incomeGap } from "./sum-warning";

describe("incomeGap", () => {
  it("says how much was exceeded, in R$ with a plain space", () => {
    const gap = incomeGap(1_000_100, 1_000_000);
    expect(gap).toEqual({ direction: "over", amount: "R$ 1,00", text: "Passou R$ 1,00" });
    expect(gap.text).not.toContain("\u00a0");
  });

  it("says how much is left to distribute, without a minus sign", () => {
    expect(incomeGap(1_000_000, 1_050_000)).toEqual({
      direction: "under",
      amount: "R$ 500,00",
      text: "Faltam R$ 500,00 para distribuir",
    });
  });

  it("reports a gap of whole reais", () => {
    expect(incomeGap(111_000_000, 100_000_000)).toEqual({
      direction: "over",
      amount: "R$ 110.000,00",
      text: "Passou R$ 110.000,00",
    });
    expect(incomeGap(95_000_000, 100_000_000)).toEqual({
      direction: "under",
      amount: "R$ 50.000,00",
      text: "Faltam R$ 50.000,00 para distribuir",
    });
  });

  it("reports a gap as small as one cent", () => {
    expect(incomeGap(1_000_001, 1_000_000)).toEqual({
      direction: "over",
      amount: "R$ 0,01",
      text: "Passou R$ 0,01",
    });
  });

  it("is exact, with no text, when the sum equals the reference income", () => {
    expect(incomeGap(500_000, 500_000)).toEqual({ direction: "exact", amount: "", text: "" });
  });

  it("is exact at a reference income of 0 with an empty sum", () => {
    expect(incomeGap(0, 0)).toEqual({ direction: "exact", amount: "", text: "" });
  });
});
