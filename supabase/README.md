# Banco de dados (Supabase) — AlfaJuros v2

O banco da v2 é criado do zero num **projeto Supabase novo**. O banco antigo não é
alterado: as migrations dele ficam só como referência em `legacy/supabase/`.

## Arquivos

| Arquivo | O que faz |
|---|---|
| `migrations/20261130000100_v2_esquema.sql` | Tabelas, índices, regras (CHECK), chaves estrangeiras, auditoria, RLS por dono e permissões. |
| `migrations/20261130000200_v2_operacoes.sql` | Funções (RPC) das operações com dinheiro: empréstimo, pagamento, rolagem, quitação, estorno, acordo, perda, exclusão, caixa e brique. |
| `migrations/20261130000300_v2_assinatura.sql` | Teste grátis, assinatura e bloqueio (conta sem acesso fica somente leitura); processamento dos eventos da Cakto. |
| `functions/cakto-webhook/` | Edge Function que recebe os eventos da Cakto, confere o segredo e repassa ao banco. |

Todas as migrations são **idempotentes**: rodar de novo não dá erro nem duplica nada. Aplique na ordem dos números.

## Regras de segurança do banco

- Cada linha tem `owner_id`, e o RLS garante que cada conta só vê e altera o que é dela.
- Nas tabelas financeiras (`emprestimos`, `parcelas`, `pagamentos`, `lancamentos_caixa`
  e as do brique), o app **só lê**. Toda alteração passa por uma RPC que roda numa
  transação única, trava as linhas e confere o dono.
- Toda RPC financeira recebe `p_chave` (um uuid gerado no app). Repetir a chave, por
  exemplo num duplo clique ou numa rede instável, devolve o resultado da primeira vez.
- `auditoria` é preenchida por trigger. O app não consegue apagar nem alterar.
- As funções internas ficam no schema `interno`, que a API não expõe.

## Como aplicar no projeto novo

1. Crie o projeto em supabase.com, região **South America (São Paulo)**.
2. Abra **SQL Editor → New query**, cole todo o conteúdo de
   `20261130000100_v2_esquema.sql` e clique em **Run**.
3. Repita o passo 2 com `20261130000200_v2_operacoes.sql`.
4. Para conferir, rode a consulta abaixo. O resultado deve mostrar 20 tabelas com RLS
   ligado (`rls = true`):

   ```sql
   SELECT tablename, rowsecurity AS rls FROM pg_tables WHERE schemaname = 'public' ORDER BY 1;
   ```

5. Coloque a **Project URL** e a chave **anon public** no `.env` do app
   (veja `.env.example`).

## Login, assinatura e webhook da Cakto (etapa 4)

### 1. Configurar o login (Supabase → Authentication → URL Configuration)

- **Site URL:** o endereço do site publicado (ex.: `https://alfajuros.com.br`).
- **Redirect URLs:** adicione `http://localhost:3000/**` e `https://SEU-DOMINIO/**`.
  Sem isso, os links de confirmação de e-mail e de "esqueci a senha" não voltam para o sistema.

### 2. Publicar a Edge Function `cakto-webhook`

Pelo painel: **Edge Functions → Deploy a new function → Via Editor**, com o nome
`cakto-webhook`. Crie os arquivos `index.ts` e `processar.ts` com o conteúdo de
`functions/cakto-webhook/` e publique. Depois, nos detalhes da função, **desligue
"Verify JWT"**: a Cakto não envia login do Supabase, e quem protege a função é o segredo.

Em **Edge Functions → Secrets**, crie `CAKTO_WEBHOOK_SECRET` com um texto longo e aleatório.

### 3. Configurar a Cakto

No painel da Cakto, em Integrações → Webhooks, cadastre:

- **URL:** `https://SEU-PROJETO.supabase.co/functions/v1/cakto-webhook`
- **Segredo:** o mesmo valor de `CAKTO_WEBHOOK_SECRET`
- **Eventos:** compra aprovada, reembolso, chargeback, assinatura cancelada,
  assinatura renovada e renovação recusada.

O que cada evento faz:

| Evento | Efeito |
|---|---|
| Compra aprovada / assinatura renovada | Libera 1 mês (Mensal), 1 ano (Anual) ou acesso sem fim (Vitalício). Renovação antecipada soma ao período atual. |
| Assinatura cancelada | Mantém o acesso até o fim do período já pago. |
| Renovação recusada | Avisa no sistema; o acesso vai até o fim do período. |
| Reembolso / chargeback | Corta o acesso na hora. |
| Compra de quem ainda não tem conta | Fica guardada e é aplicada quando a conta for criada com o mesmo e-mail. |

O mesmo evento enviado duas vezes é aplicado uma vez só. Os eventos ficam na tabela
`eventos_webhook` (sem o segredo), com o resultado ou o erro de cada um.

## Antes de qualquer migration futura em produção

```powershell
$env:SUPABASE_URL = "https://SEU-PROJETO.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "chave service_role (Project Settings → API)"
npm run backup
```

O backup grava um JSON por tabela em `backups/`, pasta que fica fora do git.
A chave `service_role` ignora o RLS: use só no terminal e nunca no `.env` do app.

## Testes locais (sem Docker)

`npm test` aplica as migrations num Postgres embutido (PGlite) e testa:

- as operações (`src/test/banco/operacoes.test.ts`);
- o isolamento entre contas (`isolamento.test.ts`);
- se o cálculo do banco é **idêntico** ao da tela, centavo por centavo, em centenas de
  casos aleatórios (`paridade.test.ts`);
- se os tipos TypeScript (`src/lib/banco.tipos.ts`) estão em dia. Se a migration mudar,
  rode `npm run tipos`.
