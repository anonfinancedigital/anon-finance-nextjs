"use client";

import { AlertCircleIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { saveCategoriesSealed } from "@/actions/categories-sealed";
import { AllocationProgress } from "@/components/allocation-progress";
import { CategorySquare } from "@/components/category-card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InputAffix } from "@/components/input-affix";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ReferenceIncomeCard } from "@/components/reference-income-card";
import { SubcategoryEditor, type SubcategoryRow } from "@/components/subcategory-editor";
import { SumStatusBar } from "@/components/sum-status-bar";
import { useVault } from "@/components/vault-provider";
import { type ActionResult, invalidInput, SAVE_FAILED } from "@/lib/action-result";
import { allocationView } from "@/lib/domain/allocation-view";
import { adjustToIncome } from "@/lib/domain/fixed-sum";
import { type Category, resolveCategoryTargets } from "@/lib/domain/budget";
import { categoryDisplayName } from "@/lib/domain/category-label";
import { CATEGORY_COLORS, colorVar, nextFreeColor } from "@/lib/domain/color";
import { formatBRL, parseBRL } from "@/lib/domain/money";
import { currentMonth } from "@/lib/domain/month";
import { formatPercentFixed, MICRO_PER_PERCENT, microFromCents } from "@/lib/domain/percent";
import { monthStartOf } from "@/lib/domain/percent-history";
import { categorySetSchema } from "@/lib/validation/category";
import { type CategoryDraft, sealCategorySet } from "@/lib/vault/seal-categories";

type Row = {
  key: string;
  id?: string;
  name: string;
  /** Percent in force before this feature; kept only as this row's fallback target until it gets a fixed amount (legacy path), never shown as editable. */
  percentMicro: number;
  /**
   * Fixed amount (R$, in cents) pinned by the user or already resolved from a saved version; null
   * keeps the legacy percent-based fallback target. The single source of truth for the row - the
   * percent shown is always derived from it, never the other way around.
   */
  fixedCents: number | null;
  /** Text typed in the amount field; shown as is until it loses focus. */
  amountText?: string;
  color: number;
  isInvestment: boolean;
  /** The single category that absorbs income variation; its amount is always derived, never typed. */
  isAdjustment: boolean;
  subcategories: SubcategoryRow[];
};

/** Row with the largest valid amount (first on a tie) chosen to absorb the gap by default, in cents. */
function defaultAdjustOption(options: { key: string; cents: number | null }[]): string | null {
  const valid = options.filter((o): o is { key: string; cents: number } => o.cents !== null);
  if (valid.length === 0) return options[0]?.key ?? null;
  return valid.reduce((best, o) => (o.cents > best.cents ? o : best)).key;
}

/**
 * Effective adjust target for a stored choice (a stable row key): the choice itself while that row
 * still exists, otherwise the row with the largest valid amount (the first row when none is valid),
 * or null without rows. Cents equivalent of the retired `resolveAdjustKey` (micro-percent).
 */
function resolveAdjustTarget(choice: string | null, options: { key: string; cents: number | null }[]): string | null {
  if (choice !== null && options.some((o) => o.key === choice)) return choice;
  return defaultAdjustOption(options);
}

/** Column widths shared by the header row and the category rows so they line up. */
const COL_PERCENT = "sm:w-28";
const COL_AMOUNT = "sm:w-36";
const COL_INVESTMENT = "sm:w-24";
const COL_ADJUSTMENT = "sm:w-32";
/** Same width as the subcategory toggle in `CategoryCard` (w-32). */
const COL_COUNT = "w-32";
/** Visible only below sm, where the column header row is hidden. */
const MOBILE_LABEL = "mb-1 block text-xs text-muted-foreground sm:hidden";
/** The trash button is `size-8`, the same width. */
const COL_ACTION = "w-8";

const amountField = (cents: number) => formatBRL(cents).replace(/^R\$\s*/, "");

const toRow = (c: Category): Row => ({
  key: c.id,
  id: c.id,
  name: c.name,
  percentMicro: c.percentMicro,
  fixedCents: c.fixedCentsResolved ?? null,
  color: c.color,
  isInvestment: c.isInvestment ?? false,
  isAdjustment: c.isAdjustment ?? false,
  subcategories: c.subcategories.map((s) => ({ key: s.id, id: s.id, name: s.name })),
});

/** The sealed action keys name errors by `nameCt` ("0.subcategories.2.nameCt"); the fields show them by `name`. */
function byNameField(result: ActionResult): ActionResult {
  if (result.ok || !result.fieldErrors) return result;
  const fieldErrors = Object.fromEntries(
    Object.entries(result.fieldErrors).map(([key, message]) => [key.replace(/nameCt$/, "name"), message]),
  );
  return { ...result, fieldErrors };
}

/** Shows only the chosen color; clicking it opens a dialog with the whole palette. */
function ColorPicker({
  label,
  name,
  groupName,
  value,
  errorId,
  onChange,
}: {
  label: string;
  /** Category name, for the initial shown in the square. */
  name: string;
  groupName: string;
  value: number;
  /** Id of the row's color error message, when there is one. */
  errorId?: string;
  onChange: (color: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = CATEGORY_COLORS.find((c) => c.value === value);

  return (
    <>
      <button
        type="button"
        aria-label={`${label}: ${current?.name ?? "nenhuma"}`}
        title={current?.name}
        aria-describedby={errorId}
        onClick={() => setOpen(true)}
        className="cursor-pointer rounded-lg outline-none transition-shadow hover:ring-2 hover:ring-foreground/30 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <CategorySquare name={name} color={value} />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle>Escolher cor</DialogTitle>
            <DialogDescription>{label}</DialogDescription>
          </DialogHeader>
          <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-3 py-2">
            {CATEGORY_COLORS.map((c) => (
              <input
                key={c.value}
                type="radio"
                name={groupName}
                value={c.value}
                aria-label={c.name}
                title={c.name}
                checked={value === c.value}
                onChange={() => {
                  onChange(c.value);
                  setOpen(false);
                }}
                style={{ backgroundColor: colorVar(c.value) }}
                className="size-8 cursor-pointer appearance-none rounded-full outline-none ring-offset-2 ring-offset-background checked:ring-2 checked:ring-foreground focus-visible:ring-2 focus-visible:ring-ring"
              />
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Shown instead of the table when there are no category rows. */
function EmptyAllocation({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="w-full space-y-4 rounded-2xl border border-border bg-card px-4 py-6 shadow-lg">
      <p className="text-sm text-muted-foreground">
        Você ainda não tem categorias. Crie a primeira para começar a distribuir sua receita.
      </p>
      <Button type="button" onClick={onAdd}>
        Adicionar primeira categoria
      </Button>
    </div>
  );
}

/**
 * Editable category set with a live sum; saving is blocked until the sum is exactly 100%.
 * A reference income (starts from `initialIncome`; local state only, never saved) previews each category's amount in R$.
 */
export function CategoryEditor({
  categories,
  initialIncome = "",
}: {
  categories: Category[];
  /** Starting text of the reference income, e.g. the month income. */
  initialIncome?: string;
}) {
  const router = useRouter();
  const { dek, userId } = useVault();
  const [rows, setRows] = useState<Row[]>(() => categories.map(toRow));
  const [result, setResult] = useState<ActionResult | null>(null);
  // Kept apart from the rows so it survives the reset after a save.
  const [income, setIncome] = useState(initialIncome);
  const [adjustError, setAdjustError] = useState<string | null>(null);
  // Row the user picked to absorb the gap in the status bar; the default is resolved from the rows.
  const [adjustChoice, setAdjustChoice] = useState<string | null>(null);
  // Row waiting for the removal confirmation dialog.
  const [removing, setRemoving] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();
  const saveHintId = useId();

  // After a save the server sends the set again (with ids of new categories): start from it.
  const [shown, setShown] = useState(categories);
  if (categories !== shown) {
    setShown(categories);
    setRows(categories.map(toRow));
  }

  const comparable = (list: Row[]) =>
    JSON.stringify(
      list.map(({ id, name, fixedCents, color, isInvestment, isAdjustment, subcategories }) => [
        id,
        name,
        fixedCents,
        color,
        isInvestment,
        isAdjustment,
        subcategories.map((sub) => [sub.id, sub.name]),
      ]),
    );
  const dirty = comparable(rows) !== comparable(categories.map(toRow));

  const parsedIncome = income.trim() === "" ? null : parseBRL(income);
  const incomeCents = parsedIncome?.ok ? parsedIncome.value : null;
  // The reference income, or 0 while it is unknown: fixed/adjustment targets still resolve (a fixed
  // amount does not depend on it), only their R$/% display falls back to "—" without a known income.
  const incomeForTargets = incomeCents ?? 0;
  const targetInputs: Category[] = rows.map((r) => ({
    id: r.id ?? r.key,
    name: r.name,
    percentMicro: r.percentMicro,
    color: r.color,
    subcategories: [],
    isInvestment: r.isInvestment,
    fixedCentsResolved: r.fixedCents,
    isAdjustment: r.isAdjustment,
  }));
  const targets = resolveCategoryTargets(targetInputs, incomeForTargets);
  const hasAdjustment = rows.some((r) => r.isAdjustment);
  // Sum of the non-adjustment categories' targets: what the adjustment category (if any) absorbs the gap from.
  const sumCents = rows.reduce((total, r, i) => (r.isAdjustment ? total : total + targets[i].targetCents), 0);
  const totalCents = targets.reduce((total, t) => total + t.targetCents, 0);
  const totalPercent = incomeCents !== null && incomeCents > 0 ? microFromCents(totalCents, incomeCents) : null;

  const view = allocationView(rows.length, sumCents, incomeForTargets, hasAdjustment, categories.length, dirty);
  const adjustOptions = rows.flatMap((r, i) =>
    r.isAdjustment
      ? []
      : [{ key: r.key, label: r.name.trim() || `Categoria ${i + 1}`, cents: targets[i].targetCents }],
  );
  const adjustTarget = view.showAdjust ? resolveAdjustTarget(adjustChoice, adjustOptions) : null;
  const removingRow = removing === null ? null : rows[removing];
  const complete = !view.empty && (hasAdjustment || sumCents === incomeForTargets);
  const fieldErrors = result && !result.ok ? (result.fieldErrors ?? {}) : {};

  function update(index: number, patch: Partial<Row>) {
    setRows((current) => current.map((r, i) => (i === index ? { ...r, ...patch } : r)));
    setResult(null);
    setAdjustError(null);
  }

  /** Makes this row absorb the gap so the sum of non-adjustment rows becomes exactly the reference income. */
  function adjust(key: string) {
    const index = rows.findIndex((r) => r.key === key);
    if (index < 0) return;
    const next = adjustToIncome(targets[index].targetCents, sumCents, incomeForTargets);
    if (!next.ok) {
      setAdjustError(next.error);
      return;
    }
    update(index, { fixedCents: next.value, amountText: undefined });
  }

  function changeAmount(index: number, text: string) {
    const patch: Partial<Row> = { amountText: text };
    const parsed = text.trim() === "" ? null : parseBRL(text, { allowZero: true });
    if (parsed?.ok) patch.fixedCents = parsed.value;
    update(index, patch);
  }

  /** Exclusive toggle: electing a row as the adjustment category automatically unmarks any other. */
  function setAdjustment(index: number, checked: boolean) {
    setRows((current) => current.map((r, i) => ({ ...r, isAdjustment: checked ? i === index : i === index ? false : r.isAdjustment })));
    setResult(null);
    setAdjustError(null);
  }

  function remove(index: number) {
    setRows((current) => current.filter((_, i) => i !== index));
    setResult(null);
    setAdjustError(null);
  }

  function add() {
    setRows((current) => [
      ...current,
      {
        key: crypto.randomUUID(),
        name: "",
        percentMicro: 0,
        fixedCents: null,
        color: nextFreeColor(current.map((r) => r.color)),
        isInvestment: false,
        isAdjustment: false,
        subcategories: [],
      },
    ]);
    setResult(null);
    setAdjustError(null);
  }

  function discard() {
    setRows(categories.map(toRow));
    setResult(null);
    setAdjustError(null);
  }

  function save() {
    // Validated in the browser before sealing, with the messages the server used to give (SIGILO-09).
    const parsedSet = categorySetSchema.safeParse(
      rows.map((row, i) => ({
        id: row.id,
        name: row.name,
        fixedCents: row.isAdjustment
          ? undefined
          : (row.amountText ??
            (row.fixedCents !== null
              ? amountField(row.fixedCents)
              : incomeCents !== null
                ? amountField(targets[i].targetCents)
                : undefined)),
        color: row.color,
        isInvestment: row.isInvestment,
        isAdjustment: row.isAdjustment,
        subcategories: row.subcategories.map((s) => ({ id: s.id, name: s.name })),
      })),
    );
    if (!parsedSet.success) {
      setResult(invalidInput(parsedSet.error));
      return;
    }
    // `percent_micro` is injected unchanged (never edited anymore) so `sealCategorySet` never finds
    // a difference against the version in force and `category_percent` stays frozen, as designed.
    const draftItems: CategoryDraft[] = parsedSet.data.map((item) => ({
      ...(item.id !== undefined && { id: item.id }),
      name: item.name,
      percentMicro: categories.find((c) => c.id === item.id)?.percentMicro ?? 0,
      color: item.color,
      isInvestment: item.isInvestment,
      ...(typeof item.fixedCents === "number" && { fixedCents: item.fixedCents }),
      isAdjustment: item.isAdjustment,
      subcategories: item.subcategories,
    }));
    startTransition(async () => {
      const now = new Date();
      // The percent/fixed amount/adjustment flag shown are the ones in force this month: unchanged
      // ones send no `...Change` (see `sealCategorySet`'s doc comment).
      const fromMonth = monthStartOf(currentMonth(now));
      const inForce = new Map(
        categories
          .filter((c) => c.hasPercent !== false)
          .map((c) => [c.id, [{ fromMonth, percentMicro: c.percentMicro }]]),
      );
      const currentFixed = new Map(
        categories
          .filter((c) => c.fixedCentsResolved !== null && c.fixedCentsResolved !== undefined)
          .map((c) => [c.id, [{ fromMonth, fixedCents: c.fixedCentsResolved as number }]]),
      );
      const currentAdjustment = new Map(
        categories.map((c) => [c.id, [{ fromMonth, isAdjustment: c.isAdjustment ?? false }]]),
      );
      let res: ActionResult;
      try {
        res = await saveCategoriesSealed(
          await sealCategorySet(dek, userId, draftItems, inForce, now, currentFixed, currentAdjustment),
        );
      } catch {
        res = { ok: false, error: SAVE_FAILED };
      }
      setResult(byNameField(res));
      if (res.ok) router.refresh();
    });
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <ReferenceIncomeCard value={income} initialValue={initialIncome} onChange={setIncome} />
      <AllocationProgress value={view.progressValue} text={view.progressText} tone={view.progressTone} />

      {view.empty ? (
        <EmptyAllocation onAdd={add} />
      ) : (
        <div className="w-full divide-y divide-border rounded-2xl border border-border bg-card px-4 shadow-lg">
          <div
            aria-hidden
            className="hidden items-center gap-x-3 py-2 text-xs font-medium tracking-wide text-muted-foreground sm:flex"
          >
            <span className="w-9 shrink-0">COR</span>
            <span className="min-w-40 flex-1">CATEGORIA</span>
            <span className={COL_PERCENT}>ALOCAÇÃO (%)</span>
            <span className={COL_AMOUNT}>VALOR PREVISTO (R$)</span>
            <span className={`${COL_INVESTMENT} text-center`}>INVESTIMENTO</span>
            <span className={`${COL_ADJUSTMENT} text-center`}>CATEGORIA DE AJUSTE</span>
            <span className={COL_COUNT}>SUBCATEGORIAS</span>
            <span className={`${COL_ACTION} shrink-0`} />
          </div>
          {rows.map((row, i) => {
            const nameError = fieldErrors[`${i}.name`];
            const colorError = fieldErrors[`${i}.color`];
            const targetCents = targets[i].targetCents;
            const percentResult = incomeCents !== null && incomeCents > 0 ? microFromCents(targetCents, incomeCents) : null;
            const percentText = percentResult?.ok ? formatPercentFixed(percentResult.value) : "—";
            const barWidthPercent = percentResult?.ok ? Math.min(100, Math.max(0, percentResult.value / MICRO_PER_PERCENT)) : 0;
            const typed = row.amountText !== undefined ? parseBRL(row.amountText, { allowZero: true }) : null;
            const amountError = (typed && !typed.ok ? typed.error : undefined) ?? fieldErrors[`${i}.fixedCents`];
            const displayCents =
              row.fixedCents !== null ? row.fixedCents : incomeCents !== null ? targetCents : null;
            const amountValue = row.amountText ?? (displayCents === null ? "" : amountField(displayCents));
            return (
              <div key={row.key} className="group/row py-2">
                {/* Share of the month this category takes, in its own color. */}
                <div aria-hidden className="mb-2 h-1 overflow-hidden rounded-full bg-subtle">
                  <div
                    className="h-full rounded-full transition-[width]"
                    style={{
                      width: `${barWidthPercent}%`,
                      backgroundColor: colorVar(row.color),
                    }}
                  />
                </div>
                <SubcategoryEditor
                  index={i}
                  name={row.name}
                  color={row.color}
                  items={row.subcategories}
                  errors={fieldErrors}
                  onChange={(subcategories) => update(i, { subcategories })}
                  controls={
                    <>
                      {/* Below sm: line 1 (color, name, trash); from sm up the groups dissolve into one row. */}
                      <div className="col-span-2 flex items-center gap-3 sm:contents">
                        <div>
                          <ColorPicker
                            label={`Cor da categoria ${i + 1}`}
                            name={row.name}
                            groupName={`color-${row.key}`}
                            value={row.color}
                            errorId={colorError ? `color-error-${row.key}` : undefined}
                            onChange={(color) => update(i, { color })}
                          />
                          {colorError && (
                            <p id={`color-error-${row.key}`} className="mt-1 text-sm text-destructive">
                              {colorError}
                            </p>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 sm:min-w-40">
                          <Input
                            aria-label={`Nome da categoria ${i + 1}`}
                            value={row.name}
                            maxLength={60}
                            aria-invalid={!!nameError}
                            onChange={(e) => update(i, { name: e.target.value })}
                          />
                          {nameError && <p className="mt-1 text-sm text-destructive">{nameError}</p>}
                        </div>
                        {/* After the subcategory toggle on desktop (order), next to the name on mobile. */}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remover categoria ${i + 1}`}
                          onClick={() => (row.subcategories.length > 0 ? setRemoving(i) : remove(i))}
                          className="size-8 shrink-0 opacity-40 hover:text-destructive group-hover/row:text-destructive group-hover/row:opacity-100 group-focus-within/row:text-destructive group-focus-within/row:opacity-100 sm:order-last sm:mt-1"
                        >
                          <Trash2Icon aria-hidden className="size-4" />
                        </Button>
                      </div>
                      {/* Line 2 below sm: percent and amount side by side, labeled. */}
                      <div className="col-span-2 grid grid-cols-2 gap-3 sm:contents">
                        <div className={COL_PERCENT}>
                          <span aria-hidden className={MOBILE_LABEL}>
                            Alocação (%)
                          </span>
                          <InputAffix suffix="%">
                            <Input
                              aria-label={`Percentual da categoria ${i + 1}`}
                              className="text-right tabular-nums"
                              readOnly
                              tabIndex={-1}
                              aria-readonly="true"
                              title="Calculado a partir do valor previsto e da receita de referência"
                              value={percentText}
                            />
                          </InputAffix>
                        </div>
                        <div className={COL_AMOUNT}>
                          <span aria-hidden className={MOBILE_LABEL}>
                            Valor previsto (R$)
                          </span>
                          <InputAffix prefix="R$">
                            <Input
                              aria-label={`Valor da categoria ${i + 1}`}
                              data-testid={`category-amount-${i + 1}`}
                              className={`text-right tabular-nums ${
                                adjustTarget === row.key ? "ring-2 ring-primary/50" : ""
                              }`}
                              inputMode="decimal"
                              readOnly={row.isAdjustment}
                              tabIndex={row.isAdjustment ? -1 : undefined}
                              aria-readonly={row.isAdjustment || undefined}
                              title={row.isAdjustment ? "Calculado automaticamente (receita − soma das demais)" : undefined}
                              value={amountValue}
                              aria-invalid={!!amountError}
                              onChange={(e) => !row.isAdjustment && changeAmount(i, e.target.value)}
                              onBlur={() => update(i, { amountText: undefined })}
                            />
                          </InputAffix>
                          {amountError && <p className="mt-1 text-sm text-destructive">{amountError}</p>}
                          {row.isAdjustment && targets[i].adjustmentClamped && (
                            <p role="alert" className="mt-1 flex items-center gap-1 text-sm text-destructive">
                              <AlertCircleIcon aria-hidden className="size-3.5 shrink-0" />
                              A soma das categorias fixas passa da receita de referência
                            </p>
                          )}
                        </div>
                      </div>
                      {/* Line 3 below sm: this checkbox on the left, the subcategory toggle on the right. */}
                      <label
                        className={`${COL_INVESTMENT} flex h-8 items-center gap-2 text-sm sm:h-10 sm:justify-center`}
                        title="Passar da meta de um investimento não é estouro"
                      >
                        <Switch
                          aria-label={`Investimento / aporte da categoria ${i + 1}`}
                          checked={row.isInvestment}
                          onCheckedChange={(checked) => update(i, { isInvestment: checked })}
                        />
                        <span className="sm:hidden">Investimento</span>
                      </label>
                      <label
                        className={`${COL_ADJUSTMENT} flex h-8 items-center gap-2 text-sm sm:h-10 sm:justify-center`}
                        title="Esta categoria absorve a diferença quando a receita de referência mudar"
                      >
                        <Switch
                          aria-label={`Categoria de ajuste da categoria ${i + 1}`}
                          checked={row.isAdjustment}
                          onCheckedChange={(checked) => setAdjustment(i, checked)}
                        />
                        <span className="sm:hidden">Categoria de ajuste</span>
                      </label>
                    </>
                  }
                />
              </div>
            );
          })}
          <div className="py-2">
            <Button type="button" variant="outline" onClick={add}>
              Adicionar categoria
            </Button>
          </div>
          <div
            className={`flex flex-wrap items-center gap-x-3 py-2 text-sm font-medium ${
              complete ? "text-success" : "text-destructive"
            }`}
          >
            <span className="hidden w-9 shrink-0 sm:block" />
            <span className="min-w-0 flex-1 sm:min-w-40">Soma</span>
            <span className={COL_PERCENT} data-testid="category-sum">
              {totalPercent?.ok ? `${formatPercentFixed(totalPercent.value)}%` : "—"}
            </span>
            <span className={COL_AMOUNT} data-testid="category-amount-sum">
              {incomeCents === null ? "—" : formatBRL(totalCents)}
            </span>
            {/* Empty cells for the remaining columns, so the sums sit under their own columns. */}
            <span className={`hidden sm:block ${COL_INVESTMENT}`} />
            <span className={`hidden sm:block ${COL_ADJUSTMENT}`} />
            <span className={`hidden ${COL_COUNT} sm:block`} />
            <span className={`hidden ${COL_ACTION} shrink-0 sm:block`} />
          </div>
        </div>
      )}
      {!view.empty && (
        <p className="text-xs text-muted-foreground">
          O valor em R$ é o dado salvo; o percentual é só informativo, calculado a partir dele e da
          receita de referência.
        </p>
      )}

      {result && !result.ok && (
        <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
          <AlertCircleIcon aria-hidden="true" className="size-4 shrink-0" />
          {result.error}
        </p>
      )}
      {result?.ok && (
        <p role="status" className="text-sm text-muted-foreground">
          Categorias salvas
        </p>
      )}

      {view.showBar && (
        <SumStatusBar
          sumCents={sumCents}
          incomeCents={incomeForTargets}
          hasRows={!view.empty}
          dirty={dirty}
          showAdjust={view.showAdjust}
          options={adjustOptions}
          target={adjustTarget}
          onTargetChange={setAdjustChoice}
          onApply={adjust}
          adjustError={adjustError}
          onDiscard={discard}
          pending={pending}
          saveDisabled={view.saveDisabled}
          saveHint={view.saveHint}
          saveHintId={saveHintId}
        />
      )}
      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Remover categoria?</DialogTitle>
            <DialogDescription>
              {removingRow &&
                `"${categoryDisplayName(removingRow.name)}" e ${
                  removingRow.subcategories.length === 1
                    ? "sua 1 subcategoria"
                    : `suas ${removingRow.subcategories.length} subcategorias`
                } serão removidas ao salvar.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRemoving(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (removing !== null) remove(removing);
                setRemoving(null);
              }}
            >
              Remover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
