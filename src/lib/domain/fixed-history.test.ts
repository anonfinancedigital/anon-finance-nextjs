import { describe, expect, it } from "vitest";
import { resolveAdjustment, resolveFixed } from "./fixed-history";

const fixedVersions = [
  { fromMonth: "0001-01-01", fixedCents: 50_000 },
  { fromMonth: "2026-03-01", fixedCents: 40_000 },
  { fromMonth: "2026-06-01", fixedCents: 30_000 },
];

describe("resolveFixed", () => {
  it("uses the sentinel version for any month before the next one", () => {
    expect(resolveFixed(fixedVersions, "2020-01-01")).toBe(50_000);
    expect(resolveFixed(fixedVersions, "0001-01-01")).toBe(50_000);
  });

  it("uses a version in the month it starts", () => {
    expect(resolveFixed(fixedVersions, "2026-03-01")).toBe(40_000);
  });

  it("keeps the previous version in the month before a version starts", () => {
    expect(resolveFixed(fixedVersions, "2026-05-01")).toBe(40_000);
  });

  it("returns null before the first version", () => {
    expect(resolveFixed([{ fromMonth: "2026-03-01", fixedCents: 10_000 }], "2026-02-01")).toBeNull();
  });

  it("returns null without versions", () => {
    expect(resolveFixed([], "2026-03-01")).toBeNull();
  });

  it("uses the last version for a future month (a version set in the past never re-applies ahead of a later one)", () => {
    expect(resolveFixed(fixedVersions, "2030-12-01")).toBe(30_000);
  });

  it("does not depend on the input order", () => {
    const shuffled = [fixedVersions[2], fixedVersions[0], fixedVersions[1]];
    expect(resolveFixed(shuffled, "2026-04-01")).toBe(40_000);
    expect(resolveFixed(shuffled, "2026-06-01")).toBe(30_000);
    expect(resolveFixed(shuffled, "2025-01-01")).toBe(50_000);
  });
});

const adjustmentVersions = [
  { fromMonth: "0001-01-01", isAdjustment: false },
  { fromMonth: "2026-03-01", isAdjustment: true },
  { fromMonth: "2026-06-01", isAdjustment: false },
];

describe("resolveAdjustment", () => {
  it("uses the sentinel version for any month before the next one", () => {
    expect(resolveAdjustment(adjustmentVersions, "2020-01-01")).toBe(false);
    expect(resolveAdjustment(adjustmentVersions, "0001-01-01")).toBe(false);
  });

  it("uses a version in the month it starts", () => {
    expect(resolveAdjustment(adjustmentVersions, "2026-03-01")).toBe(true);
  });

  it("keeps the previous version in the month before a version starts", () => {
    expect(resolveAdjustment(adjustmentVersions, "2026-05-01")).toBe(true);
  });

  it("returns false (not undefined/null) before the first version", () => {
    expect(resolveAdjustment([{ fromMonth: "2026-03-01", isAdjustment: true }], "2026-02-01")).toBe(false);
  });

  it("returns false without any version (no adjustment category elected)", () => {
    expect(resolveAdjustment([], "2026-03-01")).toBe(false);
  });

  it("uses the last version for a future month", () => {
    expect(resolveAdjustment(adjustmentVersions, "2030-12-01")).toBe(false);
  });

  it("does not depend on the input order", () => {
    const shuffled = [adjustmentVersions[2], adjustmentVersions[0], adjustmentVersions[1]];
    expect(resolveAdjustment(shuffled, "2026-04-01")).toBe(true);
    expect(resolveAdjustment(shuffled, "2026-06-01")).toBe(false);
    expect(resolveAdjustment(shuffled, "2025-01-01")).toBe(false);
  });
});
