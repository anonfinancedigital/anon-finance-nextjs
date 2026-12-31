# Valor Fixo com Categoria de Ajuste Specification

## Problem Statement

Hoje a alocação de categorias guarda um percentual (`percentMicro`) por categoria; o valor em R$ é só uma derivação desse percentual sobre a receita de referência do mês, calculada na hora (`allocateCents`). Toda vez que a receita muda de um mês para outro, o valor previsto de **todas** as categorias muda proporcionalmente, mesmo para categorias cujo gasto real não acompanha a receita (ex.: aluguel, assinatura). O usuário quer o valor em R$ como dado principal e estável mês a mês, com o percentual virando só uma informação derivada, e uma única categoria eleita para absorver a diferença quando a receita variar.

## Goals

- [ ] O campo VALOR PREVISTO (R$) passa a ser o dado editável e persistido por categoria; o percentual exibido é sempre derivado dele e da receita de referência, e não é mais editável.
- [ ] Quando a receita de referência do mês muda, o valor fixo das categorias não marcadas como "categoria de ajuste" permanece igual ao do mês anterior; só a categoria de ajuste muda, absorvendo a diferença (receita − soma das demais categorias).
- [ ] O usuário consegue eleger exatamente uma categoria como "categoria de ajuste" por um controle na própria linha da categoria (mesmo padrão do toggle "Investimento" já existente).

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Mesma lógica (valor fixo + categoria de ajuste) nas subcategorias | Usuário confirmou: a mudança vale só para o nível de categoria; subcategorias continuam com o rateio/edição como hoje. |
| Mais de uma categoria de ajuste simultânea, ou divisão da diferença entre várias categorias | Fora do pedido original; adiciona ambiguidade sobre como ratear a diferença entre elas. |
| Mudar a semântica do toggle "Investimento" | Já existe e não foi mencionado pelo usuário; "categoria de ajuste" é um conceito novo e independente. |
| Exportação/importação de dados (`ExportPayload`/`ImportPayload`) e migração de contas legadas (`LegacyPlain`/`LegacyPackage`) carregando valor fixo e categoria de ajuste | Hoje replicam a forma de `category_percent`; estender para o novo modelo é trabalho real e não bloqueia a feature — contas exportadas/importadas/legadas continuam no caminho por percentual (confirmado com o usuário no Design). |
| Testes e2e (Playwright) para esta feature | AD-005: e2e suspenso por decisão do projeto; evidência de UI vem de inspeção de código. |
| Persistir "Base de cálculo mensal" como campo editável e salvo no banco | Hoje ela é computada a partir das transações do mês (SIGILO-07, calculada no cliente) e a edição via "Editar base" é só uma simulação local; isso não muda com esta feature. |

---

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | --------------- | --------- | ---------- |
| Controle de eleição da categoria de ajuste | Switch na linha da categoria, igual ao toggle "Investimento" (liga uma, desliga automaticamente qualquer outra que já estivesse marcada) | Resposta do usuário | y |
| Categoria de ajuste ficando negativa | Trava em R$ 0,00 e mostra um alerta de que a soma das categorias fixas excede a receita de referência | Resposta do usuário | y |
| Escopo subcategorias | Só nível de categoria; subcategorias mantêm o comportamento atual | Resposta do usuário | y |
| Vigência mês a mês do valor fixo | O valor fixo (R$) de cada categoria passa a ter vigência por mês, no mesmo padrão já usado para o percentual (AD-007: tabela de vigência tipo `category_percent`, resolvida pelo maior `fromMonth` ≤ o mês; só grava nova vigência quando o valor realmente muda, no mês corrente) | Usuário não soube responder sobre o escopo mensal atual; o código já tem esse padrão exato para percentual (`category_percent`, `resolvePercent`, `sealCategorySet`) e a feature pede explicitamente que valores fiquem fixos "entre meses", então reaproveitar a vigência existente é a extensão mais consistente e com menor risco | n — assumido |
| Sem categoria de ajuste eleita | Validação volta a exigir soma dos valores fixos das categorias == receita de referência (equivalente à regra atual "soma dos percentuais = 100%", mas em R$); sem isso, o salvar fica bloqueado com uma mensagem, igual ao `saveDisabled`/`saveHint` atual | Usuário não especificou este caso; manter uma invariante de soma é a continuação natural da regra de validação já existente, só trocando a unidade de comparação de percentual para R$ | n — assumido |
| Percentual exibido quando a receita de referência é 0 ou desconhecida | Mostrar "—" (ou texto equivalente) no lugar do percentual, em vez de erro ou percentual indefinido | Hoje `microFromCents` já falha explicitamente nesse caso; como o percentual vira só informativo, um valor ausente não deve impedir nada, só a exibição muda | n — assumido |
| "Editar base" (simulação local de receita) também aciona a absorção da categoria de ajuste | Sim — a edição simulada da receita de referência dispara o mesmo recálculo (preview) da categoria de ajuste que uma mudança real de receita mês a mês acionaria, para manter o simulador coerente com a regra real | Consistência com o comportamento atual do simulador, que já recalcula tudo ao vivo | n — assumido |
| Campo VALOR PREVISTO (R$) da própria categoria de ajuste | Fica somente leitura (computado como receita − soma das demais), do mesmo jeito que o percentual fica somente leitura para todas as categorias | Resposta do usuário no Design: o valor da categoria de ajuste nunca é digitado, sempre derivado | y |
| Categoria de ajuste excluída (soft-delete) deixando de existir | Nenhuma categoria continua marcada como ajuste; a validação volta a exigir soma == receita (mesmo caso de "sem categoria de ajuste eleita") até o usuário eleger outra | Consequência direta da regra "sem categoria de ajuste eleita"; evita herdar o papel de ajuste para uma categoria excluída | n — assumido |

**Open questions:** none — todas resolvidas ou registradas acima.

---

## User Stories

### P1: Valor fixo como dado principal, percentual só informativo ⭐ MVP

**User Story**: Como usuário que organiza o orçamento, quero editar o valor em R$ de cada categoria diretamente, vendo o percentual só como informação, para que o percentual pare de ser o que eu preciso acertar manualmente.

**Why P1**: É a inversão de prioridade que viabiliza todo o resto da feature.

**Acceptance Criteria**:

1. WHEN o usuário digita um valor no campo VALOR PREVISTO (R$) de uma categoria THEN o sistema SHALL armazenar esse valor como o valor fixo da categoria para o mês corrente em diante.
2. WHEN o valor fixo de uma categoria ou a receita de referência mudam THEN o sistema SHALL recalcular e exibir o percentual da categoria como `valor fixo ÷ receita de referência`, em um campo não editável.
3. The system SHALL impedir a edição direta do campo de percentual de uma categoria (campo somente leitura).
4. IF a receita de referência for zero ou indisponível THEN o sistema SHALL exibir o percentual da categoria como "—" em vez de calcular ou bloquear a tela.

**Independent Test**: Editar o valor em R$ de uma categoria e confirmar que o percentual exibido muda de acordo, sem conseguir digitar diretamente nele.

---

### P1: Eleger uma categoria de ajuste

**User Story**: Como usuário, quero marcar uma categoria como "de ajuste", para que ela — e só ela — absorva a diferença quando a receita do mês mudar.

**Why P1**: É o mecanismo que resolve o problema central (valores fixos não devem oscilar com a receita, exceto um).

**Acceptance Criteria**:

1. WHEN o usuário ativa o controle "categoria de ajuste" em uma categoria THEN o sistema SHALL marcar essa categoria como a categoria de ajuste.
2. WHEN uma categoria é marcada como categoria de ajuste e outra categoria já estava marcada THEN o sistema SHALL desmarcar automaticamente a categoria anterior, mantendo no máximo uma categoria de ajuste por vez.
3. WHEN o usuário desativa o controle da categoria de ajuste atual THEN o sistema SHALL deixar o conjunto de categorias sem nenhuma categoria de ajuste eleita.
4. The system SHALL persistir qual categoria é a categoria de ajuste junto com o conjunto de categorias salvo.

**Independent Test**: Ativar o toggle de ajuste em uma categoria, confirmar que uma categoria marcada anteriormente é desmarcada, salvar e recarregar a tela vendo a marcação preservada.

---

### P1: Categoria de ajuste absorve a variação de receita; demais ficam fixas

**User Story**: Como usuário, quero que, ao mudar a receita de um mês para o outro, só a categoria de ajuste mude de valor, para que o orçamento das outras categorias não oscile sem eu pedir.

**Why P1**: É o comportamento mês a mês que motiva a feature — sem ele, a eleição da categoria de ajuste não tem efeito prático.

**Acceptance Criteria**:

1. WHILE uma categoria não é a categoria de ajuste, WHEN a receita de referência do mês muda, THEN o sistema SHALL manter o valor fixo dessa categoria inalterado.
2. WHEN a receita de referência muda e existe uma categoria de ajuste eleita THEN o sistema SHALL calcular o valor da categoria de ajuste como `receita de referência − soma dos valores fixos das demais categorias`.
3. IF o valor calculado para a categoria de ajuste for negativo THEN o sistema SHALL exibir o valor da categoria de ajuste como R$ 0,00 e SHALL mostrar um alerta informando que a soma das categorias fixas excede a receita de referência.
4. IF nenhuma categoria estiver marcada como categoria de ajuste THEN o sistema SHALL manter a validação de que a soma dos valores fixos das categorias deve ser igual à receita de referência, bloqueando o salvar com uma mensagem quando a soma divergir (substituindo a regra atual de "soma dos percentuais = 100%").
5. WHEN o usuário edita o valor simulado de "Base de cálculo mensal" (Editar base) THEN o sistema SHALL recalcular a categoria de ajuste da mesma forma que recalcularia com uma mudança real de receita.

**Independent Test**: Com uma categoria de ajuste eleita e outras categorias com valores fixos, mudar a receita de referência (via "Editar base") e ver apenas a categoria de ajuste mudar de valor; reduzir a receita até a soma das fixas ultrapassá-la e ver o alerta aparecer com o valor travado em R$ 0,00.

---

## Edge Cases

- IF a categoria de ajuste for excluída (soft delete) THEN o sistema SHALL tratar o conjunto como sem categoria de ajuste eleita (ver AC "Sem categoria de ajuste eleita" acima).
- IF o conjunto de categorias estiver vazio THEN o sistema SHALL continuar isento da validação de soma, como hoje.
- IF o usuário digitar um valor fixo inválido (texto não numérico, negativo) no campo VALOR PREVISTO (R$) THEN o sistema SHALL rejeitar a entrada com uma mensagem, sem alterar o valor fixo salvo.
- WHEN um mês passado é reaberto para consulta THEN o sistema SHALL exibir o valor fixo e o percentual vigentes naquele mês (pela vigência `fromMonth` resolvida para aquele mês), nunca o valor atual.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --------------- | ----------- | ------ | ------- |
| FIXALOC-01 | P1: Valor fixo como dado principal | Tasks | Implementing (T7/T11 done; T12 pendente) |
| FIXALOC-02 | P1: Valor fixo como dado principal | Tasks | Implementing (T2 done; T12 pendente) |
| FIXALOC-03 | P1: Valor fixo como dado principal | Tasks | In Tasks (T12 pendente) |
| FIXALOC-04 | P1: Valor fixo como dado principal | Tasks | In Tasks (T12 pendente) |
| FIXALOC-05 | P1: Eleger categoria de ajuste | Tasks | Implementing (T11 done; T13 pendente) |
| FIXALOC-06 | P1: Eleger categoria de ajuste | Tasks | Implementing (T11 done; T13 pendente) |
| FIXALOC-07 | P1: Eleger categoria de ajuste | Tasks | Implementing (T11 done; T13 pendente) |
| FIXALOC-08 | P1: Eleger categoria de ajuste | Tasks | Implementing (T6/T7/T8/T9/T10 done; T14 pendente) |
| FIXALOC-09 | P1: Categoria de ajuste absorve variação | Tasks | Implementing (T1/T2/T9/T16 done) |
| FIXALOC-10 | P1: Categoria de ajuste absorve variação | Tasks | Implementing (T1/T2/T9/T16 done) |
| FIXALOC-11 | P1: Categoria de ajuste absorve variação | Tasks | Implementing (T2 done; T13 pendente) |
| FIXALOC-12 | P1: Categoria de ajuste absorve variação | Tasks | Implementing (T3/T4/T5/T11 done; T14 pendente) |
| FIXALOC-13 | P1: Categoria de ajuste absorve variação | Tasks | In Tasks (T15 pendente) |

**ID format:** `FIXALOC-NN`

**Status values:** Pending → In Design → In Tasks → Implementing → Verified

**Coverage:** 13 total, 13 mapped to tasks, 0 unmapped (ver `.specs/features/valor-fixo-ajuste/tasks.md` para o mapeamento tarefa↔requisito e o estado de cada tarefa; nenhum requisito é "Verified" até o Verifier rodar ao final da Execute).

---

## Success Criteria

- [ ] Editar o valor em R$ de uma categoria atualiza o percentual exibido (derivado), sem permitir editar o percentual diretamente.
- [ ] Marcar uma categoria como "de ajuste" é exclusivo (no máximo uma por vez) e persiste entre sessões.
- [ ] Mudar a receita de referência (real, mês a mês, ou simulada via "Editar base") só altera o valor da categoria de ajuste; as demais categorias mantêm seus valores fixos do mês anterior.
- [ ] Quando a soma das categorias fixas excede a receita, a categoria de ajuste é travada em R$ 0,00 e um alerta é exibido, em vez de permitir valor negativo silenciosamente.
- [ ] Sem categoria de ajuste eleita, a tela volta a exigir soma == receita para salvar, com o mesmo padrão de bloqueio/mensagem já usado hoje para a soma de percentuais.
