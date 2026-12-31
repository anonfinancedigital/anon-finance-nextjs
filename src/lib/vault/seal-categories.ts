import { encryptField } from "@/lib/crypto/aead";
import { centsCodec, microCodec, textCodec } from "@/lib/crypto/fields";
import type { AdjustmentVersion, FixedVersion } from "@/lib/domain/fixed-history";
import { resolveAdjustment, resolveFixed } from "@/lib/domain/fixed-history";
import { currentMonth } from "@/lib/domain/month";
import { monthStartOf, type PercentVersion, resolvePercent } from "@/lib/domain/percent-history";
import { fieldAad } from "./seal";
import type { CategorySetDto } from "./types";

/** One category of the editor, already validated (`validateCategorySet`). No `id` = new. */
export type CategoryDraft = {
  id?: string;
  name: string;
  percentMicro: number;
  color: number;
  /** Omitted means false. */
  isInvestment?: boolean;
  /** Fixed amount for a non-adjustment category; ignored (never sealed) when `isAdjustment` is true. */
  fixedCents?: number;
  /** The single category that absorbs income variation. Omitted means false. */
  isAdjustment?: boolean;
  /** No `id` = new. Subcategories left out are removed by the server. */
  subcategories?: { id?: string; name: string }[];
};

/**
 * Seals the whole category set. A new category gets a client id (`clientId`, no `id`); every
 * subcategory leaves with an `id` (a new one gets a fresh uuid), so each name is sealed with the AAD
 * of its own row. `percentChange`/`fixedChange` (in force from the current month of
 * America/Sao_Paulo) are sent only for a new category or when the value differs from the version in
 * force this month, taken from `current`/`currentFixed` (versions of the existing categories by id).
 * The adjustment category never gets a `fixedChange` (its amount is always derived, never stored).
 * `adjustmentChange` is sent only when the resolved flag in force this month differs from
 * `item.isAdjustment`, taken from `currentAdjustment`.
 */
export async function sealCategorySet(
  dek: CryptoKey,
  userId: string,
  items: CategoryDraft[],
  current: ReadonlyMap<string, PercentVersion[]>,
  now: Date,
  currentFixed: ReadonlyMap<string, FixedVersion[]> = new Map(),
  currentAdjustment: ReadonlyMap<string, AdjustmentVersion[]> = new Map(),
): Promise<CategorySetDto> {
  const fromMonth = monthStartOf(currentMonth(now));
  const sealed = await Promise.all(
    items.map(async (item) => {
      const rowId = item.id ?? crypto.randomUUID();
      const isAdjustment = item.isAdjustment ?? false;
      const inForce = item.id ? resolvePercent(current.get(item.id) ?? [], fromMonth) : null;
      const inForceFixed = item.id ? resolveFixed(currentFixed.get(item.id) ?? [], fromMonth) : null;
      const inForceAdjustment = item.id ? resolveAdjustment(currentAdjustment.get(item.id) ?? [], fromMonth) : false;
      const needsFixedChange =
        !isAdjustment && typeof item.fixedCents === "number" && inForceFixed !== item.fixedCents;
      const needsAdjustmentChange = inForceAdjustment !== isAdjustment;
      const [nameCt, percentCt, fixedCt, subcategories] = await Promise.all([
        encryptField(dek, textCodec.encode(item.name), fieldAad.categoryName(userId, rowId)),
        inForce === item.percentMicro
          ? null
          : encryptField(dek, microCodec.encode(item.percentMicro), fieldAad.percent(userId, rowId, fromMonth)),
        needsFixedChange
          ? encryptField(dek, centsCodec.encode(item.fixedCents!), fieldAad.fixed(userId, rowId, fromMonth))
          : null,
        Promise.all(
          (item.subcategories ?? []).map(async (sub) => {
            const id = sub.id ?? crypto.randomUUID();
            const nameCt = await encryptField(dek, textCodec.encode(sub.name), fieldAad.subcategoryName(userId, id));
            return { id, nameCt };
          }),
        ),
      ]);
      return {
        ...(item.id !== undefined && { id: item.id }),
        clientId: rowId,
        color: item.color,
        isInvestment: item.isInvestment ?? false,
        nameCt,
        ...(percentCt !== null && { percentChange: { fromMonth, percentCt } }),
        ...(fixedCt !== null && { fixedChange: { fromMonth, fixedCt } }),
        ...(needsAdjustmentChange && { adjustmentChange: { fromMonth, isAdjustment } }),
        subcategories,
      };
    }),
  );
  return { items: sealed };
}
