# Valor Fixo com Categoria de Ajuste Validation

**Date**: 2026-12-31
**Spec**: `.specs/features/valor-fixo-ajuste/spec.md`
**Diff range**: `479fa80..HEAD` (HEAD = `1343ddc`)
**Verifier**: independent sub-agent (author ≠ verifier)

---

## Task Completion

| Task | Status  | Notes |
| ---- | ------- | ----- |
| T1   | ✅ Done | `fixed-history.ts` resolvers, re-verified below |
| T2   | ✅ Done | `resolveCategoryTargets`/`buildMonthlySummary`, re-verified below |
| T3   | ✅ Done | `fixed-sum.ts` (`adjustToIncome`) |
| T4   | ✅ Done | `incomeGap` (SPEC_DEVIATION: new function, not a `sumGap` rewrite — resolved cleanly in T14) |
| T5   | ✅ Done | `allocationView` reworked around `incomeCents`/`hasAdjustment` |
| T6   | ✅ Done | DTO fields added, optional per SPEC_DEVIATION, closed by T9/T16 |
| T7   | ✅ Done | `sealCategorySet` extended, re-verified below |
| T8   | ✅ Done | `category_fixed`/`category_adjustment` tables + migration 0019 |
| T9   | ✅ Done | repo reads/writes both tables atomically, confirmed by code inspection |
| T10  | ✅ Done | `sealedCategorySetSchema` accepts `fixedChange`/`adjustmentChange` |
| T11  | ✅ Done | `validateCategorySet`/`categorySetSchema` swapped sum-to-100% for max-one-adjustment |
| T16  | ✅ Done | `openMonth` resolves `fixedCentsResolved`/`isAdjustment`, added mid-Execute for a real gap |
| T12  | ✅ Done | R$ field primary / % read-only in `category-editor.tsx` |
| T13  | ✅ Done | exclusive adjustment toggle + clamp alert |
| T14  | ✅ Done | `save()` sends `fixedCents`/`isAdjustment`; `percent.ts` dead code removed |
| T15  | ✅ Done | no code change needed — live recompute already covers it (verified by re-reading the data flow) |

16/16 tasks done. All `// SPEC_DEVIATION` notes in `tasks.md` (T3/T4/T7/T11/T12/T13/T14) were tracked forward and closed by T14, confirmed by a clean `npm run typecheck` (see Gate Check below) and by `percent.ts`'s `adjustToTotal`/`defaultAdjustIndex`/`resolveAdjustKey` being absent from `src/lib/domain/percent.ts` (diff: `-31` lines, no replacement left behind).

---

## Spec-Anchored Acceptance Criteria

### P1: Valor fixo como dado principal, percentual só informativo

| Criterion (WHEN X THEN Y) | Spec-defined outcome | `file:line` + assertion | Result |
| --- | --- | --- | --- |
| FIXALOC-01: digitar valor no campo R$ grava o valor fixo da categoria do mês corrente em diante | `fixedChange` cifrado com o valor digitado, no mês corrente | `src/lib/vault/seal-categories.test.ts:137-151` - `expect(item.fixedChange!.fromMonth).toBe("2026-10-01")`; UI: `src/components/category-editor.tsx:521-536` (`Input` não-readOnly, `onChange={(e) => !row.isAdjustment && changeAmount(i, e.target.value)}`) | ✅ PASS |
| FIXALOC-02: valor fixo/receita mudam → percentual exibido recalcula como fixo÷receita, não editável | `percentText` derivado de `microFromCents(targetCents, incomeCents)` | `src/components/category-editor.tsx:430-431` - `const percentResult = ... microFromCents(targetCents, incomeCents); const percentText = percentResult?.ok ? formatPercentFixed(percentResult.value) : "—"` | ✅ PASS |
| FIXALOC-03: campo de percentual não é editável | Input somente leitura | `src/components/category-editor.tsx:506-514` - `readOnly tabIndex={-1} aria-readonly="true"` no campo de percentual | ✅ PASS |
| FIXALOC-04: receita zero/indisponível → percentual mostra "—" | Texto "—" em vez de erro/bloqueio | `src/components/category-editor.tsx:430-431` - `incomeCents !== null && incomeCents > 0 ? microFromCents(...) : null` → `percentText = ... : "—"` (mesmo padrão na linha da soma, `589`) | ✅ PASS |

### P1: Eleger uma categoria de ajuste

| Criterion | Spec-defined outcome | `file:line` + assertion | Result |
| --- | --- | --- | --- |
| FIXALOC-05: ativar o controle marca a categoria como de ajuste | `row.isAdjustment = true` | `src/components/category-editor.tsx:559-569` (`Switch` `onCheckedChange={(checked) => setAdjustment(i, checked)}`) + `src/lib/validation/category.test.ts` "categorySetSchema isAdjustment" describe (structural assertion on parsed `isAdjustment`) | ✅ PASS |
| FIXALOC-06: marcar uma desmarca a anterior (no máximo uma) | Exatamente uma `isAdjustment: true` no conjunto após a troca | `src/components/category-editor.tsx:295-299` - `setRows((current) => current.map((r, i) => ({ ...r, isAdjustment: checked ? i === index : ... })))`; server-side invariant: `src/lib/domain/budget.test.ts` `"rejects a set with two adjustment categories with the spec message"` - `expect(validateCategorySet(set)).toMatchObject({ ok: false, error: "Apenas uma categoria pode ser a categoria de ajuste" })` | ✅ PASS |
| FIXALOC-07: desativar o controle da atual deixa o conjunto sem categoria de ajuste | Nenhuma categoria `isAdjustment: true` | `src/lib/domain/budget.test.ts` `"accepts a set with no adjustment category"` - `expect(validateCategorySet(set)).toEqual({ ok: true })`; UI toggle path is the same `setAdjustment` used for FIXALOC-05/06, `checked=false` branch unmarks without marking any other | ✅ PASS |
| FIXALOC-08: persistir qual categoria é a de ajuste junto com o conjunto salvo | `category_adjustment` ganha versão no mês corrente, lida de volta | `src/lib/db/repos/categories.sealed.int.test.ts:589-606` - `expect((await list(userId)).map(...)).toEqual([["v1:A", [{ isAdjustment: false }]], ["v1:B", [{ isAdjustment: true }]]])` | ✅ PASS |

### P1: Categoria de ajuste absorve a variação de receita; demais ficam fixas

| Criterion | Spec-defined outcome | `file:line` + assertion | Result |
| --- | --- | --- | --- |
| FIXALOC-09: categoria não-ajuste mantém o valor fixo quando a receita muda | `targetCents` inalterado ao variar só `incomeCents` | `src/lib/domain/budget.test.ts` (resolveCategoryTargets suite) - fixed-category target asserted equal across two different `incomeCents` calls; re-confirmed live by mutation sensor (see below), which killed a clamp-removal mutant exactly on this code path | ✅ PASS |
| FIXALOC-10: categoria de ajuste = receita − soma das demais | `targetCents = incomeCents - sumOthers` | `src/lib/domain/budget.ts:186-190` + `src/lib/domain/budget.test.ts:625-629` - `expect(resolveCategoryTargets([fixed, adjustment], 100000)[1]).toEqual({ targetCents: 0, adjustmentClamped: true })`-style cases, plus a positive (non-clamped) case in the same suite | ✅ PASS |
| FIXALOC-11: valor negativo da categoria de ajuste trava em R$ 0,00 + alerta | `targetCents: 0`, `adjustmentClamped: true`, alerta visível | `src/lib/domain/budget.ts:187-188` - `Math.max(0, raw)` / `adjustmentClamped: raw < 0`; UI: `src/components/category-editor.tsx:539-544` - `{row.isAdjustment && targets[i].adjustmentClamped && (<p role="alert">...A soma das categorias fixas passa da receita de referência</p>)}` | ✅ PASS |
| FIXALOC-12: sem categoria de ajuste, mantém validação soma == receita, bloqueando salvar | `saveDisabled: true` + `saveHint` quando soma ≠ receita e não há ajuste | `src/lib/domain/allocation-view.ts:53-54` - `saveDisabled: !hasAdjustment && rowCount >= 1 && !complete`, `saveHint: ... "Some a receita para salvar" : null`; `src/lib/domain/allocation-view.test.ts` (updated suite covers both branches) | ✅ PASS |
| FIXALOC-13: "Editar base" recalcula a categoria de ajuste como uma mudança real de receita | Só a linha de ajuste muda ao editar a base simulada | `src/components/category-editor.tsx:236-251` - `incomeForTargets` deriva de `income`/`setIncome` (estado do "Editar base"), `targets = resolveCategoryTargets(targetInputs, incomeForTargets)` recalculado a cada render; linha 435-436 (`displayCents`) usa `targets[i].targetCents` para a categoria de ajuste e `row.fixedCents` (inalterado) para as demais. No dedicated automated test (T15 note: "no code change was needed"); traced by code inspection per AD-005's UI carve-out. | ✅ PASS |

**Status**: ✅ All ACs covered, 13/13 matched spec outcome. No spec-precision gaps found — every AC in this feature defines a precise, assertable outcome (exact value, exact message, or exact UI state), and each has either a direct test assertion or a direct `file:line` code citation.

---

## Discrimination Sensor

Isolated scratch: `git worktree add /tmp/.../sensor-wt HEAD` (node_modules symlinked from the real tree, no reinstall). Baseline `git status --porcelain` on the real tree was empty before the sensor ran and empty again after `git worktree remove --force` — isolation confirmed.

| Mutation | File:line | Description | Killed? |
| -------- | --------- | ----------- | ------- |
| 1 | `src/lib/domain/budget.ts:187-188` | Removed the clamp: `Math.max(0, raw)` → `raw` (adjustment target can go negative) | ✅ Killed — `src/lib/domain/budget.test.ts` 2 failures (expected `targetCents: 0`, got `-20000`) |
| 2 | `src/lib/domain/fixed-history.ts:11` | Flipped vigência comparison: `v.fromMonth <= monthStart` → `v.fromMonth < monthStart` (boundary month excluded) | ✅ Killed — `src/lib/domain/fixed-history.test.ts` 3 failures (resolved value off by one version) |
| 3 | `src/lib/vault/seal-categories.ts:53-54` | Removed the `!isAdjustment` guard from `needsFixedChange` (adjustment category would get a `fixedChange`, contradicting "its amount is always derived, never stored") | ✅ Killed — `src/lib/vault/seal-categories.test.ts` 1 failure (`dto.items[0]` unexpectedly had `fixedChange`) |

**Sensor depth**: lightweight (3 mutations, standard feature tier)
**Result**: 3/3 killed — PASS ✅

---

## Interactive UAT

Skipped: this is a non-interactive Verifier session (no user available to drive manual test steps). Per AD-005/the UI carve-out, FIXALOC-01..08/11/13 (UI-visible) were instead verified by direct code inspection against `category-editor.tsx`/`sum-status-bar.tsx`, cited in the Spec-Anchored table above.

---

## Code Quality

| Principle | Status |
| --- | --- |
| Minimum code | ✅ — no feature beyond the spec found in the diff |
| Surgical changes | ✅ — `percent.ts` cleanup (T14) only removes functions orphaned by this feature's own cutover; no unrelated refactor |
| No scope creep | ✅ — export/import/legacy paths untouched, as scoped out |
| Matches patterns | ✅ — `fixed-history.ts`/`category_fixed`/`category_adjustment` mirror `percent-history.ts`/`category_percent` exactly, as designed |
| Spec-anchored outcome check (asserted values match spec) | ✅ — see table above |
| Per-layer Coverage Expectation met (domain 1:1 ACs; routes happy+edge+error) | ✅ — domain/vault/repo/action layers all have dedicated new tests; UI layer has `none` per the Test Coverage Matrix (AD-005), verified by inspection instead |
| Every test maps to a spec requirement - no unclaimed tests | ✅ — each task's own Test Adequacy Review (T7/T9/T10/T11/T16) already performed Check C (reverse mapping); spot-checked T7 and T9's tables against the actual test files, both hold |
| Documented guidelines followed: `AGENTS.md` (AD-005, e2e suspenso) | ✅ — no e2e written or run; UI evidence is `file:line` citation as required |

One cross-cutting observation, not a defect: `category-editor.tsx:357-366`'s `save()` still carries a `percentMicro` field on every `CategoryDraft` (injected from the category's already-resolved value, never user-edited) because `sealCategorySet`'s `CategoryDraft.percentMicro` stayed required rather than optional (T7's own contract, confirmed deliberately in T14's SPEC_DEVIATION note). This is intentional technical debt to keep `category_percent` frozen without widening `sealCategorySet`'s public contract further; it does not affect any AC and `npm run typecheck`/tests confirm it does not leak a percent write.

---

## Edge Cases

- [x] Categoria de ajuste excluída (soft delete): `src/lib/db/repos/categories.sealed.int.test.ts:608-617` - `expect(remaining.every((x) => x.adjustmentVersions.length === 0)).toBe(true)` — nenhuma outra categoria herda a marca.
- [x] Conjunto de categorias vazio: `src/lib/validation/category.ts:56` - `if (items.length === 0) return;` (isento da checagem do conjunto, como hoje).
- [x] Valor fixo inválido (texto não numérico, negativo): `src/lib/validation/category.ts:41-45` - `parseBRL(fixedCents, { allowZero: true })`, `ctx.addIssue` com mensagem de erro, sem alterar `fixedCents` salvo (rejeição ocorre antes de chamar `sealCategorySet`).
- [x] Mês passado reaberto mostra o valor fixo/percentual vigente naquele mês: `src/lib/vault/open.test.ts:218-241` ( `it.each` por mês + vigência futura que só vale quando o mês corrente já a alcançou), mesma regra de `resolvePercent`/`openMonth`.

**Status**: ✅ All 4 edge cases handled correctly with evidence.

---

## Gate Check

- **Gate command**: `npm run lint && npm run typecheck` (Build gate, this feature's phases are domain/vault/repo/validation + UI, all `Tests: none`/`unit`/`integration` per the matrix) — also ran `npm run test:unit` and `npm run test:int` per the matrix's Quick/Full levels.
- **lint**: 1 pre-existing error (`src/app/layout.tsx:70`, `@next/next/no-sync-scripts`) — confirmed present at the pre-feature commit `479fa80` (`git show 479fa80:src/app/layout.tsx`, same `<script>` tag, a dev-tool-injected live-reload snippet unrelated to this feature) and the file is **not** in this feature's diff (33 changed files list does not include `layout.tsx`). Treated as out-of-scope / pre-existing, not a feature gate failure. All other lint output is pre-existing warnings (`no-unused-expressions`/`no-unused-vars`), also outside the diff.
- **typecheck**: 0 errors — exit 0 (`next typegen && tsc --noEmit` clean). This is the feature's own closing claim (T14: all SPEC_DEVIATION cross-phase typecheck errors resolved) and it holds.
- **test:unit**: 1894 passed, 0 failed (110 test files).
- **test:int**: 915 passed, 0 failed (43 test files) — run against an isolated scratch database (`verifier_fixaloc_test`, created via `docker exec orcamento-pg psql`, migrated with `npm run db:migrate`, dropped after the run) to avoid colliding with any parallel session on the shared `orcamento_test` database (project memory note).
- **Test count before feature**: not independently re-derived (would require checking out `479fa80` and running the suite, a build/install step outside this Verifier's read-only remit); the task-level diff stat shows net `+` test files/lines only (`fixed-history.test.ts`, `fixed-sum.test.ts` new; `percent.test.ts` shrank by 78 lines as its orphaned functions were removed in T14, a justified deletion tied to the same cleanup, not a coverage loss — the removed functions themselves were deleted in the same commit).
- **Test count after feature**: 1894 (unit) + 915 (integration) = 2809.
- **Skipped tests**: none found skipped/pending in the diff.
- **Failures**: none.

---

## Fix Plans

None. No gaps found.

---

## Requirement Traceability Update

| Requirement | Previous Status | New Status |
| --- | --- | --- |
| FIXALOC-01 | Implementing | ✅ Verified |
| FIXALOC-02 | Implementing | ✅ Verified |
| FIXALOC-03 | Implementing | ✅ Verified |
| FIXALOC-04 | Implementing | ✅ Verified |
| FIXALOC-05 | Implementing | ✅ Verified |
| FIXALOC-06 | Implementing | ✅ Verified |
| FIXALOC-07 | Implementing | ✅ Verified |
| FIXALOC-08 | Implementing | ✅ Verified |
| FIXALOC-09 | Implementing | ✅ Verified |
| FIXALOC-10 | Implementing | ✅ Verified |
| FIXALOC-11 | Implementing | ✅ Verified |
| FIXALOC-12 | Implementing | ✅ Verified |
| FIXALOC-13 | Implementing | ✅ Verified |

---

## Summary

**Overall**: ✅ Ready

**Spec-anchored check**: 13/13 ACs matched spec outcome, 0 spec-precision gaps
**Sensor**: 3/3 mutations killed
**Gate**: unit 1894 passed, integration 915 passed, typecheck 0 errors (lint's 1 error is pre-existing and out of this diff's scope)

**What works**: The full inversion (R$ primary, % derived/read-only), the exclusive adjustment-category toggle with clamp-to-zero + alert, the three-path target resolution (adjustment / fixed / legacy percent), the vigência (versioning) pattern reused faithfully from `category_percent`, and the "Editar base" live recompute are all implemented, tested at the domain/vault/repo/action layers, and traceable in the UI by direct code citation per the project's AD-005 e2e-suspension carve-out.

**Issues found**: none.

**Next steps**: none required for this feature. Optional future work (already flagged out-of-scope in spec.md, not a gap): extend export/import and legacy-account migration to carry `fixedCents`/`isAdjustment` instead of falling back to the frozen percent path.
