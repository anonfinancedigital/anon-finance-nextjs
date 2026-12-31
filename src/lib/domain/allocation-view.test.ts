import { describe, expect, it } from "vitest";
import { allocationView } from "./allocation-view";

/** R$ 10.000,00 reference income, round enough to make percent-equivalents land on whole numbers. */
const INCOME = 1_000_000;

describe("allocationView (no adjustment category elected)", () => {
  it("shows only the empty state and a zero progress with no rows", () => {
    expect(allocationView(0, 0, INCOME, false)).toEqual({
      empty: true,
      showBar: false,
      showAdjust: false,
      saveDisabled: false,
      saveHint: null,
      progressValue: 0,
      progressTone: "under",
      progressText: "0% alocado",
    });
  });

  it("flags and blocks saving with one row below the reference income, without the adjust controls", () => {
    expect(allocationView(1, 400_000, INCOME, false)).toEqual({
      empty: false,
      showBar: true,
      showAdjust: false,
      saveDisabled: true,
      saveHint: "Some a receita para salvar",
      progressValue: 40,
      progressTone: "under",
      progressText: "40,00% alocado · faltam R$ 6.000,00 para a receita",
    });
  });

  it("offers the adjust controls from two rows while the sum does not match the income", () => {
    expect(allocationView(2, 400_000, INCOME, false).showAdjust).toBe(true);
  });

  it("hides the adjust controls and the save hint at the reference income, and the bar until something changes", () => {
    const view = allocationView(2, INCOME, INCOME, false);
    expect(view.showBar).toBe(false);
    expect(view.showAdjust).toBe(false);
    expect(view.saveHint).toBeNull();
    expect(view.progressTone).toBe("exact");
    expect(view.progressText).toBe("100% alocado");
  });

  it("shows the bar at the reference income once the rows are dirty, with save allowed", () => {
    expect(allocationView(2, INCOME, INCOME, false, 2, true)).toMatchObject({
      showBar: true,
      saveDisabled: false,
    });
  });

  it("caps the bar at 100 while keeping the real sum and the excess in the text above the income", () => {
    const view = allocationView(1, 1_050_000, INCOME, false);
    expect(view.progressValue).toBe(100);
    expect(view.progressTone).toBe("over");
    expect(view.progressText).toBe("105,00% alocado · R$ 500,00 acima da receita");
  });

  it("keeps the bar, the adjust controls and the save hint above the income with 2+ rows", () => {
    expect(allocationView(2, 1_050_000, INCOME, false)).toMatchObject({
      showBar: true,
      showAdjust: true,
      saveHint: "Some a receita para salvar",
      progressValue: 100,
      progressTone: "over",
    });
  });

  it("treats a cleared amount on a single row as 0% with the bar", () => {
    const view = allocationView(1, 0, INCOME, false);
    expect(view.showBar).toBe(true);
    expect(view.progressText).toBe("0% alocado · faltam R$ 10.000,00 para a receita");
  });

  it("keeps the precision of a sum just one cent below the income", () => {
    expect(allocationView(3, INCOME - 1, INCOME, false).progressText).toBe(
      "99,9999% alocado · faltam R$ 0,01 para a receita",
    );
  });

  it("shows an enabled save with no hint when the last saved category was removed", () => {
    expect(allocationView(0, 0, INCOME, false, 1, true)).toEqual({
      empty: true,
      showBar: true,
      showAdjust: false,
      saveDisabled: false,
      saveHint: null,
      progressValue: 0,
      progressTone: "under",
      progressText: "0% alocado",
    });
  });

  it("keeps the bar hidden with no rows when nothing is saved", () => {
    expect(allocationView(0, 0, INCOME, false, 0, true).showBar).toBe(false);
  });

  it("requires the full income again once a row is added after removing the last saved category", () => {
    expect(allocationView(1, 0, INCOME, false, 1, true)).toMatchObject({
      showBar: true,
      saveDisabled: true,
      saveHint: "Some a receita para salvar",
    });
  });

  it("enables save at exactly the income and disables it one cent short", () => {
    expect(allocationView(2, INCOME, INCOME, false).saveDisabled).toBe(false);
    expect(allocationView(2, INCOME - 1, INCOME, false).saveDisabled).toBe(true);
  });
});

describe("allocationView progress text (no adjustment category elected)", () => {
  it("reads the example from the screen: above the income", () => {
    expect(allocationView(6, 1_049_600, INCOME, false).progressText).toBe(
      "104,96% alocado · R$ 496,00 acima da receita",
    );
  });

  it("reads below the income", () => {
    expect(allocationView(6, 950_400, INCOME, false).progressText).toBe(
      "95,04% alocado · faltam R$ 496,00 para a receita",
    );
  });
});

describe("allocationView (adjustment category elected)", () => {
  it("is always complete, with save never blocked and the adjust controls never shown, even when the fixed sum exceeds the income", () => {
    expect(allocationView(2, 1_050_000, INCOME, true)).toMatchObject({
      saveDisabled: false,
      showAdjust: false,
      saveHint: null,
      progressTone: "exact",
      progressText: "100% alocado",
    });
  });

  it("is always complete when the fixed sum is below the income (the adjustment category absorbs the rest)", () => {
    expect(allocationView(2, 400_000, INCOME, true)).toMatchObject({
      saveDisabled: false,
      showAdjust: false,
      saveHint: null,
      progressTone: "exact",
    });
  });

  it("is always complete even when the non-adjustment sum is 0 (everything funneled to the adjustment category)", () => {
    expect(allocationView(1, 0, INCOME, true)).toMatchObject({
      saveDisabled: false,
      showAdjust: false,
      saveHint: null,
      progressTone: "exact",
      progressText: "100% alocado",
    });
  });

  it("never shows the adjust controls, regardless of row count", () => {
    expect(allocationView(5, 400_000, INCOME, true).showAdjust).toBe(false);
  });
});
