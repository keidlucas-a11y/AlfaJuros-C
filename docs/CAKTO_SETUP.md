# Guia Completo de Integração Cakto + Supabase (AlfaJuros)

Este documento descreve a arquitetura e os requisitos operacionais para conectar o sistema de pagamentos da **Cakto** ao **Supabase** no AlfaJuros, cobrindo checkout, segurança do webhook (`fail-closed`), conciliação de compradores, período de teste (5 dias) e checklist de homologação em Staging.

---

## 1. Visão Geral da Arquitetura

```
  USUÁRIO
    │
    ▼
  LOGIN / CADASTRO NO APP (ou compra direta via página de vendas)
    │
    ▼
  ESCOLHE O PLANO (Mensal, Anual ou Vitalício)
    │
    ▼
  REDIRECIONAMENTO PARA O CHECKOUT DA CAKTO
  (pré-preenchido com email, name e sck=<UUID do usuário autenticado>)
    │
    ▼
  PROCESSAMENTO DO PAGAMENTO NA CAKTO (PIX, Cartão ou Boleto)
    │
    ▼
  DISPARO DO WEBHOOK DA CAKTO (POST)
    │
    ▼
  SUPABASE EDGE FUNCTION: /functions/v1/cakto-webhook
  1. Exige CAKTO_WEBHOOK_TOKEN configurado no servidor (Fail-Closed: HTTP 500 se ausente)
  2. Valida token recebido em tempo constante (HTTP 401 se ausente ou divergente)
  3. Verifica idempotência em public.webhook_events (compra e reembolso)
  4. Valida formato UUID de sck/metadata + existência em auth.users + anti-spoofing de e-mail
  5. Pagina auth.users (200 por página) caso o perfil ainda não conste na busca inicial
    │
    ├──► [Conta já existe] Upsert completo em public.subscriptions (status = 'active')
    │
    └──► [Compra antes do cadastro] Salva em public.webhook_events (status = 'pending_user_signup',
         processed = false) e concilia via reconcile_pending_cakto_purchase() após confirmação do e-mail
```

### Planos e Preços Definidos:
1. **Plano Mensal:** R$ 29,90/mês (`plan = 'monthly'`, `plan_type = 'mensal'`, `billing_cycle = 'monthly'`, renovação de 30 dias).
2. **Plano Anual:** R$ 299,90/ano (`plan = 'annual'`, `plan_type = 'anual'`, `billing_cycle = 'yearly'`, renovação de 365 dias).
3. **Plano Vitalício:** R$ 599,90 pagamento único (`plan = 'lifetime'`, `plan_type = 'vitalicio'`, `billing_cycle = 'one_time'`, `access_type = 'lifetime'`).
4. **Período de Teste Gratuito:** 5 dias para novos cadastros (`trial_started_at` e `trial_ends_at`), sem sobrescrever compras Cakto pendentes ou ativas.

---

## 2. Pré-Requisitos Obrigatórios Antes de Aplicar no Banco

Antes de executar qualquer alteração no Supabase:
1. Execute o backup integral `pg_dump` e o diagnóstico somente-leitura `supabase/PRE_MIGRATION_DIAGNOSTIC_READONLY.sql` conforme o runbook oficial em `/docs/BACKUP_AND_STAGING_RUNBOOK.md`.
2. Homologue integralmente em ambiente de **Staging** antes da produção.
3. Utilize exclusivamente a migração consolidada `/supabase/migrations/20261027_canonical_security_and_schema_remediation.sql` (v2.1). **Não execute scripts avulsos antigos** (como `CORRIGIR_SUPABASE.sql`).

---

## 3. Configuração na Cakto

### 3.1 Cadastrar os Produtos / Ofertas na Cakto
1. Acesse o **Dashboard da Cakto** ([cakto.com.br](https://cakto.com.br)) -> **Produtos**.
2. Confirme os 3 produtos/ofertas configurados:

| Plano | Nome Sugerido do Produto / Oferta | Tipo de Cobrança | Valor |
| :--- | :--- | :--- | :--- |
| **Mensal** | `AlfaJuros - Plano Mensal` | Assinatura Recorrente (Mensal) | **R$ 29,90** |
| **Anual** | `AlfaJuros - Plano Anual` | Assinatura Recorrente (Anual) | **R$ 299,90** |
| **Vitalício** | `AlfaJuros - Acesso Vitalício` | Pagamento Único | **R$ 599,90** |

3. Copie os **Links de Checkout** e os **IDs dos Produtos / Ofertas**.

### 3.2 Configurar o Webhook na Cakto
1. No painel da Cakto, acesse **Configurações / Integrações** -> **Webhooks**.
2. URL do Webhook:
   ```
   https://<SEU-PROJECT-REF>.supabase.co/functions/v1/cakto-webhook
   ```
3. Selecione os eventos:
   - Compra Aprovada (`purchase_approved` / `approved` / `paid`)
   - Reembolso / Estorno / Chargeback (`refund` / `purchase_refunded` / `chargeback`)
   - Cancelamento de Assinatura (`subscription_canceled` / `canceled`)
4. Gere/copie um **Token Secreto Forte** (mínimo 32 caracteres aleatórios) e cadastre-o identicamente no secret `CAKTO_WEBHOOK_TOKEN` do Supabase.

---

## 4. Secrets Obrigatórios e Recomendados no Supabase

Configure via **Supabase Dashboard -> Project Settings -> Edge Functions -> Secrets** ou via CLI:

| Nome do Secret | Descrição | Obrigatório |
| :--- | :--- | :--- |
| `CAKTO_WEBHOOK_TOKEN` | Token secreto compartilhado exclusivamente com o webhook da Cakto. **Sem este secret, a função opera em modo fail-closed e rejeita todas as chamadas com HTTP 500.** | **OBRIGATÓRIO** |
| `CAKTO_MONTHLY_PRODUCT_ID` | ID exato do produto/oferta mensal na Cakto | Recomendado |
| `CAKTO_ANNUAL_PRODUCT_ID` | ID exato do produto/oferta anual na Cakto | Recomendado |
| `CAKTO_LIFETIME_PRODUCT_ID` | ID exato do produto/oferta vitalício na Cakto | Recomendado |

*(Nota: `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` são injetados automaticamente pelo runtime do Supabase Edge Functions).*

```bash
supabase secrets set CAKTO_WEBHOOK_TOKEN="<TOKEN_ALEATORIO_FORTE>"
supabase secrets set CAKTO_MONTHLY_PRODUCT_ID="<ID_MENSAL>"
supabase secrets set CAKTO_ANNUAL_PRODUCT_ID="<ID_ANUAL>"
supabase secrets set CAKTO_LIFETIME_PRODUCT_ID="<ID_VITALICIO>"

supabase functions deploy cakto-webhook --no-verify-jwt
```

> **Por que `--no-verify-jwt` é seguro apenas com `CAKTO_WEBHOOK_TOKEN`?** A Cakto é um servidor externo e não envia JWT de usuário do Supabase. Por isso, a Edge Function exige obrigatoriamente `CAKTO_WEBHOOK_TOKEN` em todas as chamadas e compara o segredo em tempo constante (`HTTP 401` quando ausente/inválido e `HTTP 500` caso o secret não esteja configurado no servidor).

---

## 5. Regras de Segurança na Conciliação de Compradores (`P-02` e `P-03`)

1. **Tolerância a campanhas em `sck`:** Se o comprador vier de anúncio externo com `?sck=instagram_ads` (valor que não é UUID), o webhook ignora o `sck` para fins de `user_id` (evitando erro `22P02`) e localiza o comprador pelo e-mail.
2. **Proteção contra spoofing de `sck`:** Mesmo quando `sck` (ou `metadata.user_id`) é um UUID válido e existente em `auth.users`, se o payload da Cakto trouxer `customer.email` divergente do e-mail daquela conta, o webhook bloqueia a ativação pelo `sck` e concilia exclusivamente pelo e-mail real do comprador.
3. **Paginação completa de `auth.users`:** Quando a busca em `public.profiles` não encontra correspondência imediata, o webhook pagina `supabase.auth.admin.listUsers({ page, perPage: 200 })` para localizar usuários acima do limite padrão de 50 registros.
4. **Compra antes do cadastro (`pending_user_signup`):** Se o cliente comprar antes de criar conta no AlfaJuros, o evento é salvo em `public.webhook_events` com `status = 'pending_user_signup'` e `processed = false`. Quando o comprador criar sua conta e **confirmar a posse do e-mail** (`auth.users.email_confirmed_at IS NOT NULL`), as funções `ensure_user_trial()` e `check_user_access()` acionam `reconcile_pending_cakto_purchase()` e ativam automaticamente a licença paga.

---

## 6. Checklist Obrigatório de Homologação com Payload Real da Cakto

Antes de liberar vendas em produção, dispare um evento real de teste a partir do painel da Cakto para o ambiente de **Staging** e confirme nos logs da Edge Function (`cakto-webhook`) os caminhos exatos enviados pela sua conta Cakto:

- [ ] **Cabeçalho ou campo do token secreto:** confirmar como a Cakto envia o token (`x-cakto-token`, `x-webhook-token`, `Authorization: Bearer ...`, query `?token=` ou campo `secret`/`token` no JSON) e validar que chamadas sem o token retornam `HTTP 401`.
- [ ] **Identificador único do pedido (`orderId`) e transação (`transactionId`):** confirmar se vêm em `data.order_id`, `data.id` ou `data.transaction_id` para garantir idempotência exata em compras e reembolsos.
- [ ] **Status de aprovação e de estorno:** confirmar os valores literais enviados pela Cakto para compra aprovada (ex.: `purchase_approved`, `paid`, `approved`) e para reembolso/chargeback/cancelamento (`refund`, `purchase_refunded`, `chargeback`, `subscription_canceled`).
- [ ] **IDs e slugs de produto/oferta:** confirmar os valores exatos de `data.product.id`, `data.product.short_id`, `data.offer.id` e `data.product.name` para os 3 planos (Mensal, Anual e Vitalício).
- [ ] **E-mail do comprador e repasse de `sck`:** confirmar o caminho de e-mail (`data.customer.email` / `data.buyer.email`) e onde o parâmetro de URL `?sck=<user_id>` é devolvido no JSON do webhook (`data.sck`, `body.sck` ou `data.metadata.user_id`).
- [ ] **Valor pago (`amount`):** confirmar se `data.payment.amount` ou `data.amount` vem em reais decimais (ex.: `299.90`) ou em centavos na sua versão da API Cakto.

---

## 7. Teste Local/Staging via `curl`

```bash
# 1. Deve falhar com HTTP 401 quando o token é inválido:
curl -i -X POST "https://<STAGING-PROJECT-REF>.supabase.co/functions/v1/cakto-webhook" \
  -H "Content-Type: application/json" \
  -H "x-cakto-token: token_invalido" \
  -d '{"event":"purchase_approved"}'

# 2. Compra aprovada autenticada em Staging (HTTP 200):
curl -i -X POST "https://<STAGING-PROJECT-REF>.supabase.co/functions/v1/cakto-webhook" \
  -H "Content-Type: application/json" \
  -H "x-cakto-token: SEU_CAKTO_WEBHOOK_TOKEN_DE_STAGING" \
  -d '{
    "event": "purchase_approved",
    "data": {
      "id": "test_order_12345",
      "order_id": "test_order_12345",
      "transaction_id": "test_trans_67890",
      "status": "paid",
      "sck": "campanha_instagram_teste",
      "product": {
        "id": "fvrdvxb_1132529",
        "name": "AlfaJuros - Plano Anual"
      },
      "customer": {
        "name": "Cliente Homologação",
        "email": "cliente.staging@exemplo.com"
      },
      "payment": {
        "amount": 299.90,
        "method": "pix"
      }
    }
  }'
```
