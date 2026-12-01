# AlfaJuros — Diagnóstico para a reconstrução v2

> Etapa 1 de 8. Nenhum arquivo do projeto foi alterado; só foram criados este relatório e
> `supabase/DIAGNOSTICO_SCHEMA_PRODUCAO_READONLY.sql`. Nada foi executado no Supabase.
> Gravidade: **C** crítica (dinheiro errado ou perda de dado) · **A** alta · **M** média · **B** baixa.

---

## 0. Resumo executivo

O sistema funciona "por cima" de várias camadas de remendo. Os 10 problemas mais graves:

1. **Multa e juros por contrato são sempre gravados como R$ 10/dia e 35%/mês** (`|| 10`, `|| 35`): um contrato configurado com multa 0 passa a cobrar R$ 10/dia, e mudar a regra global não afeta contratos antigos (#B12).
2. **Status `PERDA`, `RENEGOCIADO` e `REJEITADO` são gravados como `CANCELADO`** e "adivinhados" de volta por texto em `observations` (#B15).
3. **A base de cálculo dos juros de atraso "RESTANTE" é lida como "ORIGINAL"** em outro dispositivo (#B16).
4. **Quitar a parcela não cobra os juros de mora** que o dashboard mostra como devidos (#B25).
5. **Depois de uma rolagem ("apenas juros"), os dias de multa já pagos continuam abatendo atrasos futuros**: o cliente atrasa de novo e a multa não aparece (#B26).
6. **A quitação total do contrato subtrai duas vezes o que já foi pago** em parcelas parciais e cobra a menos (#B27).
7. **A baixa por perda apaga as observações do contrato**, inclusive os metadados de acordo escondidos nelas (#B28).
8. **Datas em UTC** em 46 lugares do código **e no banco** (`CURRENT_DATE` na RPC de pagamento): depois das 21h o sistema grava o dia seguinte (#B9, #B10).
9. **`safeNumber("1500.50")` = 150050** (#B5).
10. **Dupla fonte de verdade**: localStorage + Supabase + recarga completa a cada 8 s + realtime. É a origem dos "dados que voltam" (#B1–#B3).

**Duas descobertas que mudam o plano (preciso da sua decisão, seção 4):**
- O banco usa **`user_id`**, não `owner_id`, e **todos os IDs são `TEXT`** (`loan_1732..._abc`), não `uuid`. Sugiro manter os dois (renomear coluna ou trocar tipo de PK com dados em produção é arriscado e não traz ganho) e gerar IDs novos com `crypto.randomUUID()` gravados como texto.
- Não dá para saber, só pelo repositório, **quais migrations foram aplicadas em produção**. O código contém fallbacks para um schema antigo (CHECK de status com 5 valores, sem colunas de acordo) e para o schema "canônico" de 27/10. O SQL somente leitura (seção 3.3) resolve isso. **Preciso do resultado dele antes da etapa 3.**

---

## 1. Arquitetura atual e fluxo de dados

```
main.tsx → App.tsx (3.519 linhas, ~60 useState, todos os handlers de negócio)
              │
              ├─ estado em memória (clients, loans+installments, cash, collections, audit,
              │   brique, settings, notifications…)
              │
              ├─ localStorage "alfajuros_v2_<uid>_*"  ← espelho completo (tenantIsolation.ts)
              │     • hidratado no login, ANTES do Supabase responder (dados velhos aparecem)
              │     • regravado por 9 useEffect a cada mudança + persistTenantArray manual em cada handler
              │
              └─ Supabase (fortecredCloudSync.ts, 2.639 linhas)
                    • leitura: fetchCloudData() baixa TODAS as tabelas do usuário de uma vez
                    • gatilhos de releitura: realtime (debounce 50 ms) + focus + visibilitychange
                      + online + setInterval de 8 s + perfil a cada 30 s
                    • escrita: handlers fazem vários upserts soltos (contrato, depois parcelas,
                      depois caixa…); falhas de schema caem em fallbacks que gravam menos colunas
                    • RPCs existentes: register_loan_payment, delete_loan_safely (com fallback no cliente)
```

- **Onde o estado vive:** tudo em `App.tsx`, repassado por props para views de 1.500 a 2.600 linhas.
- **Sincronização:** otimista local + upsert remoto + snapshot remoto que sobrescreve tudo a cada 8 s. Um snapshot que chega no meio de uma operação sobrescreve o estado local, e o cache local de outro dispositivo é reidratado antes do snapshot. Isso explica dados que "voltam" e divergências entre dispositivos.
- **localStorage:** cache de negócio (9 entidades), configurações, avatar, nome, assinatura, validação de acesso (o paywall usa o cache de acesso antes de confirmar no servidor), notificações e **URL/chave do Supabase** (`SupabaseConfigModal`, `lib/supabase.ts:116`).
- **Notificações:** `runNotificationEngine` roda a cada mudança de `loans`/`clients`, ou seja, a cada 8 s.
- **Dois clientes Supabase:** `src/supabaseClient.ts` e `src/lib/supabase.ts`, ambos leem do localStorage antes do `.env`.
- **Código morto confirmado:** `Dashboard.tsx` (e só ele importa `LoanList`, `ClientManagement`, `LoanSimulator`), `Welcome.tsx`, `lib/fortecredSqlSchema.ts` e `lib/fortecredCollectionSql.ts` (ninguém importa), pasta `app/` (Android), `dist.zip`, `metadata.json` (AI Studio/Gemini), 10 imagens em `public/assets/aistudio` e cerca de 10 logos duplicados em `src/assets/images`.

---

## 2. Bugs (confirmados no código)

### 2.1 Itens da sua seção 3: todos confirmados

| # | Grav. | Onde | Problema / como reproduzir |
|---|---|---|---|
| B1 | A | `App.tsx:256-325, 875-918` | Dupla fonte de verdade (localStorage + Supabase). Reproduzir: excluir um registro no celular com o PC aberto; o cache do PC reidrata o registro e ele reaparece até o próximo snapshot (ou é regravado se algum handler fizer upsert da lista). |
| B2 | A | `App.tsx:849-853` | Recarga total de **todas** as tabelas a cada 8 s, além do realtime. Custo e corrida de estado; com muitos contratos, a interface trava. |
| B3 | A | `fortecredCloudSync.ts:931-970, 1247-1259, 1314-1338, 1799-1830, 1883, 2031, 2099, 2319` | `isMissingColumnError` com novas tentativas gravando menos colunas. **Perda silenciosa**: se o upsert das parcelas falha, o fallback `basicFallback` grava sem `fine_paid_*`/`interest_paid_amount` e retorna sucesso. |
| B4 | A | `fortecredCloudSync.ts:61-200, 2273` | Metadados de acordo em `observations` (`[ACORDO_META:{…}]`) e da venda Brique em `notes` (`[BRIQUE_META:{…}]`, que inclui **as parcelas da venda em JSON**). Precisam virar colunas e tabela (`brique_sale_installments`), com migration de conversão. |
| B5 | C | `fortecredCalculations.ts:27` | `safeNumber("1500.50")` → **150050**. Afeta qualquer número que chegue como string com ponto (backup JSON/CSV, campos de formulário `type=number` guardados como string, colunas `numeric` vindas como texto). |
| B6 | A | `fortecredCalculations.ts:377-380`, `FortecredNewLoanModal.tsx:173` | Todas as parcelas recebem `installmentValue` arredondado, e `total_payable` é arredondado à parte. Ex.: R$ 1.000 a 10% em 3x → 3 × 366,67 = 1.100,01 ≠ 1.100,00. Já existe a lógica certa (resto na última parcela) só no acordo (`:666`) e no Brique. |
| B7 | ? | `fortecredCalculations.ts:351-357` | Juros SIMPLES aplicados uma vez só (taxa do contrato). Depende da decisão Q1. Hoje a tela diz "% ao mês". |
| B8 | ? | `fortecredCalculations.ts:340-346` | Semanal = mensal/4, quinzenal = /2, diário = /30. Decisão Q2. |
| B9 | C | 14 arquivos, 46 ocorrências de `toISOString().split/slice` | "Hoje" em UTC. Após 21h (horário de Brasília): `created_at`, `paid_at`, datas do caixa, primeiro vencimento padrão e datas de acordo/perda caem no dia seguinte. |
| B10 | C | `migrations/20261123…sql:272, 290, 299` | **O mesmo bug no banco**: a RPC `register_loan_payment` usa `CURRENT_DATE` (UTC no Supabase) para `payment_date` e para a rolagem. |
| B11 | A | `fortecredCalculations.ts:95`, `generateAgreementInstallments:657`, `NewLoanModal:160`, `App.tsx:2155`, `LoansView:394`, `fortecredBrique.ts:52`, `LoanSimulator:70` | `setMonth(+n)`: vencimento dia 31/01 → 03/03 (e 29–31 em qualquer mês curto). Parcelas mensais "pulam" fevereiro. |
| B12 | C | `fortecredCloudSync.ts:1215-1216`; `fortecredCalculations.ts:158-164`; `cloudSync:633` | `overdue_daily_fine: Number(x \|\| 10)` e `overdue_monthly_interest: Number(x \|\| 35)`: **multa 0 vira R$ 10**, e todo contrato salvo ganha valores próprios, então a regra global nunca mais vale para ele. No cálculo, `null >= 0` é `true` e o contrato com `null` zera a multa. Se as configurações não carregam, o sistema usa 10/35 sem avisar. |
| B13 | — | `App.tsx` todo | ~250 `any`, 60 `alert/confirm`, IDs com `Math.random/Date.now` (19 usos), nº de recibo aleatório de 5 dígitos (`App.tsx:2525`, colisão provável com o tempo). |
| B14 | A | `tests/*.mjs`, `package.json` | 4 dos 5 testes importam `vite` (fazem build para testar); `node --test tests/**/*.test.mjs` não expande glob no Windows. O deploy (`deploy.yml`) não roda testes nem lint e usa `npm install` (não `npm ci`). |

### 2.2 Bugs novos encontrados

**Persistência e sincronização**

| # | Grav. | Onde | Problema / como reproduzir |
|---|---|---|---|
| B15 | C | `fortecredCloudSync.ts:1187-1192` + `:536-546` | Status `PERDA`/`RENEGOCIADO`/`REJEITADO` → gravados como `CANCELADO`; na leitura são reconstruídos procurando "PERDA" ou "[RENEGOCIADO]" no texto. `REJEITADO` é perdido para sempre. Uma observação do usuário com a palavra "PERDA" transforma um cancelado em perda. Origem: o schema embutido (`fortecredSqlSchema.ts:89`) só aceita 5 status. |
| B16 | C | `fortecredCloudSync.ts:642-646` vs `types/fortecred.ts:88` | O tipo aceita `ORIGINAL\|BALANCE\|RESTANTE`, mas a leitura só aceita `UPDATED\|ORIGINAL`. Quem escolhe **RESTANTE** vê ORIGINAL em outro dispositivo e os juros de atraso mudam. |
| B17 | A | `fortecredCloudSync.ts:683-684` | `credit_limit \|\| 10000`, `internal_score \|\| 750`: score 0 e limite 0 viram 750 e 10.000. |
| B18 | A | `fortecredCloudSync.ts:498-520` | A leitura "sanitiza" parcelas: descarta parcelas em aberto com número repetido e, se existe alguma `inst_reneg_*`, esconde as outras. Dado existe no banco e some da tela. |
| B19 | A | `fortecredCloudSync.ts:1137-1180, 1198` | Ao salvar um contrato cujo cliente não está no banco, cria um **cliente fantasma** com CPF `S-CPF-xxxx` e telefone `0000000000`; `client_cpf` vazio vira `00000000000`. |
| B20 | A | `fortecredCloudSync.ts:1261-1285` | Salvar contrato apaga do banco as parcelas que não estão na lista local **antes** do upsert. Com cache local desatualizado ou upsert falhando, parcelas são apagadas. Não é transacional. |
| B21 | A | `App.tsx:1634-1654`, `2192-2205`, `2336-2352` | Criar empréstimo, renegociar e criar acordo são vários `upsert` soltos: o contrato é salvo, o caixa falha (resultado ignorado) e não há rollback. Acordo: `Promise.all` de 2 contratos; se um falha, o outro fica gravado. |
| B22 | A | `App.tsx:2666, 2715` | Idempotência por janela de 15 s (`Date.now()/15000`): dois cliques na virada da janela duplicam o pagamento; um pagamento legítimo igual dentro da janela é **descartado em silêncio** (sem recibo nem mensagem). |
| B23 | A | `fortecredCloudSync.ts:1739-1750` + `App.tsx:2584-2601` | Se a RPC instalada for a versão antiga (sem `p_payment_type`), a rolagem não muda o vencimento no banco, mas muda na tela; 8 s depois o vencimento "volta". Com a RPC nova, para contrato de 1 parcela o cliente grava `amount = total_payable` e a RPC não, então a tela diverge do banco. |
| B24 | M | `components/*Modal.tsx` (11 arquivos) | `if (!isOpen) return null` antes dos hooks (viola as regras de hooks; funciona por acaso porque o estado é remontado). |

**Cálculos e regras**

| # | Grav. | Onde | Problema / como reproduzir |
|---|---|---|---|
| B25 | C | `FortecredPaymentModal.tsx:99, 149` | "Quitar total" cobra principal restante + **multa diária**, mas **não os juros mensais de atraso** (`monthlyInterestTotal`) que aparecem no detalhamento e no "Atrasado c/ encargos" do dashboard. Reproduzir: parcela com 45 dias de atraso; o detalhamento mostra juros e o modal não cobra. |
| B26 | C | `fortecredCalculations.ts:259-275` + `App.tsx:2596-2597` | Rolagem (APENAS_JUROS/MULTA_E_JUROS) move `due_date`, mas mantém `fine_paid_days`, `fine_paid_amount` e `fine_waived_days` acumulados. No atraso seguinte esses dias já "pagos" abatem a nova multa. Ex.: pagou 10 dias de multa, rolou e atrasou 6 dias no mês seguinte → multa **R$ 0**. |
| B27 | C | `App.tsx:1931` | Quitação do contrato: `calc.totalDue - paid_amount`, mas `totalDue` já desconta o pago. Parcela de 500 com 200 pagos → cobra 100 em vez de 300. O desconto e os encargos não são gravados por parcela; não gera registro em `payments` (sem recibo e sem histórico). |
| B28 | C | `App.tsx:2020` | Baixa por perda **substitui** `observations` pelo motivo: perde as observações e o `[ACORDO_META]` (um acordo baixado perde o vínculo com o contrato original). |
| B29 | A | `fortecredCalculations.ts:287-290` | Juros de atraso não abatem `interest_paid_amount`. Num pagamento ACORDO_LIVRE/parcial sem rolagem, os juros já pagos continuam sendo cobrados. |
| B30 | A | `App.tsx:2271-2300` + `calculateConsolidatedIndicators` | Acordo: `total_payable` = valor financiado **sem a entrada**, mas `capital_in_circulation` = capital total. A entrada nunca reduz o "capital na rua" nem entra no lucro do acordo; o lucro previsto fica subestimado. |
| B31 | A | `FortecredPaymentModal.tsx:304` + `App.tsx:2508-2520` | O desconto é calculado no modal e ignorado no handler: não é gravado nem aparece no recibo. Não existe o modo "Quitação antecipada com desconto" no modal (só em `handleQuitLoan`). |
| B32 | A | `fortecredCalculations.ts:79-147` | Rolagem de parcela atrasada: o vencimento vai para "dia original do **mês que vem a partir de hoje**", não +1 mês do vencimento. Um atraso de 70 dias "some" com 1 pagamento de juros. Regra de negócio, ver Q7. |
| B33 | M | `fortecredCalculations.ts:517, 776, 962` | Lucro e capital na rua assumem amortização linear (`released/n`). Para Price/Composto o principal de cada parcela não é constante, então o lucro por mês fica distorcido. |
| B34 | M | `fortecredCalculations.ts:710-907` vs `927-1067` | Dois cálculos de KPI diferentes (`calculateConsolidatedIndicators` e `computeDashboardFinancialSummary`), com regras diferentes (perda só conta em um). Telas mostram números diferentes. |
| B35 | M | `App.tsx:2130-2134` | Renegociação (≠ acordo) também aplica a taxa uma vez só e não ajusta centavos da última parcela. |
| B36 | M | `fortecredCalculations.ts:227-228` | Dias de atraso por diferença de milissegundos; em fuso com horário de verão, `floor` perde 1 dia. Some com datas puras (sem hora). |

**Segurança, SaaS e infraestrutura**

| # | Grav. | Onde | Problema |
|---|---|---|---|
| B37 | A | `lib/supabase.ts:116`, `SupabaseConfigModal.tsx` | URL/chave vêm do localStorage e podem ser trocadas pela interface em produção (um usuário pode apontar o app para outro backend). |
| B38 | A | `App.tsx:309-315` | O acesso pago é hidratado do cache local (`access_validation`) antes da verificação no servidor. |
| B39 | M | `cakto-webhook/index.ts:139-150` | O token aceito na query string (`?token=`) fica em logs de proxy. A idempotência é "consulta, depois grava" (corrida em reenvio simultâneo). Depende de `webhook_events.event_id` ser UNIQUE (checar no SQL). |
| B40 | M | `vite.config.ts` | `allowedHosts: true`; aceita `SUPABASE_URL`/`NEXT_PUBLIC_*` (configuração ambígua). |
| B41 | B | `App.tsx:218-222` | O tema claro é removido à força a cada carga (só existe tema escuro). |
| B42 | B | `App.tsx:1112`, `Login/Register` | Modo demonstração offline ainda está no código (`VITE_ALLOW_OFFLINE_PREVIEW`). Decisão Q5. |

---

## 3. Schema: código × migrations × produção

### 3.1 Fontes conflitantes no repositório
| Fonte | Situação |
|---|---|
| `src/lib/fortecredSqlSchema.ts` | Não é importado. Schema antigo: `user_id NOT NULL`, status de loans com **5 valores**, sem colunas de acordo. É dele que vêm os remendos de B15. |
| `CORRIGIR_SUPABASE.sql` | Desativado (só dá `RAISE EXCEPTION`). Pode ser apagado. |
| `20260920_saas…asaas.sql` → `20260922…cakto.sql` | Adicionam `user_id`, `profiles`, `subscriptions`, `webhook_events`, funções de acesso. |
| `20261019_fase1_rls_hardening.sql` | Primeira versão de `register_loan_payment` e das políticas `*_owner`. |
| `20261025_strict_multi_tenant_isolation.sql` | Remove as políticas anteriores e recria `*_own`; triggers de dono. |
| `20261027_canonical…remediation.sql` (3.685 linhas) | Schema "canônico": todas as 21 tabelas `IF NOT EXISTS`, colunas de acordo, status ampliados com `CHECK … NOT VALID`, `deleted_at`, `version`, `company_id`. |
| `20261123_loan_soft_delete…sql` | `register_loan_payment` v2 (com `p_payment_type`) e `delete_loan_safely`. |

### 3.2 O que o código espera e talvez não exista em produção
- `loans`: `is_agreement`, `original_loan_id`, `capital_in_circulation`, `agreement_*`, `renegotiated_to_*`, `loss_reason`, `loss_date`, `deleted_at`; status `PERDA/RENEGOCIADO/REJEITADO` no CHECK.
- `loan_installments`: `fine_waived_*`, `interest_paid_amount`, `fine_paid_days`, `deleted_at`.
- `payments`: `idempotency_key`, `receipt_number`, `payment_type`, `fine_days_cleared`.
- `brique_sales`: colunas que hoje vão em `[BRIQUE_META]` (produto, quantidade, desconto, frete, tipo de pagamento, entrada, taxa, periodicidade, receita, custo, lucros) e **as parcelas da venda** (não há tabela).
- RPCs `register_loan_payment` (assinatura nova) e `delete_loan_safely`.
- Tipos: `due_date DATE`, IDs `TEXT`, dinheiro `NUMERIC(12,2)` (bom; vou trabalhar em centavos no front e `numeric` no banco).

### 3.3 Consulta somente leitura para você rodar
Arquivo: **`supabase/DIAGNOSTICO_SCHEMA_PRODUCAO_READONLY.sql`**. Cole no SQL Editor → Run → exporte o resultado (CSV) e me envie.
Ela abre a transação em `READ ONLY` e retorna: colunas, contagens, linhas sem dono, formato dos IDs, RLS, políticas, constraints, índices, funções (com hash do corpo para eu comparar com as migrations), triggers, tabelas no realtime, grants, migrations registradas e perfis de dados (status reais, quantos `[ACORDO_META]`/`[BRIQUE_META]`, status escondidos em `observations`, contratos cuja soma das parcelas ≠ total, parcelas duplicadas, órfãos, CPFs fictícios, valores 10/35 por contrato, base de cálculo gravada). **Não retorna nomes, CPFs nem textos livres.**
Observação: não há Postgres nesta máquina, então a consulta foi revisada mas não executada. Se alguma parte der erro, me mande a mensagem que eu corrijo.

---

## 4. Decisões que preciso de você

As da sua seção 4 e as que surgiram no diagnóstico:

| # | Pergunta | Opções (minha sugestão em **negrito**) |
|---|---|---|
| Q1 | Juros simples | (a) taxa sobre o contrato inteiro: R$ 1.000 a 35% = **R$ 1.350** em qualquer prazo (é o que o sistema faz hoje; os contratos existentes foram gerados assim); (b) % ao mês: R$ 1.000 a 35% a.m. em 3 meses = **R$ 2.050**. → Sugiro **(b) com rótulo "% a.m."**, mantendo os contratos antigos exatamente como estão (os valores ficam gravados nas parcelas; nada é recalculado). Se o seu uso é "taxa fechada", fico com (a) e mudo o rótulo para "% sobre o valor". |
| Q2 | Taxa semanal/quinzenal/diária | **Proporcional simples** (÷4,33 / ÷2 / ÷30, mais fácil de explicar ao cliente) ou equivalente composta ((1+i)^(1/n)−1). |
| Q3 | Juros de atraso | **A cada 30 dias completos** (como hoje) ou pro rata diário. |
| Q4 | Ordem de abatimento no parcial | **Multa → juros → principal.** Confirmar. |
| Q5 | Modo offline/demonstração | Sugiro **remover** (era a fonte de vários dados fictícios). |
| Q6 | Visual | Manter logo AlfaJuros, tema escuro + claro? Cor da marca? (hoje: esmeralda/ardósia). |
| Q7 | Rolagem de parcela **atrasada** | (a) **+1 mês sobre o vencimento atual** (o cliente continua atrasado se devia vários meses); (b) como hoje: próximo mês a partir de hoje (zera o atraso com 1 pagamento). |
| Q8 | "Quitar parcela" com atraso | Deve cobrar **multa diária + juros mensais de atraso** (hoje só cobra a multa)? Sugiro **sim**, com cada encargo podendo ser isento separadamente. |
| Q9 | Após a rolagem | Zerar os contadores de multa da parcela (resolve B26)? Sugiro **sim**: o histórico fica nos pagamentos. |
| Q10 | Coluna de dono e IDs | **Manter `user_id` e IDs `TEXT`** (novos IDs = UUID em texto). A alternativa (renomear para `owner_id`/uuid) exige reescrever todas as FKs e políticas em produção. |
| Q11 | Multi-tenant com papéis | Hoje cada usuário só vê os próprios dados (`user_id = auth.uid()`). GERENTE/OPERADOR/COBRADOR são **usuários da mesma empresa** que precisam ver os dados do dono? Se sim, preciso de uma tabela de vínculo (empresa ↔ usuários), o que é uma funcionalidade nova. Se não, os papéis só limitam a própria conta. |
| Q12 | Repositório | O zip **não tem `.git`**. Você me passa o caminho do clone local (para criar a branch `v2-reconstrucao`) ou eu faço `git init` nesta cópia? |
| Q13 | Ambiente de homologação | Existe um projeto Supabase de staging para eu testar migrations e Playwright? Sem ele, os testes e2e e de isolamento rodam com Supabase local (`supabase start`, exige Docker). |

### 4.1 Respostas recebidas

| # | Decisão |
|---|---|
| Q1 | **Taxa fechada sobre o contrato**, padrão 35%, editável por empréstimo (R$ 1.000 a 35% = R$ 1.350 em qualquer prazo). |
| Q2 | A taxa vale **como foi digitada** no contrato, sem conversão por periodicidade. |
| Q3 | Atraso: a cada **30 dias completos** corre a **mesma taxa do contrato** sobre o **total acumulado** (saldo + juros anteriores + multas), **composto** mês a mês. **Multa diária** configurável em valor fixo ou %, padrão **R$ 10/dia**. Ex.: R$ 1.000, 45 dias → 1.000 + 450 = 1.450 × 1,35 = R$ 1.957,50. |
| Q4 | Pagamento parcial abate **multa → juros → principal**. |
| Q5 | **Remover** o modo offline/demonstração. |
| Q6 | Identidade **verde-volt sobre azul-noite** (aplicada); alternativas mostradas: ouro, violeta, laranja. |
| Banco | **Projeto Supabase novo**, sem migrar dados do antigo (não há dados reais a manter). O SQL de diagnóstico de produção deixa de ser necessário; o schema é criado do zero, limpo, já com `owner_id` + `uuid`. |
| Q7 | Rolagem = **+1 mês sobre o vencimento atual**. |
| Q8 | Parcela atrasada oferece duas saídas: **pagar o total** (com multa diária + juros de atraso) ou **pagar só os juros**, o que rola o vencimento +1 mês (Q7). |
| Q9 | **Não zerar** os contadores de multa após a rolagem. B26 passa a ser corrigido calculando a multa a partir do vencimento atual, e não do total já pago. |
| Q10 | **Migrar para `owner_id` + `uuid`.** O ID antigo de cada linha fica em `legacy_id`, e nenhuma coluna com dados é apagada. |
| Q11 | **Uso pessoal, uma pessoa por conta.** Os papéis ADMIN/GERENTE/OPERADOR/COBRADOR e a tela de usuários **saem**. A única regra de acesso é "dono = `auth.uid()`". A coluna `profiles.role` fica no banco (sem DROP), mas deixa de ser lida, e a checagem de papel em `delete_loan_safely` sai junto com a nova RPC `excluir_contrato`. |
| Q12 | `git init` nesta cópia, branch `v2-reconstrucao`. |
| Q13 | O staging vem depois do site pronto. Até lá, as migrations e os testes de isolamento rodam em um Supabase local. |

---

## 5. Plano de reconstrução

| Etapa | Entrega | O que muda | Tamanho |
|---|---|---|---|
| **1** | Este diagnóstico + SQL somente leitura | — | feito || **2** | Base | Apaga código morto, `app/`, `dist.zip`, imagens do AI Studio e o modal de config do Supabase. Cria `src/features/*`, `src/lib/{dinheiro,datas,calculos,formatacao}` com **Vitest** (centavos inteiros, `America/Sao_Paulo`, fim de mês, parse pt-BR), cliente Supabase único (só `.env`), React Router, TanStack Query, layout responsivo, componentes de UI (botão, input com máscara, modal acessível, tabela→cards, toast, diálogo de confirmação, skeleton), tema claro/escuro. ESLint + `npm test` funcionando no Windows. | feito |
| **3** | Banco | *Feito para o projeto Supabase novo:* `supabase/migrations/20261130000100_v2_esquema.sql` (20 tabelas, `owner_id` + uuid, CHECKs, FKs compostas por dono, auditoria por trigger, RLS) e `20261130000200_v2_operacoes.sql` (RPCs atômicas e idempotentes: `criar_emprestimo`, `aprovar_emprestimo`, `rejeitar_emprestimo`, `registrar_pagamento` TOTAL/JUROS/PARCIAL, `quitar_contrato`, `estornar_pagamento`, `criar_acordo`, `baixar_perda`, `excluir_emprestimo`, `lancar_caixa`, `excluir_lancamento`, `criar_produto_brique`, `vender_brique`, `receber_brique`). Cálculo em `src/lib/juros.ts` idêntico ao SQL (teste de paridade). Tipos gerados por `npm run tipos`; backup por `npm run backup`. Testado em Postgres local (PGlite). | feito |
| **4** | Auth e SaaS | *Feito:* login, cadastro (com confirmação de e-mail e reenvio), recuperação e redefinição de senha; rotas protegidas que voltam à página pedida; sessão única (logout limpa os dados da memória); teste grátis de 5 dias e acesso consultado no servidor (`situacao_acesso`), com a conta virando somente leitura sem acesso (RPCs e gravações diretas recusam); tela de planos com checkout da Cakto já preenchido; webhook da Cakto refeito (segredo em tempo constante, sem segredo na URL, idempotente por evento, compra antes do cadastro aplicada depois, `sck` de outra pessoa ignorado), lógica no banco e testada. | feito |
| **5** | Núcleo financeiro | Clientes (máscaras, ViaCEP, validação de CPF) → Empréstimos/parcelas → Pagamentos/recibos (todos os modos, isenção, estorno, desconto gravado) → Acordos. Cada fluxo chama uma RPC; a tela atualiza por invalidação de query + realtime. | muito grande |
| **6** | Operação | Cobranças + automação + templates/WhatsApp/PIX → Caixa → Brique. | grande |
| **7** | Gestão | Dashboard (um único cálculo de KPIs, testado), relatórios, auditoria, notificações, backup/restauração, configurações, perfil. | grande |
| **8** | Fechamento | Playwright (fluxo completo da seção 6), teste de isolamento A×B, deploy com lint+testes+`npm ci`, README, passo a passo de produção. | médio |

Cada etapa termina com `npm run build`, `tsc --noEmit` e testes verdes, e vira um commit (ou PR).
**Regra para dados existentes:** nenhum contrato, parcela ou pagamento já gravado é recalculado. As novas regras (Q1–Q3, Q7–Q9) valem para operações novas; os encargos de atraso continuam sendo calculados na hora, então a correção de B12/B16/B26 muda o valor exibido de contratos antigos em atraso. Vou listar esses contratos antes de aplicar.

---

## 6. Próximo passo
1. Responda Q1–Q13 (pode ser só as letras).
2. Rode `supabase/DIAGNOSTICO_SCHEMA_PRODUCAO_READONLY.sql` e me envie o resultado.
3. Com isso eu começo a **etapa 2** (que não depende do banco) e preparo a migration da etapa 3 para você revisar.
