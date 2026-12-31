# Valor Fixo com Categoria de Ajuste Design

**Spec**: `.specs/features/valor-fixo-ajuste/spec.md`
**Status**: Approved

---

## Architecture Overview

Hoje o percentual (`percent_micro`, cifrado em `category_percent`) é a única fonte de verdade: o valor em R$ é sempre `allocateCents(receita, percentMicro)`, recalculado ao vivo (AD-006/AD-007). A feature inverte isso para categorias "fixas" sem quebrar o invariante de AD-007 ("mês passado não muda") nem o de AD-011 (servidor nunca vê receita/valores em claro — todo cálculo que depende da receita roda só no navegador).

Duas tabelas de vigência novas, no mesmo padrão de `category_percent` (uma linha por mudança real, resolvida pelo maior `from_month` ≤ o mês):

- `category_fixed` — valor fixo em centavos, cifrado (`fixed_ct`), por categoria/mês.
- `category_adjustment` — flag booleana "é a categoria de ajuste", **não** cifrada (como `is_investment`), também versionada por mês, para que mudar a categoria de ajuste não altere o cálculo de meses passados.

`category_percent` fica congelada: nenhuma escrita nova a partir desta feature, mas continua lida para resolver o alvo de um mês que ainda não tem versão em `category_fixed`/`category_adjustment` (transição suave — um "Salvar" na nova tela grava, para o mês corrente em diante, uma vigência de `category_fixed` para cada categoria não-ajuste e uma de `category_adjustment` para a eleita, sem exigir uma migração em lote).

```mermaid
graph TD
    UI[CategoryEditor: valor R$ editável, % somente leitura, toggle 'categoria de ajuste'] -->|salva| Seal[sealCategorySet: cifra fixed_ct por categoria]
    Seal --> Action[saveCategoriesSealed] --> Repo[categoriesRepo.replaceSetSealed]
    Repo -->|upsert por categoria/mês| DBFixed[(category_fixed)]
    Repo -->|upsert só na categoria marcada/desmarcada| DBAdj[(category_adjustment)]
    Repo -. legado, sem escrita nova .-> DBPercent[(category_percent)]

    Read[categoriesRepo.listForMonthSealed] --> DBFixed
    Read --> DBAdj
    Read --> DBPercent
    Read --> Open[categories-client: abre tudo no navegador]
    Open --> Summary[buildMonthlySummary: resolve alvo por categoria]
    Summary -->|ajuste| Compute["receita − soma das demais (travado em 0 + alerta)"]
    Summary -->|fixa com versão| Literal[fixedCents resolvido]
    Summary -->|sem versão ainda| Legacy["allocateCents(receita, percentMicro) — caminho antigo"]
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --------- | -------- | ---------- |
| `PercentVersion`/`resolvePercent`/`monthStartOf` | `src/lib/domain/percent-history.ts` | Copiar o mesmo formato de resolução (`fromMonth` ≤ mês, maior vence) para `FixedVersion`/`resolveFixed` e `AdjustmentVersion`/`resolveAdjustment`, no mesmo arquivo. |
| `category_percent` (schema + migrations 0006–0008) | `src/lib/db/schema.ts`, `drizzle/` | Modelo estrutural para `category_fixed` (cifrado) e `category_adjustment` (plano, como `is_investment`). |
| `sealCategorySet`/`fieldAad.percent` | `src/lib/vault/seal-categories.ts`, `src/lib/vault/seal.ts` | Mesmo padrão de "só cifra e envia `...Change` quando o valor em força no mês corrente difere do novo" (linha 38-43 de `seal-categories.ts`), duplicado para `fixedChange`. `fieldAad` ganha `fixed: (userId, categoryId, fromMonth) => aad("category_fixed", "fixed_ct", userId, \`${categoryId}.${fromMonth}\`)`. |
| `centsCodec` | `src/lib/crypto/fields.ts` | Já existe e é usado para `transaction.amount_ct`; reaproveitado tal qual para `fixed_ct` (mesmo formato: inteiro de centavos). |
| `categoriesRepo.listForMonthSealed`/`replaceSetSealed` | `src/lib/db/repos/categories.ts` | Estende as mesmas queries/transação para ler e upsertar as duas tabelas novas, nos mesmos moldes de `categoryPercent`. |
| `allocateCents` | `src/lib/domain/budget.ts:69` | Continua usada no caminho legado (categoria sem versão de `category_fixed` ainda) e para derivar o percentual exibido a partir do valor resolvido (`microFromCents`, inverso). |
| `microFromCents` | `src/lib/domain/percent.ts:40` | Agora usada só para exibição (percentual derivado do valor fixo/ajuste resolvido), nunca mais para decidir o valor salvo. |
| `allocationView`/`sum-status-bar.tsx`/`sum-warning.ts` | `src/lib/domain/allocation-view.ts`, `src/components/sum-status-bar.tsx`, `src/lib/domain/sum-warning.ts` | Trocam a unidade de comparação de percentual (soma = 100%) para centavos (soma das fixas + ajuste computado = receita), só quando não há categoria de ajuste eleita — ver `Tech Decisions`. |
| `Switch` (shadcn) | `src/components/ui/switch.tsx` (já usado para `isInvestment`) | Reaproveitado para o novo toggle "Categoria de ajuste", mesma linha de `INVESTIMENTO`. |
| `parseBRL(..., { allowZero: true })` | `src/lib/domain/money.ts` | Usado para o valor digitado nas categorias fixas (zero passa a ser um valor fixo válido) e para o valor computado/travado em R$ 0,00 da categoria de ajuste. |

### Integration Points

| System | Integration Method |
| ------ | ------------------- |
| `buildMonthlySummary` (`budget.ts`) | Ganha acesso, por categoria, ao valor de `category_fixed`/`category_adjustment` já resolvidos pelo mês (os repos resolvem no servidor? **Não** — AD-011: tudo isso é cifrado; a resolução por mês roda no navegador depois de abrir as versões, igual a `resolvePercent` hoje). `buildMonthlySummary` recebe `fixedCentsResolved: number | null` e `isAdjustment: boolean` já prontos por categoria, calculados por uma função nova (`resolveCategoryTargets`) antes de chamar `buildMonthlySummary`. |
| `category_fixed` / `category_adjustment` (Postgres) | Mesma transação de `replaceSetSealed`, upsert com `onConflictDoUpdate` nos moldes de `categoryPercent` (linhas 189-198 de `categories.ts`). |
| `MonthPayload`/`CategorySetDto` (`src/lib/vault/types.ts`) | Ganham `fixedVersions`/`isAdjustmentVersions` (leitura) e `fixedChange`/`adjustmentChange` (escrita), paralelos a `versions`/`percentChange`. `ExportPayload`/`ImportPayload`/`LegacyPlain`/`LegacyPackage` **não** mudam (fora de escopo, confirmado com o usuário). |

---

## Components

### `src/lib/domain/fixed-history.ts` (novo)

- **Purpose**: Vigência mês a mês do valor fixo e da marcação de categoria de ajuste, espelhando `percent-history.ts`.
- **Location**: `src/lib/domain/fixed-history.ts`
- **Interfaces**:
  - `type FixedVersion = { fromMonth: string; fixedCents: number }`
  - `type AdjustmentVersion = { fromMonth: string; isAdjustment: boolean }`
  - `resolveFixed(versions: FixedVersion[], monthStart: string): number | null` — mesma regra de `resolvePercent`.
  - `resolveAdjustment(versions: AdjustmentVersion[], monthStart: string): boolean` — mesma regra; `false` quando nenhuma versão se aplica.
- **Dependencies**: `./month` (`monthStartOf`, já existe em `percent-history.ts`; reexportado ou importado de lá).
- **Reuses**: Formato e comentários de `percent-history.ts` (idêntico, só troca o nome do campo e o tipo do valor).

### `src/lib/domain/budget.ts` (editado)

- **Purpose**: `buildMonthlySummary` passa a calcular `targetCents` por um dos três caminhos (ajuste computado, fixo resolvido, legado por percentual) em vez de só `allocateCents(income, percentMicro)`.
- **Interfaces** (novas/alteradas):
  - `Category` ganha `fixedCentsResolved?: number | null` e `isAdjustment?: boolean` (calculados fora, injetados antes de `buildMonthlySummary` rodar — ver `resolveCategoryTargets`).
  - `resolveCategoryTargets(categories: Category[], incomeCents: number): { targetCents: number; adjustmentClamped: boolean }[]` (nova função, two-pass: 1) calcula o alvo de toda categoria não-ajuste (fixo resolvido ou legado por percentual); 2) para a categoria de ajuste (no máximo uma), `max(0, incomeCents − soma das demais)`, com `adjustmentClamped = true` quando o bruto seria negativo.
  - `buildMonthlySummary` passa a chamar `resolveCategoryTargets` internamente (ou recebê-lo pronto — ver Tech Decisions) em vez de `allocateCents` direto.
- **Dependencies**: `./percent` (`allocateCents`, caminho legado), `./fixed-history` (indiretamente, via quem resolve as versões antes de chamar).
- **Reuses**: `allocateCents`, `mulDivRound`.

### `src/lib/vault/seal-categories.ts` (editado)

- **Purpose**: Cifrar, além do nome e (legado) percentual, o valor fixo de cada categoria não-ajuste e a marcação da categoria de ajuste, só quando mudam no mês corrente.
- **Interfaces**:
  - `CategoryDraft` ganha `fixedCents?: number` (presente quando a categoria não é a de ajuste) e `isAdjustment: boolean`.
  - `sealCategorySet` ganha parâmetros `currentFixed: ReadonlyMap<string, FixedVersion[]>` e `currentAdjustment: ReadonlyMap<string, AdjustmentVersion[]>`, análogos a `current` (percent) — mesma lógica de "só inclui `fixedChange`/`adjustmentChange` quando o valor em força no mês difere do novo".
  - Saída (`CategorySetDto.items[]`) ganha `fixedChange?: { fromMonth: string; fixedCt: Ct }` e `adjustmentChange?: { fromMonth: string; isAdjustment: boolean }` (este último não cifrado — plano, igual `isInvestment`).
- **Dependencies**: `@/lib/crypto/aead` (`encryptField`), `@/lib/crypto/fields` (`centsCodec`), `./fixed-history`.
- **Reuses**: Estrutura exata do bloco `percentChange` já existente (linhas 38-43 e 58).

### `src/lib/db/schema.ts` (editado) + migração nova

- **Purpose**: Tabelas `category_fixed` e `category_adjustment`.
- **Modelo** (ver Data Models abaixo).
- **Reuses**: `categoryPercent` como template estrutural (mesma primary key composta, mesmo check de `from_month` no dia 1).

### `src/lib/db/repos/categories.ts` (editado)

- **Purpose**: `listForMonthSealed` passa a trazer também `fixedVersions` e `adjustmentVersions` por categoria; `replaceSetSealed` upserta as duas tabelas novas na mesma transação, com o mesmo `onConflictDoUpdate` de `categoryPercent` (linhas 189-198).
- **Reuses**: Toda a estrutura da transação existente (ids, soft delete, bloqueio por categoria/subcategoria com gasto).

### `src/components/category-editor.tsx` (editado)

- **Purpose**: Inverter a UI — o campo R$ vira a entrada principal (editável, exceto na categoria de ajuste, onde fica somente leitura/computado); o campo % vira somente leitura em toda categoria; novo toggle "Categoria de ajuste" ao lado de "Investimento", exclusivo (ativar um desativa qualquer outro).
- **Reuses**: `InputAffix`, `Switch`, `ColorPicker`, `SubcategoryEditor`, `AllocationProgress`, `SumStatusBar`, toda a estrutura de linhas/dialog de remoção.

### `src/lib/domain/allocation-view.ts` + `src/lib/domain/sum-warning.ts` + `src/components/sum-status-bar.tsx` (editados)

- **Purpose**: A regra "soma deve fechar" muda de unidade (percentual → centavos) e só se aplica quando **não há** categoria de ajuste eleita (ver Tech Decisions: `adjustToTotal`/`resolveAdjustKey`/`defaultAdjustIndex` de `percent.ts` são aposentados em favor de um equivalente em centavos).
- **Reuses**: O texto e tom (`over`/`under`/`exact`) de `sumGap`, só trocando a grandeza.

### `src/lib/validation/category.ts` (editado)

- **Purpose**: Troca a checagem `percent` + soma=100% por `fixedCents` (quando não-ajuste) + `isAdjustment` (no máximo um `true` no conjunto). A checagem "soma == receita" **não entra aqui** (precisa da receita, que o servidor nunca vê — AD-011): fica só no cliente, em `allocationView`/`CategoryEditor`, como já é hoje para o aviso visual.
- **Reuses**: Estrutura do schema atual (`z.object` + `superRefine`), trocando o campo validado.

---

## Data Models

### `category_fixed` (nova tabela)

```sql
CREATE TABLE "category_fixed" (
  "category_id" uuid NOT NULL REFERENCES "category"("id") ON DELETE CASCADE,
  "from_month" date NOT NULL,
  "fixed_cents" bigint,      -- plano, legado (sempre NULL em contas cifradas)
  "fixed_ct" text,           -- cifrado: "v1:<base64url>"
  PRIMARY KEY ("category_id", "from_month"),
  CHECK (("fixed_cents" IS NULL) <> ("fixed_ct" IS NULL)),
  CHECK (EXTRACT(DAY FROM "from_month") = 1)
);
```

### `category_adjustment` (nova tabela)

```sql
CREATE TABLE "category_adjustment" (
  "category_id" uuid NOT NULL REFERENCES "category"("id") ON DELETE CASCADE,
  "from_month" date NOT NULL,
  "is_adjustment" boolean NOT NULL,  -- plano, como category.is_investment
  PRIMARY KEY ("category_id", "from_month"),
  CHECK (EXTRACT(DAY FROM "from_month") = 1)
);
```

### Domínio (TypeScript)

```typescript
// src/lib/domain/fixed-history.ts
export type FixedVersion = { fromMonth: string; fixedCents: number };
export type AdjustmentVersion = { fromMonth: string; isAdjustment: boolean };

// src/lib/domain/budget.ts (Category, estendido)
export type Category = {
  // ...campos existentes (id, name, percentMicro, color, subcategories, hasPercent, deleted, isInvestment)
  fixedCentsResolved?: number | null; // resolvido fora, pelo mês em exibição
  isAdjustment?: boolean;             // resolvido fora, pelo mês em exibição
};
```

**Relationships**: `category_fixed`/`category_adjustment` têm a mesma forma 1:N com `category` que `category_percent` já tem (uma linha por mudança real). Resolução por mês é client-side, igual à de `category_percent` hoje — nenhuma tabela nova resolve no servidor (AD-011).

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| --------------- | -------- | ------------ |
| Soma das categorias fixas excede a receita (há categoria de ajuste eleita) | `resolveCategoryTargets` trava o alvo da categoria de ajuste em 0 e marca `adjustmentClamped: true` | Alerta visível na linha da categoria de ajuste e/ou na barra de status: "A soma das categorias fixas passa da receita de referência." |
| Nenhuma categoria marcada como ajuste e soma (fixas) ≠ receita | Mesma família de aviso de hoje (`sumGap`/`allocationView`), mas comparando centavos em vez de percentual | Botão "Salvar" desabilitado com a mesma barra de status, texto adaptado ("Some a receita para salvar" em vez de "Some 100%"). |
| Valor digitado inválido no campo R$ (texto não numérico, negativo) | `parseBRL` já rejeita; mesma mensagem de erro por linha de hoje | Mensagem de erro sob o campo, sem alterar o valor salvo. |
| Categoria de ajuste excluída (soft delete) | Nenhuma versão nova de `category_adjustment` é gravada para ela; nenhuma outra categoria herda `isAdjustment: true` automaticamente | Conjunto volta ao caso "sem categoria de ajuste eleita" (ver acima), até o usuário marcar outra. |
| Receita de referência indisponível (0 ou vazia) | Percentual exibido mostra "—"; `resolveCategoryTargets` não tenta calcular a categoria de ajuste (fica indefinida/"—" também) | Mesma UX de hoje quando a receita está vazia (campo some desabilitado, como já ocorre no campo R$ atual). |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| ------- | --------------------- | ------ | ----------- |
| `adjustToTotal`/`defaultAdjustIndex`/`resolveAdjustKey` (rebalanceamento manual por percentual) ficam órfãos | `src/lib/domain/percent.ts:47-106`, usados em `category-editor.tsx:243-253,420-425` | Código morto se deixado como está; usuário visual perde o botão "Descontar/Acrescentar" se simplesmente removido sem substituto | Tasks devem trocar essas 3 funções por um equivalente em centavos (mesma fórmula, outra unidade) usado só no caso "sem categoria de ajuste eleita"; as funções antigas em micro-percentual são removidas junto (não ficam mortas). |
| `buildMonthlySummary` é usada também fora do editor (resumo mensal, metas) e teria que continuar funcionando para meses sem nenhuma versão nova | `src/lib/domain/budget.ts:158-200` e chamadores (resumo, liberdade financeira) | Regressão no resumo de meses que nunca passaram pela nova tela, se o caminho legado (percentual) não for mantido corretamente | O design mantém `allocateCents(income, percentMicro)` como terceiro caminho (fallback) exatamente para isso; uma task de integração deve cobrir "mês sem `category_fixed`/`category_adjustment` continua idêntico ao comportamento atual". |
| Testes de `seal-categories.test.ts` e de `categories.ts` (repo) cobrem hoje só percentual | `src/lib/vault/seal-categories.test.ts` | Specs de teste ficam incompletas se não estendidas | Tasks de unit/integration cobrem os novos campos (`fixedChange`, `adjustmentChange`) nos mesmos arquivos de teste existentes, não arquivos novos. |
| `ExportPayload`/`ImportPayload`/`LegacyPlain`/`LegacyPackage` não carregam o valor fixo/ajuste (fora de escopo) | `src/lib/vault/types.ts:98-208` | Uma conta exportada e reimportada, ou uma conta legada migrada, perde a "memória" do valor fixo e da categoria de ajuste, caindo de volta no percentual | Aceito e confirmado com o usuário; registrar como débito técnico conhecido (linha already no Out of Scope do spec) para uma spec futura, não bloqueia esta. |

---

## Tech Decisions

| Decision | Choice | Rationale |
| -------- | ------ | ---------- |
| Onde roda a resolução "ajuste = receita − soma das demais" | Só no navegador (`resolveCategoryTargets`, chamado a partir de `categories-client.tsx`/`category-editor.tsx`), nunca no servidor | AD-011: a receita (derivada das transações decifradas) nunca é conhecida pelo servidor; qualquer cálculo que dependa dela tem que rodar no cliente, como já ocorre hoje com `allocateCents`. |
| Validação "soma == receita" quando não há categoria de ajuste | Fica só client-side (como a validação de soma=100% já é hoje — `categorySetSchema`/`validateCategorySet` só rodam no navegador antes de cifrar; o servidor não reexecuta essa regra, só checagens estruturais) | Confirma o padrão já existente: `replaceSetSealed` não chama `categorySetSchema` (comentário em `categories.ts:86-88` — "Nothing is compared or validated by value: the browser validates ... before sealing"). |
| Campo R$ da categoria de ajuste | Somente leitura/computado (não editável) | Confirmado com o usuário: o valor dela nunca é digitado, sempre derivado de `receita − soma das demais`. |
| `category_adjustment` cifrado ou não | Não cifrado (plano, como `is_investment`) | "É a categoria de ajuste" não é um dado financeiro sensível por si (não revela valores), só uma marcação estrutural; manter sem cifra evita uma AAD extra e mantém paridade com `is_investment`. |
| `category_fixed` cifrado ou não | Cifrado (`fixed_ct`), como `percent_ct` | É um valor financeiro (quanto a categoria recebe), coberto por AD-011/AD-013 do mesmo jeito que o percentual já era. |
| Export/import/contas legadas | Fora de escopo nesta feature (ver Out of Scope do spec e Risks acima) | Confirmado com o usuário durante o Design. |

> **Project-level decision candidata a `AD-018`**: "Toda vigência mês a mês nova (percentual, valor fixo, categoria de ajuste) segue o padrão de `category_percent`: tabela própria, só grava ao mudar no mês corrente, resolvida no cliente por `fromMonth` ≤ mês." Proponho registrar no `STATE.md` ao final da Execute, se a implementação confirmar que o padrão se sustenta sem ajuste.
