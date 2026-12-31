import { describe, expect, it } from "vitest";
import { adjustToIncome } from "./fixed-sum";

describe("adjustToIncome", () => {
  it("raises the row by what the sum lacks (10000 in a 90500 sum against a 100000 income → 19500)", () => {
    expect(adjustToIncome(10000, 90500, 100000)).toEqual({ ok: true, value: 19500 });
  });

  it("lowers the row by the excess (10000 in a 100500 sum against a 100000 income → 9500)", () => {
    expect(adjustToIncome(10000, 100500, 100000)).toEqual({ ok: true, value: 9500 });
  });

  it("fills an empty row (counted as 0) with what is missing", () => {
    expect(adjustToIncome(0, 99000, 100000)).toEqual({ ok: true, value: 1000 });
  });

  it("accepts a result of exactly 0", () => {
    expect(adjustToIncome(0, 100000, 100000)).toEqual({ ok: true, value: 0 });
  });

  it("rejects a result below 0 with an error, leaving the row unresolved", () => {
    expect(adjustToIncome(0, 150000, 100000)).toEqual({ ok: false, error: expect.any(String) });
  });

  it("rejects a result below 0 even when the row itself was positive", () => {
    const r = adjustToIncome(5000, 200000, 100000);
    expect(r.ok).toBe(false);
  });
});
