import { z } from "zod";
import { validateCategorySet } from "@/lib/domain/budget";
import { isCategoryColor } from "@/lib/domain/color";
import { parseBRL } from "@/lib/domain/money";

// Optional input key so callers type-check without it; a missing color is rejected like any other.
const color = z
  .unknown()
  .optional()
  .transform((input, ctx) => {
    if (!isCategoryColor(input)) {
      ctx.addIssue({ code: "custom", message: "Cor inválida" });
      return z.NEVER;
    }
    return input;
  });

const subcategory = z.object({
  id: z.uuid({ error: "Identificador inválido" }).optional(),
  name: z.string({ error: "Informe o nome da subcategoria" }).trim(),
});

const item = z
  .object({
    id: z.uuid({ error: "Identificador inválido" }).optional(),
    name: z.string({ error: "Informe o nome da categoria" }).trim(),
    // String input of the "Valor previsto (R$)" field; required unless the category is the
    // adjustment one (its amount is always derived, never typed - FIXALOC-01/FIXALOC-05).
    fixedCents: z.string().optional(),
    color,
    isInvestment: z.boolean().default(false),
    isAdjustment: z.boolean().default(false),
    subcategories: z.array(subcategory).default([]),
  })
  .transform(({ fixedCents, ...rest }, ctx) => {
    if (rest.isAdjustment) return { ...rest, fixedCents: null };
    if (fixedCents === undefined) {
      ctx.addIssue({ code: "custom", path: ["fixedCents"], message: "Informe o valor previsto" });
      return z.NEVER;
    }
    const result = parseBRL(fixedCents, { allowZero: true });
    if (!result.ok) {
      ctx.addIssue({ code: "custom", path: ["fixedCents"], message: result.error });
      return z.NEVER;
    }
    return { ...rest, fixedCents: result.value };
  });

/**
 * Whole category set: items parsed first, then the set rules (at most one `isAdjustment`, unique
 * names, subcategory names). Whether the fixed amounts sum to the reference income is not checked
 * here (see `validateCategorySet`'s doc comment).
 */
export const categorySetSchema = z.array(item).superRefine((items, ctx) => {
  // An empty set removes every category: there is nothing to cross-check.
  if (items.length === 0) return;
  // An item that failed its own parsing was not transformed (no fixedCents): its issues are
  // already reported, so the set rules would only add noise.
  if (items.some((i) => typeof i.fixedCents !== "number" && i.fixedCents !== null)) return;
  const result = validateCategorySet(
    items.map((i) => ({ name: i.name, isAdjustment: i.isAdjustment, subcategories: i.subcategories })),
  );
  if (result.ok) return;

  for (const [key, message] of Object.entries(result.fieldErrors ?? {})) {
    // "0.subcategories.2.name" → [0, "subcategories", 2, "name"]
    const path = key.split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part));
    ctx.addIssue({ code: "custom", path, message });
  }
  ctx.addIssue({ code: "custom", path: [], message: result.error });
});

export type CategorySetInput = z.output<typeof categorySetSchema>;
