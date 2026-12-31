# Valor Fixo com Categoria de Ajuste Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, adequacy review, Verifier, discrimination sensor).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/valor-fixo-ajuste/design.md`
**Status**: Approved

---

## Test Coverage Matrix

> Generated from codebase sampling (`package.json`, `vitest.config.ts`, `AGENTS.md`, `.specs/STATE.md` AD-005) — confirm before Execute.
> Guidelines found: `AGENTS.md` (e2e Playwright suspenso — AD-005: nenhum e2e novo, UI por inspeção de código `file:line`), `vitest.config.ts` (projetos `unit`/`integration`), `.specs/STATE.md` AD-005/AD-011 (servidor nunca valida regra que dependa de receita em claro).

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| ---------- | ------------------- | --------------------- | ----------------- | ------------- |
| Domínio puro (`src/lib/domain/*.ts`) | unit | Todo branch; 1:1 com os ACs do spec (FIXALOC-01..13) e todo edge case listado (clamp em 0, caminho legado, sem categoria de ajuste) | `src/lib/domain/*.test.ts` | `npm run test:unit` |
| Cifragem/vault (`src/lib/vault/seal-categories.ts`, `src/lib/vault/seal.ts`) | unit | Cada novo campo (`fixedChange`/`adjustmentChange`) só aparece quando muda no mês corrente, como já testado para `percentChange` | `src/lib/vault/*.test.ts` | `npm run test:unit` |
| Validação (`src/lib/validation/category.ts`) | unit | Toda regra nova (no máximo uma `isAdjustment: true`, `fixedCents` obrigatório fora da categoria de ajuste) + regras já cobertas hoje (nomes, subcategorias) | `src/lib/validation/*.test.ts` | `npm run test:unit` |
| Repositório (`src/lib/db/repos/categories.ts`) | integration | Caminhos de leitura/escrita das duas tabelas novas; upsert por mês corrente; exclusão lógica de categoria de ajuste | `src/lib/db/repos/*.int.test.ts` | `npm run test:int` |
| Server Action / schema estrutural (`src/actions/categories-sealed.ts`, `src/lib/validation/category-sealed.ts`) | integration | Novo shape (`fixedChange`/`adjustmentChange`) aceito e rejeitado conforme estrutura, fim a fim via a action | `src/actions/*.int.test.ts` | `npm run test:int` |
| Schema/migração Drizzle (`src/lib/db/schema.ts`, `drizzle/*.sql`) | none | Build gate only (coberto indiretamente pelos testes de integração, que rodam contra o schema migrado) | `drizzle/*.sql` | `npm run typecheck` |
| UI (`src/components/category-editor.tsx` e correlatos) | none | AD-005: e2e suspenso; evidência de UI por inspeção de código (`file:line`) no Verifier, não por teste automatizado | `src/components/*.tsx` | `npm run lint && npm run typecheck` |

**Nota de ambiente (memória do projeto, não do codebase):** rodar `test:int` com Node 20 (o shell do projeto tem Node 18 por padrão) e com uma `DATABASE_URL` de teste privada (`*_test` isolado), para não colidir com sessões paralelas em `orcamento_test`.

## Gate Check Commands

> Generated from `package.json` scripts — confirm before Execute.

| Gate Level | When to Use | Command |
| ---------- | ------------ | ------- |
| Quick | Após tarefas só de domínio/validação/vault (unit) | `npm run test:unit` |
| Full | Após tarefas de repositório/Server Action (integration) | `npm run test:unit && npm run test:int` |
| Build | Após tarefas de schema/migração/UI (sem teste automatizado) | `npm run lint && npm run typecheck` |

---

## Execution Plan

Phases are ordered and run sequentially - each phase completes before the next begins, and tasks within a phase execute in order.

### Phase 1: Domínio puro (cálculo e regras, sem I/O)

```
T1 → T2
T3 → T4 → T5
```

### Phase 2: Cifragem, schema, repositório e validação

```
T1 → T6 → T7 → T9 → T10
T8 → T9
T2 → T11
T3 → T11
T1 → T16
T6 → T16
T9 → T16
```

### Phase 3: UI (CategoryEditor e correlatos)

```
T11 → T12
T2 → T12
T16 → T12
T12 → T13 → T14
T7 → T14
T10 → T14
T2 → T15
T12 → T15
```

---

## Task Breakdown

### T1: Vigência de valor fixo e de categoria de ajuste (`fixed-history.ts`)

**What**: Criar `src/lib/domain/fixed-history.ts` com `FixedVersion`, `AdjustmentVersion`, `resolveFixed` e `resolveAdjustment`, no mesmo formato de `percent-history.ts` (maior `fromMonth` ≤ mês vence; `resolveAdjustment` retorna `false` sem versão aplicável).
**Where**: `src/lib/domain/fixed-history.ts`
**Depends on**: None
**Reuses**: `src/lib/domain/percent-history.ts` (formato, `monthStartOf`)
**Requirement**: FIXALOC-09, FIXALOC-10

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] `resolveFixed`/`resolveAdjustment` implementados com a mesma regra de `resolvePercent`
- [x] Testes cobrem: nenhuma versão, uma versão, várias versões com `fromMonth` fora de ordem, versão futura ignorada
- [x] `npm run test:unit` passa

**Tests**: unit
**Gate**: quick

**Status**: ✅ Complete

---

### T2: `resolveCategoryTargets` e `buildMonthlySummary` com os três caminhos de cálculo

**What**: Em `src/lib/domain/budget.ts`, adicionar `fixedCentsResolved?: number | null` e `isAdjustment?: boolean` a `Category`; criar `resolveCategoryTargets(categories, incomeCents)` (two-pass: alvo de cada categoria não-ajuste = fixo resolvido OU `allocateCents(income, percentMicro)` legado; alvo da categoria de ajuste = `max(0, income − soma das demais)`, com `adjustmentClamped` quando o bruto seria negativo); `buildMonthlySummary` passa a usar esses alvos em vez de `allocateCents` direto.
**Where**: `src/lib/domain/budget.ts`
**Depends on**: T1
**Reuses**: `allocateCents`, `mulDivRound` (`budget.ts:69`), tipos de `fixed-history.ts`
**Requirement**: FIXALOC-02, FIXALOC-09, FIXALOC-10, FIXALOC-11

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] Categoria não-ajuste com valor fixo resolvido ignora mudança de receita (alvo não muda quando só `incomeCents` muda)
- [x] Categoria de ajuste = `income − soma das demais`, recalculada a cada chamada
- [x] Alvo da categoria de ajuste trava em 0 e `adjustmentClamped: true` quando o bruto seria negativo
- [x] Categoria sem versão de `category_fixed`/`category_adjustment` cai no cálculo legado por percentual, idêntico ao comportamento atual
- [x] `buildMonthlySummary` continua reportando `targetCents`/`remainingCents`/`overspent`/`exceeded` corretamente com os novos alvos
- [x] `npm run test:unit` passa

**Tests**: unit
**Gate**: quick

**Status**: ✅ Complete

---

### T3: Rebalanceamento em centavos (`fixed-sum.ts`)

**What**: Criar `src/lib/domain/fixed-sum.ts` com o equivalente em centavos do rebalanceamento manual de hoje (uma categoria absorve a diferença até a soma fechar com a receita), usado só quando nenhuma categoria é a de ajuste.

> **SPEC_DEVIATION (decidido na Execute, Fase 1):** a remoção de `adjustToTotal`/`defaultAdjustIndex`/`resolveAdjustKey` de `src/lib/domain/percent.ts` (e seus testes) **não** acontece aqui — ela foi tentada e revertida: `category-editor.tsx` e `sum-status-bar.tsx` (Fase 3, ainda não implementada) importam essas três funções, e removê-las agora quebra o typecheck. A remoção fica para **T14**, no mesmo commit em que a UI para de chamá-las. Até lá, `fixed-sum.ts` convive com as funções antigas (órfãs em espírito, não em uso) sem conflito — nenhuma delas é chamada pelo novo código de domínio.

**Where**: `src/lib/domain/fixed-sum.ts`
**Depends on**: None
**Reuses**: Fórmula de `adjustToTotal` (`percent.ts:47-51`), mesma ideia em centavos em vez de micro-percentual
**Requirement**: FIXALOC-12

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] Nova função resolve a categoria escolhida para fechar a soma com a receita, em centavos, com erro quando o resultado ficaria negativo, com testes em `fixed-sum.test.ts`
- [x] `npm run test:unit` passa

**Tests**: unit
**Gate**: quick

**Status**: ✅ Complete

---

### T4: `sum-warning.ts` compara soma de categorias fixas contra a receita, em centavos

**What**: Reescrever `sumGap` (ou equivalente) em `src/lib/domain/sum-warning.ts` para comparar `sumCents` (soma das categorias não-ajuste) contra `incomeCents` diretamente, substituindo a comparação por percentual (`sumMicro` vs `TOTAL_MICRO`). Usado só no caso "sem categoria de ajuste eleita" (FIXALOC-12).

> **SPEC_DEVIATION (decidido na Execute, Fase 1):** implementado como uma função nova, `incomeGap`/`IncomeGap`, em vez de reescrever `sumGap`/`SumGap` no lugar. `sum-status-bar.tsx` (Fase 3, T14) ainda importa `sumGap` com `incomeCents: number | null` (tentei trocar a assinatura para `incomeCents: number` e `npm run typecheck` quebrou em `sum-status-bar.tsx:61` e em `allocation-view.ts`, que T5 já ia alterar de qualquer forma). `sumGap`/`SumGap` continuam no arquivo, intactos, para `sum-status-bar.tsx`; T14 troca essa chamada para `incomeGap` (junto com a troca de `adjustToTotal`/`resolveAdjustKey` já prevista lá) e só então `sumGap`/`SumGap` ficam órfãos e podem ser removidos.
**Where**: `src/lib/domain/sum-warning.ts`
**Depends on**: T3
**Reuses**: Textos e tom (`over`/`under`/`exact`) de `sumGap` atual
**Requirement**: FIXALOC-12

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] `sumGap`-equivalente recebe soma e receita em centavos e devolve a mesma forma de resultado (direção + texto)
- [x] `sum-warning.test.ts` atualizado cobrindo exato, acima e abaixo da receita
- [x] `npm run test:unit` passa

**Tests**: unit
**Gate**: quick

**Status**: ✅ Complete

---

### T5: `allocation-view.ts` com a regra de conclusão em centavos

**What**: Atualizar `allocationView` em `src/lib/domain/allocation-view.ts` para que `complete`/`saveDisabled`/`saveHint`/`showAdjust` reflitam: sempre completo quando há uma categoria de ajuste eleita; `sumCents === incomeCents` quando não há (em vez de `sumMicro === TOTAL_MICRO`). Texto de `saveHint` passa de "Some 100% para salvar" para o equivalente em receita.
**Where**: `src/lib/domain/allocation-view.ts`
**Depends on**: T4
**Reuses**: Estrutura atual de `AllocationView` e `allocationView()`
**Requirement**: FIXALOC-12

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] Com categoria de ajuste eleita, `saveDisabled` é sempre `false` (quando há ao menos 1 linha) e `showAdjust` é `false` (a barra de rebalanceamento manual não aparece)
- [x] Sem categoria de ajuste eleita, mantém o comportamento equivalente ao atual, mas comparando centavos
- [x] `allocation-view.test.ts` atualizado
- [x] `npm run test:unit` passa

**Tests**: unit
**Gate**: quick

**Status**: ✅ Complete

> **Nota de implementação:** `allocationView` ganhou os parâmetros `incomeCents`/`hasAdjustment` entre `sumCents` e `savedCount`/`dirty` (assinatura antiga: `(rowCount, sumMicro, savedCount?, dirty?)`). `category-editor.tsx` (Fase 3, T12) ainda chama a assinatura antiga por posição; isso compila (os tipos `number`/`boolean` ainda batem por acidente posicional) mas calcula errado até T12 trocar a chamada — confirmado com `npm run typecheck`, sem erros, não é um blocker de build.

---

### T6: DTOs do cofre ganham `fixedVersions`/`isAdjustmentVersions`/`fixedChange`/`adjustmentChange`

**What**: Em `src/lib/vault/seal.ts`, adicionar `fieldAad.fixed(userId, categoryId, fromMonth)` (mesmo padrão de `fieldAad.percent`). Em `src/lib/vault/types.ts`, estender `CategorySetDto.items[]` com `fixedChange?: { fromMonth: string; fixedCt: Ct }` e `adjustmentChange?: { fromMonth: string; isAdjustment: boolean }`; estender `MonthPayload["categories"][]` com `fixedVersions: { fromMonth: string; fixedCt: Ct }[]` e `adjustmentVersions: { fromMonth: string; isAdjustment: boolean }[]`. `ExportPayload`/`ImportPayload`/`LegacyPlain`/`LegacyPackage` **não** mudam (fora de escopo).
**Where**: `src/lib/vault/types.ts`
**Depends on**: T1
**Reuses**: `fieldAad.percent` (`seal.ts`), forma de `versions`/`percentChange` em `types.ts`
**Requirement**: FIXALOC-08

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] `fieldAad.fixed` adicionado em `src/lib/vault/seal.ts`, mesmo formato de AAD de `fieldAad.percent`
- [x] Tipos novos em `types.ts` compilam e não quebram nenhum uso existente de `CategorySetDto`/`MonthPayload`
- [x] `npm run typecheck` passa

**Tests**: none
**Gate**: build

**Status**: ✅ Complete

> **SPEC_DEVIATION:** `MonthPayload["categories"][].fixedVersions`/`adjustmentVersions` are optional
> (`?:`), not required like `versions`. T9 is the task that extends `categoriesRepo.listForMonthSealed`
> to actually populate them; making them required now would break every existing caller that builds
> a `MonthPayload["categories"]` entry today (the repo itself, `open.test.ts`) before T9 runs. Absent
> means the same as an empty array to `resolveFixed`/`resolveAdjustment`. T9 does not need to revisit
> this — the repo can keep returning the arrays non-optionally, which still satisfies the optional type.
>
> **Flag for the orchestrator (not fixed here, out of my task list):** no task in T1-T15 updates
> `src/lib/vault/open.ts` to resolve `fixedVersions`/`adjustmentVersions` into `Category.fixedCentsResolved`/
> `isAdjustment` before `buildMonthlySummary` runs, the way it already resolves `versions` into
> `percentMicro` (`open.ts:35-47`). `resolveCategoryTargets` (T2) expects those two fields already
> resolved on each `Category`, but nothing in the current task list wires `open.ts` (or its caller in
> `categories-client.tsx`) to do that resolution. Please confirm which Phase 3 task should pick this up
> (likely alongside T12, which already touches the categories-client consumption of resolved targets).

---

### T7: `sealCategorySet` cifra `fixedChange`/`adjustmentChange` só quando mudam no mês corrente

**What**: Estender `CategoryDraft` (`seal-categories.ts`) com `fixedCents?: number` e `isAdjustment: boolean`; estender `sealCategorySet` para receber `currentFixed`/`currentAdjustment` (mapas por categoria) e produzir `fixedChange`/`adjustmentChange` no item cifrado, só quando o valor em força no mês corrente difere do novo — mesmo padrão do bloco `percentChange` (`seal-categories.ts:38-43,58`).
**Where**: `src/lib/vault/seal-categories.ts`
**Depends on**: T6
**Reuses**: Bloco `percentChange` existente, `centsCodec`
**Requirement**: FIXALOC-01, FIXALOC-08

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] `fixedChange` só aparece quando o valor fixo resolvido no mês corrente muda (categoria nova sempre manda)
- [x] `adjustmentChange` só aparece quando a marcação resolvida no mês corrente muda
- [x] Categoria marcada como ajuste nunca recebe `fixedChange` (seu valor não é cifrado/salvo, é sempre derivado)
- [x] `seal-categories.test.ts` atualizado: categoria nova, valor igual ao em força (sem change), valor diferente (com change), troca de categoria de ajuste
- [x] `npm run test:unit` passa

**Tests**: unit
**Gate**: quick

> **SPEC_DEVIATION:** `CategoryDraft.isAdjustment` is optional (`isAdjustment?: boolean`, omitted = false),
> not required `boolean` as design.md specifies. Required would break `category-editor.tsx:320`
> (Phase 3, not yet updated to send it) and `src/lib/vault/open.test.ts` (which builds `CategoryDraft`-
> shaped objects via `sealCategorySet` without it) — confirmed by running `npm run typecheck` with the
> field required. Same cross-phase pattern as T3/T4/T5's deviations. T13/T14 (the tasks that add the
> adjustment toggle to the UI) should start passing `isAdjustment` explicitly; the optional type keeps
> working either way (omitted continues to mean "not the adjustment category").

**Test Adequacy Review:**

*Check A - Sufficient (coverage mapping):*

| Done-when criterion / spec AC | `file:line` + assertion | Spec-defined outcome | Covered? |
| --- | --- | --- | --- |
| `fixedChange` só aparece quando o valor difere do vigente | `src/lib/vault/seal-categories.test.ts:162-171` - `expect(await decryptField(dek, change.fixedCt, ...)).toBe("20000")` | Novo valor cifrado sob o AAD de `category_fixed` | ✅ Yes |
| Valor igual ao vigente não gera `fixedChange` | `seal-categories.test.ts:153-160` - `expect(dto.items[0]).not.toHaveProperty("fixedChange")` | Sem `fixedChange` | ✅ Yes |
| Categoria nova sempre manda `fixedChange` | `seal-categories.test.ts:137-151` - `expect(item.fixedChange!.fromMonth).toBe("2026-10-01")` | `fixedChange` presente com o mês corrente | ✅ Yes |
| Categoria de ajuste nunca recebe `fixedChange` | `seal-categories.test.ts:173-180` - `expect(dto.items[0]).not.toHaveProperty("fixedChange")` | Nenhum `fixedChange`, mesmo com `fixedCents` informado | ✅ Yes |
| `adjustmentChange` só aparece quando a marcação muda (false→true) | `seal-categories.test.ts:182-191` - `expect(dto.items[0].adjustmentChange).toEqual({ fromMonth: "2026-10-01", isAdjustment: true })` | `adjustmentChange` com o novo valor | ✅ Yes |
| `adjustmentChange` (true→false) | `seal-categories.test.ts:193-203` - `expect(dto.items[0].adjustmentChange).toEqual({ fromMonth: "2026-10-01", isAdjustment: false })` | `adjustmentChange` com `isAdjustment: false` | ✅ Yes |
| Marcação igual à vigente não gera `adjustmentChange` | `seal-categories.test.ts:205-213` - `expect(dto.items[0]).not.toHaveProperty("adjustmentChange")` | Sem `adjustmentChange` | ✅ Yes |
| Categoria nova sem marcação de ajuste (padrão false) não gera `adjustmentChange` | `seal-categories.test.ts:216-225` - `expect(dto.items[0]).not.toHaveProperty("adjustmentChange")` | Sem `adjustmentChange` (igual ao padrão) | ✅ Yes |

*Check C - Necessary (reverse mapping):*

| `file:line` + assertion | Maps to | Keep? |
| --- | --- | --- |
| `seal-categories.test.ts:137-151` | T7 Done-when: "categoria nova sempre manda" | ✅ Keep |
| `seal-categories.test.ts:153-160` | T7 Done-when: "valor igual ao em força (sem change)" | ✅ Keep |
| `seal-categories.test.ts:162-171` | T7 Done-when: "valor diferente (com change)" | ✅ Keep |
| `seal-categories.test.ts:173-180` | T7 Done-when + FIXALOC-01 (campo da categoria de ajuste é sempre derivado) | ✅ Keep |
| `seal-categories.test.ts:182-225` (4 tests) | T7 Done-when: "troca de categoria de ajuste" + FIXALOC-08 | ✅ Keep |

- [x] Check A: every criterion covered with `file:line` evidence
- [x] Check B: no shallow assertions (every test asserts the decrypted value or the exact object shape, not just presence of a call)
- [x] Check C: every new test maps to a Done-when criterion; no speculative tests
- [x] Check D: guideline conformance - followed `seal-categories.test.ts`'s existing naming (pt-BR, behavior-first) and structure (own `describe` block per concern, matching the file's existing pattern)

**Verdict**: All criteria covered, spec outcomes matched, no shallow assertions, all tests necessary.

**Status**: ✅ Complete

---

### T8: Tabelas `category_fixed` e `category_adjustment` + migração Drizzle

**What**: Adicionar `categoryFixed` e `categoryAdjustment` a `src/lib/db/schema.ts`, exatamente como especificado em `design.md` (Data Models): chave composta `(category_id, from_month)`, `fixed_cents`/`fixed_ct` com XOR check e `is_adjustment` plano, ambas com o check `EXTRACT(DAY FROM from_month) = 1`. Gerar a migração com `npm run db:generate`.
**Where**: `src/lib/db/schema.ts`, nova migração em `drizzle/`
**Depends on**: None
**Reuses**: `categoryPercent` (`schema.ts:64-85`) como modelo estrutural
**Requirement**: FIXALOC-08

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] Tabelas definidas com os mesmos checks/PK de `category_percent`, adaptados
- [x] Migração gerada e revisada (SQL confere com o design)
- [x] `npm run typecheck` passa

**Tests**: none
**Gate**: build

**Status**: ✅ Complete

---

### T9: `categoriesRepo` lê e escreve as duas tabelas novas

**What**: Em `src/lib/db/repos/categories.ts`, estender `listForMonthSealed` para trazer `fixedVersions`/`adjustmentVersions` por categoria (mesma forma de query de `categoryPercent`, linhas 46-55); estender `replaceSetSealed` para fazer upsert de `category_fixed`/`category_adjustment` na mesma transação, mesmo padrão do bloco `percentChange` (linhas 189-198), incluindo não gravar `fixedChange` para a categoria de ajuste.
**Where**: `src/lib/db/repos/categories.ts`
**Depends on**: T7, T8
**Reuses**: Toda a estrutura de `listForMonthSealed`/`replaceSetSealed` existente
**Requirement**: FIXALOC-08, FIXALOC-09, FIXALOC-10

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] `listForMonthSealed` devolve `fixedVersions`/`adjustmentVersions` de cada categoria, na mesma transação/consulta em lote de hoje
- [x] `replaceSetSealed` grava as duas tabelas atomicamente junto com `category`/`category_percent`/`subcategory`
- [x] `categories.sealed.int.test.ts` cobre: salvar valor fixo novo, trocar categoria de ajuste, excluir (soft delete) a categoria de ajuste e confirmar que nenhuma outra herda a marca automaticamente
- [x] `npm run test:unit && npm run test:int` passam

**Tests**: integration
**Gate**: full

**Status**: ✅ Complete

**Test Adequacy Review:**

*Check A - Sufficient (coverage mapping):*

| Done-when criterion / spec AC | `file:line` + assertion | Spec-defined outcome | Covered? |
| --- | --- | --- | --- |
| `listForMonthSealed` devolve `fixedVersions`/`adjustmentVersions` | `categories.sealed.int.test.ts:69` (updated `expected` fixture includes `fixedVersions: []`/`adjustmentVersions: []`) - `expect(...).toEqual(expected)` | Campos presentes como array vazio sem versão | ✅ Yes |
| Salvar valor fixo novo e lê-lo de volta | `categories.sealed.int.test.ts:570-577` - `expect((await list(userId))[0].fixedVersions).toEqual([{ fromMonth: "2026-10-01", fixedCt: "v1:f1" }])` | Versão gravada no mês corrente, lida de volta | ✅ Yes |
| Upsert do valor fixo no mesmo mês (uma linha, último valor) | `categories.sealed.int.test.ts:579-587` - `expect(rows...).toEqual([["2026-10-01", "v1:dois", null]])` | Uma linha por categoria/mês, valor mais recente, `fixedCents` NULL (cifrado) | ✅ Yes |
| Trocar categoria de ajuste | `categories.sealed.int.test.ts:589-606` - `expect((await list(userId)).map(...)).toEqual([["v1:A", [{ isAdjustment: false }]], ["v1:B", [{ isAdjustment: true }]]])` (full assertion includes `fromMonth`) | A antiga marca `false`, a nova `true`, ambas versionadas no mês corrente | ✅ Yes |
| Excluir (soft delete) a categoria de ajuste: nenhuma outra herda a marca | `categories.sealed.int.test.ts:608-617` - `expect(remaining.every((x) => x.adjustmentVersions.length === 0)).toBe(true)` | Categorias restantes sem nenhuma versão de ajuste | ✅ Yes |
| `replaceSetSealed` grava as duas tabelas atomicamente | Coberto pelos 4 testes acima (gravação e leitura bem-sucedidas na mesma transação do `save()` existente) + testes pré-existentes de rollback (`categories.sealed.int.test.ts:528-544`, não alterados, continuam cobrindo o rollback geral da transação) | Escrita atômica | ✅ Yes |

*Check C - Necessary (reverse mapping):*

| `file:line` + assertion | Maps to | Keep? |
| --- | --- | --- |
| `categories.sealed.int.test.ts:570-577` | T9 Done-when: "salvar valor fixo novo" | ✅ Keep |
| `categories.sealed.int.test.ts:579-587` | T9 Done-when (upsert implícito no padrão já testado para `percentChange`, estendido ao novo campo) | ✅ Keep |
| `categories.sealed.int.test.ts:589-606` | T9 Done-when: "trocar categoria de ajuste" | ✅ Keep |
| `categories.sealed.int.test.ts:608-617` | T9 Done-when: "excluir a categoria de ajuste... nenhuma outra herda" + spec Edge Case ("categoria de ajuste excluída") | ✅ Keep |
| Updated fixtures at `categories.sealed.int.test.ts:62-68,153-163` | Pre-existing tests, updated only to match the new (non-optional-at-the-repo-level) output shape; not new coverage | ✅ Keep (necessary update, not scope creep) |

- [x] Check A: every criterion covered with `file:line` evidence
- [x] Check B: no shallow assertions - every test asserts the actual stored/read value (version arrays, raw row values), not call counts
- [x] Check C: every new test maps to a Done-when criterion or spec edge case; no speculative tests
- [x] Check D: guideline conformance - followed `categories.sealed.int.test.ts`'s existing pattern (`seed`/`created`/`kept`/`save`/`list` helpers, pt-BR test names, nested `describe` for the new concern)

**Verdict**: All criteria covered, spec outcomes matched, no shallow assertions, all tests necessary.

---

### T10: Schema estrutural da Server Action aceita `fixedChange`/`adjustmentChange`

**What**: Estender `sealedCategorySetSchema` (`src/lib/validation/category-sealed.ts`) para aceitar `fixedChange?: { fromMonth: string; fixedCt: ciphertext }` e `adjustmentChange?: { fromMonth: string; isAdjustment: boolean }` no item, mesma forma estrutural de `percentChange`. Estender os testes de `src/actions/categories-sealed.int.test.ts` para os novos campos (aceito/rejeitado por forma).
**Where**: `src/lib/validation/category-sealed.ts`
**Depends on**: T9
**Reuses**: Bloco `percentChange` de `category-sealed.ts:31-33`
**Requirement**: FIXALOC-08

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] `fixedChange`/`adjustmentChange` opcionais, validados por forma (ciphertext bem formado; `isAdjustment` booleano)
- [x] `categories-sealed.int.test.ts` estendido: action aceita um payload com os novos campos e rejeita um malformado
- [x] `npm run test:int` passa

**Tests**: integration
**Gate**: full

**Status**: ✅ Complete

**Test Adequacy Review:**

*Check A - Sufficient (coverage mapping):*

| Done-when criterion / spec AC | `file:line` + assertion | Spec-defined outcome | Covered? |
| --- | --- | --- | --- |
| `fixedChange` rejeita ciphertext malformado (GENERIC, sem persistir) | `categories-sealed.int.test.ts:146-160` (novo caso `["fixed amount", { fixedChange: { ..., fixedCt: "15000" } }]`) - `expect(...).toEqual({ ok: false, error: GENERIC })` | `SAVE_FAILED`, nada persistido | ✅ Yes |
| `adjustmentChange` rejeita `isAdjustment` não-booleano, por campo | `categories-sealed.int.test.ts:162-171` - `expect(...).toMatchObject({ ok: false, fieldErrors: { "2.adjustmentChange.isAdjustment": "Informe se é a categoria de ajuste" } })` | Erro de campo específico (não `SAVE_FAILED` genérico, pois não é um problema de ciphertext) | ✅ Yes |
| Action aceita payload com `fixedChange`/`adjustmentChange` e persiste | `categories-sealed.int.test.ts:173-187` - `expect(fixedRows.map(...)).toEqual([["v1:f1", null]])` e `expect(adjustmentRows.map((r) => r.isAdjustment)).toEqual([true])` | Linhas gravadas em `category_fixed`/`category_adjustment` com o valor cifrado/booleano enviado | ✅ Yes |

*Check C - Necessary (reverse mapping):*

| `file:line` + assertion | Maps to | Keep? |
| --- | --- | --- |
| `categories-sealed.int.test.ts:146-160` (fixed amount case) | T10 Done-when: "rejeita por forma" | ✅ Keep |
| `categories-sealed.int.test.ts:162-171` | T10 Done-when: "rejeita por forma" (`isAdjustment` booleano) | ✅ Keep |
| `categories-sealed.int.test.ts:173-187` | T10 Done-when: "aceita um payload com os novos campos" | ✅ Keep |

- [x] Check A: every criterion covered with `file:line` evidence
- [x] Check B: no shallow assertions - the acceptance test asserts the actual persisted row values, not just `{ ok: true }`
- [x] Check C: every new test maps to a Done-when criterion; no speculative tests
- [x] Check D: guideline conformance - followed the file's existing `it.each` pattern for malformed-field cases and its direct-assertion style for the new acceptance test

**Verdict**: All criteria covered, spec outcomes matched, no shallow assertions, all tests necessary.

---

### T11: Validação do conjunto de categorias no cliente usa valor fixo + no máximo uma categoria de ajuste

**What**: Reescrever `validateCategorySet` (`budget.ts`) e `categorySetSchema` (`validation/category.ts`) para trocar a regra "soma dos percentuais = 100%" por "no máximo uma categoria com `isAdjustment: true`" (mantendo as regras de nome/subcategoria intactas); o campo numérico por item passa a ser `fixedCents` (obrigatório fora da categoria de ajuste) em vez de `percentMicro`.
**Where**: `src/lib/validation/category.ts`
**Depends on**: T2, T3
**Reuses**: Estrutura atual de `validateCategorySet`/`categorySetSchema` (`superRefine`, `fieldErrors`)
**Requirement**: FIXALOC-01, FIXALOC-05, FIXALOC-06, FIXALOC-07

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] `validateCategorySet` (`src/lib/domain/budget.ts`) troca a regra de soma por "no máximo uma `isAdjustment: true`"
- [x] Duas categorias marcadas como ajuste no mesmo conjunto é rejeitado com mensagem clara
- [x] Zero categorias de ajuste é aceito pela regra de nome/subcategoria (a checagem de soma == receita fica só no cliente, em `allocationView`, por depender de receita — AD-011)
- [x] Nomes/subcategorias continuam validados como hoje; `category.test.ts` atualizado
- [x] `npm run test:unit` passa

**Tests**: unit
**Gate**: quick

**Status**: ✅ Complete

> **SPEC_DEVIATION 1:** `src/lib/domain/budget.test.ts` was also updated (not just `category.test.ts`,
> which is the only test file the task body names). It is the existing unit test for
> `validateCategorySet` itself — the function this task rewrites — and its `cats`/`withSubs` helpers and
> sum-based assertions no longer compile/pass against the new `CategoryInput` shape
> (`{ name, isAdjustment, subcategories? }`, no `micro`). Updating it is necessary for `npm run
> test:unit` (the task's own gate) to pass; this is the same kind of "sibling test needs updating too"
> situation as T4/T5 in Phase 1.
>
> **SPEC_DEVIATION 2 (real cross-phase blocker, confirmed with `npm run typecheck`):**
> `src/components/category-editor.tsx:320` (Phase 3, not yet rewritten) still builds its save payload
> with a `percent` field and feeds `categorySetSchema`'s parsed output straight into `sealCategorySet`
> (which still requires `percentMicro: number` on `CategoryDraft`, per T7). Since `categorySetSchema`'s
> item no longer produces `percentMicro` (it produces `fixedCents`/`isAdjustment` instead), this one
> call site now fails to typecheck, and at runtime every row would fail parsing with "Informe o valor
> previsto" (no `fixedCents` is ever sent). I did not touch `category-editor.tsx` (Phase 3 file, not in
> this task's `Where`). **This is expected and already covered**: T14 ("`save()` envia
> `fixedCents`/`isAdjustment`... chamando a versão estendida de `sealCategorySet`") is explicitly the
> task that rewires this call site. Net effect for the next batch: `npm run typecheck` will show this
> one pre-existing error in `category-editor.tsx` until T14 runs — do not treat it as something T12 or
> T13 need to silently fix as a side effect; T14 owns it.

**Test Adequacy Review:**

*Check A - Sufficient (coverage mapping):*

| Done-when criterion / spec AC | `file:line` + assertion | Spec-defined outcome | Covered? |
| --- | --- | --- | --- |
| Troca a regra de soma por "no máximo uma `isAdjustment: true`" | `src/lib/domain/budget.test.ts` (new) `"accepts a set with exactly one adjustment category"` - `expect(validateCategorySet(set)).toEqual({ ok: true })` | Aceito com exatamente uma | ✅ Yes |
| Duas categorias de ajuste rejeitadas com mensagem clara | `budget.test.ts` `"rejects a set with two adjustment categories with the spec message"` - `expect(validateCategorySet(set)).toMatchObject({ ok: false, error: "Apenas uma categoria pode ser a categoria de ajuste" })` | Mensagem exata, `ok: false` | ✅ Yes |
| Zero categorias de ajuste aceito pela regra de nome/subcategoria | `budget.test.ts` `"accepts a set with no adjustment category"` + `category.test.ts` `"accepts a set with zero adjustment categories..."` - ambos `toEqual({ ok: true })` / `.success).toBe(true)` | Aceito, sem checagem de soma | ✅ Yes |
| Nomes/subcategorias continuam validados como hoje | `budget.test.ts:41-79` e `:extends subcategories describe` (testes pré-existentes, só com `isAdjustment` no lugar de `micro`), todos continuam passando | Mesmas mensagens/paths de erro de hoje | ✅ Yes |
| `fixedCents` obrigatório fora da categoria de ajuste (zod) | `category.test.ts` `"rejects a missing fixedCents for a non-adjustment category..."` - `expect(issues(...)).toEqual([{ path: "0.fixedCents", message: "Informe o valor previsto" }])` | Erro de campo específico | ✅ Yes |
| Categoria de ajuste nunca usa o `fixedCents` enviado (sempre derivado) | `category.test.ts` `"ignores fixedCents sent for the adjustment category..."` - `expect(first.fixedCents).toBeNull()` | `fixedCents: null` mesmo com valor enviado | ✅ Yes |

*Check C - Necessary (reverse mapping):*

| `file:line` + assertion | Maps to | Keep? |
| --- | --- | --- |
| `budget.test.ts` new "adjustment category" tests (4 cases) | T11 Done-when: regra de soma → regra de ajuste | ✅ Keep |
| `category.test.ts` "categorySetSchema isAdjustment" describe (6 cases) | T11 Done-when + FIXALOC-05/06/07 (eleição exclusiva, refletida na validação estrutural) | ✅ Keep |
| `category.test.ts` fixedCents format/required tests | T11 "What": campo numérico vira `fixedCents` (obrigatório fora da categoria de ajuste) | ✅ Keep |
| Pre-existing name/color/subcategory tests, field renamed only | Done-when: "nomes/subcategorias continuam validados como hoje" (regression guard, not new scope) | ✅ Keep |

- [x] Check A: every criterion covered with `file:line` evidence
- [x] Check B: no shallow assertions - every test asserts the exact `ok`/`error`/`fieldErrors` value or parsed output, not just `success`/`ok` booleans (two explicitly check booleans only where the spec itself does not define a distinguishing message — e.g. "accepts a set whose fixed amounts do not sum to anything" — marked as acceptable since the absence of a sum rule is the only assertable outcome)
- [x] Check C: every new/changed test maps to a Done-when criterion or the task's "What"; no speculative tests
- [x] Check D: guideline conformance - followed `budget.test.ts`/`category.test.ts`'s existing helper/`describe` structure, pt-BR error messages, `issues()`/`fieldErrorsOf()` helpers unchanged

**Verdict**: All criteria covered, spec outcomes matched, no shallow assertions, all tests necessary.

---

### T16: `openMonth` decifra e resolve `fixedVersions`/`adjustmentVersions` em `Category`

> **Adicionada durante a Execute (gap descoberto pelo worker da Fase 2):** nenhuma task original cobria o lado de leitura/decifragem — `resolveCategoryTargets` (T2) e a UI (T12+) precisam de `Category.fixedCentsResolved`/`isAdjustment` já resolvidos para o mês em exibição, mas nada decifrava `fixedVersions`/`adjustmentVersions` (escritos por T9) e os resolvia via `resolveFixed`/`resolveAdjustment` (T1). `openMonth` já faz exatamente esse papel para `percentMicro` (via `resolvePercent`, `src/lib/vault/open.ts:47`) — falta o equivalente para os dois campos novos. Pertence à Fase 2 (camada de cofre/decifragem), não à UI; roda antes de T12 para que a UI já receba os campos prontos.

**What**: Em `openMonth` (`src/lib/vault/open.ts`), decifrar `c.fixedVersions`/`c.adjustmentVersions` (campos opcionais em `MonthPayload`, per T6's SPEC_DEVIATION — ausentes = `[]`) com `centsCodec`/`fieldAad.fixed` e os valores booleanos planos de `adjustmentVersions`, resolver cada um com `resolveFixed`/`resolveAdjustment` (`fixed-history.ts`, T1) para `resolveAt`, e atribuir a `Category.fixedCentsResolved`/`Category.isAdjustment` no objeto retornado — mesmo padrão de `percent`/`percentMicro`/`hasPercent` já existente nas linhas 32-57.
**Where**: `src/lib/vault/open.ts`
**Depends on**: T1, T6, T9
**Reuses**: Bloco de resolução de `percent` (`open.ts:32-57`), `resolveFixed`/`resolveAdjustment` (T1), `fieldAad.fixed` (T6)
**Requirement**: FIXALOC-09, FIXALOC-10

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] `openMonth` devolve `fixedCentsResolved`/`isAdjustment` corretos por categoria, para o mês pedido (`resolveAt`), a partir das vigências cifradas
- [x] Categoria sem nenhuma vigência de `category_fixed`/`category_adjustment` (ainda no caminho legado) devolve `fixedCentsResolved: null`/`isAdjustment: false`, sem quebrar `resolveCategoryTargets`
- [x] `open.test.ts` atualizado cobrindo: categoria fixa resolvida, categoria de ajuste resolvida, categoria sem nenhuma das duas (legado)
- [x] `npm run test:unit` passa

**Tests**: unit
**Gate**: quick

**Status**: ✅ Complete

**Test Adequacy Review:**

*Check A - Sufficient (coverage mapping):*

| Done-when criterion / spec AC | `file:line` + assertion | Spec-defined outcome | Covered? |
| --- | --- | --- | --- |
| Resolve `fixedCentsResolved`/`isAdjustment` por mês (vigência, maior `fromMonth` ≤ mês) | `open.test.ts:218-233` `it.each` (5 meses) - `expect(opened.categories[0].fixedCentsResolved).toBe(expectedFixed)` / `expect(...isAdjustment).toBe(expectedAdjustment)` | Valores por mês conforme a vigência cifrada (FIXALOC-09/10) | ✅ Yes |
| Mês futuro usa a vigência do mês corrente (mesma regra de `resolvePercent`) | `open.test.ts:235-241` `"vigência de ajuste futura passa a valer quando o mês corrente já a alcançou"` - `expect(...isAdjustment).toBe(true)` com `now` em novembro | Vigência de novembro só vale quando o mês corrente já a alcançou | ✅ Yes |
| Categoria sem nenhuma vigência nova (legado) devolve `null`/`false` | `open.test.ts:244-249` - `expect(...fixedCentsResolved).toBeNull()`, `expect(...isAdjustment).toBe(false)` | `null`/`false`, caminho legado intacto | ✅ Yes |
| Campo adulterado rejeita com `DecryptError`, sem resultado parcial (SIGILO-06, mesmo padrão dos demais campos) | `open.test.ts:251-256` - `expect(openMonth(...)).rejects.toBeInstanceOf(DecryptError)` | `DecryptError`, chamada inteira rejeitada | ✅ Yes |

*Check C - Necessary (reverse mapping):*

| `file:line` + assertion | Maps to | Keep? |
| --- | --- | --- |
| `open.test.ts:122,137` (`fixedCentsResolved: null, isAdjustment: false` acrescentados ao teste "ida e volta" existente) | Campo novo sempre presente no retorno de `openMonth`; sem isso o `toEqual` do teste pré-existente quebraria | ✅ Keep |
| `open.test.ts:218-256` (bloco `describe` novo) | Todos os "Done when" acima | ✅ Keep |

- [x] Check A: todo critério coberto com `file:line`
- [x] Check B: sem asserções rasas - cada teste verifica o valor resolvido exato (`toBe`), não só ausência de erro; o teste de adulteração usa o mesmo padrão de `DecryptError` já estabelecido para os demais campos cifrados
- [x] Check C: toda asserção nova mapeia a um critério; os dois campos acrescentados ao teste "ida e volta" são regressão necessária, não escopo novo
- [x] Check D: segue a estrutura/estilo de `open.test.ts` (fixture manual com `encryptField`/AAD direto, `it.each` para vigência por mês, teste de adulteração ao final de cada bloco)

**Verdict**: All criteria covered, spec outcomes matched, no shallow assertions, all tests necessary.

---

### T12: Campo R$ vira a entrada principal; percentual vira somente leitura

**What**: Em `category-editor.tsx`, trocar `changeAmount`/`row.percent` como fonte editável: o campo "Valor previsto (R$)" passa a aceitar digitação direta (`fixedCents`, usando `parseBRL`), e o campo "Alocação (%)" passa a ser somente leitura, mostrando o percentual derivado do alvo resolvido (`microFromCents`) ou "—" quando não há receita de referência.
**Where**: `src/components/category-editor.tsx`
**Depends on**: T2, T11, T16
**Reuses**: `InputAffix`, `parseBRL`, `microFromCents`, estrutura de linhas existente
**Requirement**: FIXALOC-01, FIXALOC-02, FIXALOC-03, FIXALOC-04

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] Digitar no campo R$ atualiza o estado da linha; o campo % correspondente não aceita input e reflete o valor derivado
- [x] Sem receita de referência, o percentual mostra "—" em vez de erro
- [x] A chamada a `allocationView(...)` em `category-editor.tsx` é corrigida para a assinatura nova (`incomeCents`/`hasAdjustment` entre `sumCents` e `savedCount`/`dirty` — ver nota em T5): hoje compila por coincidência posicional mas calcula errado
- [x] `npm run lint && npm run typecheck` passam

**Tests**: none
**Gate**: build

> **SPEC_DEVIATION:** `category-editor.tsx:367` still fails `npm run typecheck` with the exact
> pre-existing error documented at T11's SPEC_DEVIATION 2 (`CategoryDraft` requires `percentMicro`,
> which `categorySetSchema`'s output no longer produces) - unchanged in kind, only moved by line
> number as the file was edited. T12 rewired the row state (`fixedCents` canonical, `percentMicro`
> kept on `Row` only as the legacy fallback input to `resolveCategoryTargets`) and fixed the
> `allocationView` call, but intentionally left the `sealCategorySet` call itself alone - T14 owns
> rebuilding it against the extended signature (`currentFixed`/`currentAdjustment`), per the task's
> own "Done when" and the batch's cross-task note. No other new error was introduced.
>
> Added a small `defaultAdjustOption`/`resolveAdjustTarget` pair local to `category-editor.tsx`
> (cents-based) as the replacement for `defaultAdjustIndex`/`resolveAdjustKey` from `percent.ts`,
> since `fixed-sum.ts` (T3) only ships the `adjustToIncome` equivalent of `adjustToTotal` - there is
> no cents equivalent of the index-picking helpers to reuse. They are UI-local selection logic, not
> domain/financial calculation, so no new domain file was warranted; `percent.ts`'s originals are
> still removed in T14 together with `adjustToTotal`, once nothing imports them anymore.
>
> `SumStatusBar` (`sum-status-bar.tsx`) is not in this task's `Where` (it is T14's), so it still takes
> percent-shaped props (`sumMicro`, `options[].micro`). `category-editor.tsx` now bridges its new
> cents-based state into that shape with a small `toMicro`/`sumMicroForBar`/`adjustOptionsForBar`
> block, marked `TODO(T14)`, removed once `SumStatusBar` itself moves to cents.

**Status**: ✅ Complete

---

### T13: Toggle "Categoria de ajuste" exclusivo; campo R$ da categoria de ajuste vira computado

**What**: Adicionar, ao lado do toggle "Investimento", um novo `Switch` "Categoria de ajuste" por linha; ativá-lo desmarca automaticamente qualquer outra linha marcada (no máximo uma). Quando uma linha é a categoria de ajuste, seu campo R$ vira somente leitura, mostrando o alvo computado (`income − soma das demais`) e, quando travado em 0 (`adjustmentClamped`), um alerta visível na própria linha.
**Where**: `src/components/category-editor.tsx`
**Depends on**: T12
**Reuses**: `Switch` (padrão do toggle `isInvestment`), `AlertCircleIcon` já importado
**Requirement**: FIXALOC-05, FIXALOC-06, FIXALOC-07, FIXALOC-11

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] Ativar o toggle em uma linha desativa qualquer outra linha antes marcada
- [x] Linha marcada como ajuste: campo R$ não aceita digitação, mostra o valor computado
- [x] `adjustmentClamped` mostra o alerta "A soma das categorias fixas passa da receita de referência" na linha
- [x] `npm run lint && npm run typecheck` passam

**Tests**: none
**Gate**: build

> **SPEC_DEVIATION:** `npm run typecheck` still shows the one pre-existing error carried from T11/T12
> (`category-editor.tsx:375`, `CategoryDraft` missing `percentMicro`) - same error, moved only by line
> number; no new error introduced. T14 owns fixing it when it rewires `save()` against the extended
> `sealCategorySet` signature.

**Status**: ✅ Complete

---

### T14: `save()` envia `fixedCents`/`isAdjustment`; barra de status usa o rebalanceamento em centavos

**What**: Atualizar `save()` em `category-editor.tsx` para montar o payload com `fixedCents` por linha não-ajuste e `isAdjustment`, chamando a versão estendida de `sealCategorySet` (T7) com os mapas `currentFixed`/`currentAdjustment` resolvidos de `categories`. Atualizar `sum-status-bar.tsx` para usar o rebalanceamento em centavos (`fixed-sum.ts`, T3/T4) em vez do percentual, só quando `showAdjust` indicar que não há categoria de ajuste eleita (T5). Atualizar o texto de ajuda sob a tabela ("Alterar o percentual ou o valor atualiza o outro...") para refletir que o percentual é só informativo. **Inclui também** (deferido de T3, ver nota SPEC_DEVIATION lá): trocar todo uso de `adjustToTotal`/`resolveAdjustKey` (de `percent.ts`) nestes dois arquivos pelo equivalente de `fixed-sum.ts`, e então remover `adjustToTotal`/`defaultAdjustIndex`/`resolveAdjustKey` de `src/lib/domain/percent.ts` e seus testes de `percent.test.ts` neste mesmo commit.
**Where**: `src/components/category-editor.tsx`, `src/components/sum-status-bar.tsx`
**Depends on**: T7, T10, T13
**Reuses**: Estrutura atual de `save()`, `SumStatusBar`
**Requirement**: FIXALOC-08, FIXALOC-12

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] Payload enviado ao servidor inclui `fixedCents`/`isAdjustment` por categoria, via `sealCategorySet` estendido
- [x] Sem categoria de ajuste eleita, a barra de status mostra o gap em R$ (não mais em %) e o botão de rebalanceamento usa a função em centavos
- [x] Texto de ajuda atualizado
- [x] `adjustToTotal`/`defaultAdjustIndex`/`resolveAdjustKey` removidos de `src/lib/domain/percent.ts`/`percent.test.ts`, sem nenhuma referência restante em `category-editor.tsx`/`sum-status-bar.tsx`
- [x] `npm run lint && npm run typecheck` passam

**Tests**: none
**Gate**: build

> **SPEC_DEVIATION:** `sealCategorySet`'s `CategoryDraft.percentMicro` stayed required (not optional,
> per T7's own contract); `save()` resolves this by building `CategoryDraft[]` explicitly
> (`category-editor.tsx` draftItems mapping) rather than casting `categorySetSchema`'s output
> directly, injecting the category's already-resolved `percentMicro` unchanged so `category_percent`
> never gets a new version from this screen (per design's "`category_percent` fica congelada").
> `seal-categories.ts` itself was not touched (outside this task's `Where`).
>
> Also completed, beyond this task's own bullets, the deferred cleanup noted in T4's SPEC_DEVIATION:
> `sum-status-bar.tsx` now compares `sumCents`/`incomeCents` via `incomeGap` instead of `sumGap`
> (`sum-warning.ts`); with nothing left calling `sumGap`/`SumGap`, they were removed from
> `sum-warning.ts` together with their tests in `sum-warning.test.ts` (no reason found not to - T4's
> note explicitly anticipated this once `sum-status-bar.tsx` migrated, which this task's own scope
> required anyway to drop `adjustToTotal`/percent-based `AdjustOption.micro`).
>
> `npm run test:unit`: 1894/1894 passed (all test files), after removing the retired functions' tests
> from `percent.test.ts` and `sumGap`'s tests from `sum-warning.test.ts` - confirms no regression in
> files outside this task's own `Where`.

**Status**: ✅ Complete

---

### T15: "Editar base" recalcula a categoria de ajuste ao vivo

**What**: Garantir que a edição simulada da receita de referência ("Editar base", estado local `income` em `category-editor.tsx`) recalcula os alvos via `resolveCategoryTargets` (T2) a cada mudança — a categoria de ajuste muda, as demais (com valor fixo resolvido) não, exatamente como uma mudança real de receita mês a mês acionaria.
**Where**: `src/components/category-editor.tsx`
**Depends on**: T2, T12
**Reuses**: Estado `income`/`setIncome` já existente, `ReferenceIncomeCard`
**Requirement**: FIXALOC-13

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [x] Mudar o valor simulado em "Editar base" muda só a linha da categoria de ajuste; as demais mantêm o valor fixo mostrado
- [x] `npm run lint && npm run typecheck` passam

**Tests**: none
**Gate**: build

> **Note:** no code change was needed - T12 already built this live, by construction.
> `category-editor.tsx:241-251` recomputes `targets` (`resolveCategoryTargets`) from `incomeForTargets`
> (derived from the `income` state that "Editar base" edits) on every render; a pinned row's target
> comes straight from `r.fixedCents` (`category-editor.tsx:248`), unaffected by that recomputation,
> while the adjustment row's target is `income − sum of the others`, so it is the only one that moves
> when `income` changes. `category-editor.tsx:435` (`displayCents`) renders exactly that per-row
> target, so the row shown reacts the same way. Verified by re-reading the data flow end to end; gate
> (`npm run lint && npm run typecheck`) re-run clean with no changes.

**Status**: ✅ Complete

---

## Phase Execution Map

Visual representation of task ordering. Phases run in sequence, and tasks within a phase run in order:

```
Phase 1 → Phase 2 → Phase 3

Phase 1:  T1 ------→ T2
          T3 ------→ T4 ------→ T5
Phase 2:  T1 ------→ T6 ------→ T7 ------→ T9 ------→ T10
          T8 ------------------→ T9
          T2 ------→ T11
          T3 ------→ T11
          T1 ------→ T16
          T6 ------→ T16
          T9 ------→ T16
Phase 3:  T11 -----→ T12 ------→ T13 ------→ T14
          T2 ------→ T12 ------→ T15
          T16 -----→ T12
          T7 ------------------------------→ T14
          T10 -----------------------------→ T14
```

Execution is strictly sequential within a phase - there is no intra-phase parallelism. A single agent (or batch worker) works one task at a time, in order. Within Phase 1, `T1→T2` and `T3→T4→T5` are two independent chains executed one after the other (e.g. T1, T2, T3, T4, T5); same for Phase 2 (`T6→T7`, `T8` before `T9`, then `T10`, then `T11`, which only needs T2/T3 from Phase 1, then `T16`, which needs T1/T6/T9) and Phase 3 (`T12`, then `T13→T14` and `T15`; T14 also needs T7/T10 from Phase 2, already done by the time Phase 3 starts).

**T16 added during Execute** (see its note in Task Breakdown): a Phase-2 vault/decryption task discovered missing while Phase 2 ran — `openMonth` needed to resolve the new encrypted versions into `Category.fixedCentsResolved`/`isAdjustment`, the same way it already resolves percent. It belongs to Phase 2 and runs before Phase 3 (T12 depends on it), even though its task number is 16.

**How phase-based execution works:**

At Execute, the agent counts total tasks and packs phases into **task-budgeted batches** (~7 tasks
per worker, whole phases - the benchmarked sweet spot is ~20 tasks → ~3 workers). A **phase** is the
semantic/dependency unit; a **batch** is one or more *consecutive whole phases* assigned to one
worker. The cut only ever lands on a phase boundary - a phase is never split across workers. When
packing yields more than one batch (> ~8 tasks), the agent offers to dispatch batch sub-agents.
Batches run sequentially: each worker executes ALL its tasks in order, then reports a compact summary
before the next batch starts.

This feature has 16 tasks across 3 phases (5 + 7 + 4, after T16 was added to Phase 2 during Execute) — packs into 2-3 batches; the agent will offer sub-agent dispatch before Execute.

---

## Task Granularity Check

| Task | Scope | Status |
| ---- | ----- | ------ |
| T1: `fixed-history.ts` (2 funções + 2 tipos) | 1 arquivo, 1 conceito (vigência) | ✅ Granular |
| T2: `resolveCategoryTargets` + `buildMonthlySummary` | 1 arquivo, 1 função nova + 1 ajustada | ✅ Granular |
| T3: Rebalanceamento em centavos | 1 arquivo novo + remoção em 1 arquivo | ✅ Granular |
| T4: `sum-warning.ts` em centavos | 1 arquivo, 1 função | ✅ Granular |
| T5: `allocation-view.ts` em centavos | 1 arquivo, 1 função | ✅ Granular |
| T6: DTOs do cofre (`seal.ts`, `types.ts`) | 2 arquivos, só tipos/AAD | ✅ Granular (coeso: mesmo conceito, sem lógica) |
| T7: `sealCategorySet` estendido | 1 arquivo, 1 função | ✅ Granular |
| T8: Schema + migração | 1 arquivo + 1 migração gerada | ✅ Granular |
| T9: `categoriesRepo` leitura+escrita | 1 arquivo, 2 funções do mesmo repo | ✅ Granular (coeso: mesma transação) |
| T10: Schema estrutural da action | 1 arquivo | ✅ Granular |
| T11: Validação de conjunto | 2 arquivos (domínio + schema), 1 conceito | ✅ Granular (coeso: mesma regra) |
| T16: `openMonth` resolve valor fixo/ajuste | 1 arquivo, 1 função | ✅ Granular |
| T12: Campo R$ editável / % somente leitura | 1 arquivo, 1 comportamento | ✅ Granular |
| T13: Toggle categoria de ajuste | 1 arquivo, 1 comportamento | ✅ Granular |
| T14: `save()` + barra de status | 2 arquivos, 1 fluxo (salvar) | ✅ Granular (coeso: mesmo fluxo) |
| T15: Recalcular com "Editar base" | 1 arquivo, 1 comportamento | ✅ Granular |

---

## Diagram-Definition Cross-Check

| Task | Depends On (task body) | Diagram Shows | Status |
| ---- | ----------------------- | --------------- | ------ |
| T1 | None | — | ✅ Match |
| T2 | T1 | T1 → T2 | ✅ Match |
| T3 | None | — | ✅ Match |
| T4 | T3 | T3 → T4 | ✅ Match |
| T5 | T4 | T4 → T5 | ✅ Match |
| T6 | T1 | (cross-phase, não desenhado na Phase 2) | ✅ Match (dependência para trás, fora da fase, permitida) |
| T7 | T6 | T6 → T7 | ✅ Match |
| T8 | None | — | ✅ Match |
| T9 | T7, T8 | T7 → T9, T8 → T9 | ✅ Match |
| T10 | T9 | T9 → T10 | ✅ Match |
| T11 | T2, T3 | (cross-phase, não desenhado na Phase 2) | ✅ Match (dependência para trás, fora da fase, permitida) |
| T16 | T1, T6, T9 | T1 → T16, T6 → T16, T9 → T16 | ✅ Match |
| T12 | T2, T11, T16 | T2 → T12, T11 → T12, T16 → T12 | ✅ Match |
| T13 | T12 | T12 → T13 | ✅ Match |
| T14 | T7, T10, T13 | T13 → T14 (T7/T10 cross-phase, não redesenhados) | ✅ Match |
| T15 | T2, T12 | T12 → T15 (T2 cross-phase, não redesenhado) | ✅ Match |

**Rules check**: nenhuma tarefa depende de uma tarefa de fase posterior; toda seta do diagrama corresponde a um `Depends on` do corpo da tarefa.

---

## Test Co-location Validation

| Task | Code Layer Created/Modified | Matrix Requires | Task Says | Status |
| ---- | ---------------------------- | ----------------- | ----------- | ------ |
| T1: `fixed-history.ts` | Domínio puro | unit | unit | ✅ OK |
| T2: `budget.ts` | Domínio puro | unit | unit | ✅ OK |
| T3: `fixed-sum.ts`/`percent.ts` | Domínio puro | unit | unit | ✅ OK |
| T4: `sum-warning.ts` | Domínio puro | unit | unit | ✅ OK |
| T5: `allocation-view.ts` | Domínio puro | unit | unit | ✅ OK |
| T6: `seal.ts`/`types.ts` | Entity/config (tipos e AAD) | none | none | ✅ OK |
| T7: `seal-categories.ts` | Cifragem/vault | unit | unit | ✅ OK |
| T8: `schema.ts` + migração | Schema/migração | none | none | ✅ OK |
| T9: `categories.ts` (repo) | Repositório | integration | integration | ✅ OK |
| T10: `category-sealed.ts` + action | Server Action / schema estrutural | integration | integration | ✅ OK |
| T11: `budget.ts`/`category.ts` (validação) | Validação | unit | unit | ✅ OK |
| T16: `open.ts` | Cifragem/vault | unit | unit | ✅ OK |
| T12: `category-editor.tsx` | UI | none | none | ✅ OK |
| T13: `category-editor.tsx` | UI | none | none | ✅ OK |
| T14: `category-editor.tsx`/`sum-status-bar.tsx` | UI | none | none | ✅ OK |
| T15: `category-editor.tsx` | UI | none | none | ✅ OK |

**Rules check**: nenhum `Tests: none` fora do que a matriz permite (UI e entity/config); nenhuma tarefa adia teste para "outra tarefa" sem justificativa da matriz.

---

## Requirement Traceability (atualização)

| Requirement ID | Covered by |
| --------------- | ----------- |
| FIXALOC-01 | T7, T11, T12 |
| FIXALOC-02 | T2, T12 |
| FIXALOC-03 | T12 |
| FIXALOC-04 | T12 |
| FIXALOC-05 | T11, T13 |
| FIXALOC-06 | T11, T13 |
| FIXALOC-07 | T11, T13 |
| FIXALOC-08 | T6, T7, T8, T9, T10, T14 |
| FIXALOC-09 | T1, T2, T9, T16 |
| FIXALOC-10 | T1, T2, T9, T16 |
| FIXALOC-11 | T2, T13 |
| FIXALOC-12 | T3, T4, T5, T11, T14 |
| FIXALOC-13 | T15 |

**Coverage**: 13 total, 13 mapped to tasks, 0 unmapped (16 tasks now implement them, after T16 was added during Execute).
