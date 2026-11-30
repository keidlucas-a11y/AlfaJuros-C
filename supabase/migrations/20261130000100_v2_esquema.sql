-- =============================================================================
-- AlfaJuros v2 — esquema do banco (projeto Supabase NOVO).
--
-- Convenções:
--   * Todo valor monetário é BIGINT em CENTAVOS (R$ 1.350,00 = 135000).
--   * Taxas são NUMERIC(9,4) em PERCENTUAL (35% = 35.0000).
--   * Datas de calendário são DATE no fuso America/Sao_Paulo (ver public.hoje_br()).
--   * Cada linha tem owner_id = auth.uid() do dono; RLS garante isolamento total.
--   * Tabelas financeiras (empréstimos, parcelas, pagamentos, caixa, brique) só são
--     ALTERADAS por funções (RPC) atômicas; o app só tem SELECT nelas.
--   * Idempotente: pode ser executada de novo sem erro e sem duplicar nada.
-- =============================================================================

SET check_function_bodies = off;

-- -----------------------------------------------------------------------------
-- 0. Utilitários
-- -----------------------------------------------------------------------------

-- "Hoje" no Brasil (o servidor roda em UTC: entre 21h e 23h59 o CURRENT_DATE já é amanhã).
CREATE OR REPLACE FUNCTION public.hoje_br()
RETURNS date
LANGUAGE sql
STABLE
SET search_path = ''
AS $$ SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date $$;

CREATE OR REPLACE FUNCTION public.tg_atualizado_em()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.atualizado_em := now();
  RETURN NEW;
END $$;

-- -----------------------------------------------------------------------------
-- 1. Conta: perfil, configurações e assinatura
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.perfis (
  id            uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  nome          text NOT NULL DEFAULT '' CHECK (length(nome) <= 120),
  email         text NOT NULL DEFAULT '',
  avatar        text CHECK (avatar IS NULL OR length(avatar) <= 500),
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- Uma linha por dono. Padrões dos novos contratos + dados da empresa + preferências.
CREATE TABLE IF NOT EXISTS public.configuracoes (
  owner_id                 uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  -- Padrões de contrato (cada contrato guarda uma cópia; mudar aqui não altera os antigos)
  taxa_juros_padrao        numeric(9,4) NOT NULL DEFAULT 35 CHECK (taxa_juros_padrao >= 0 AND taxa_juros_padrao <= 1000),
  multa_tipo_padrao        text NOT NULL DEFAULT 'VALOR' CHECK (multa_tipo_padrao IN ('VALOR', 'PERCENTUAL')),
  multa_valor_padrao       bigint NOT NULL DEFAULT 1000 CHECK (multa_valor_padrao >= 0),
  multa_percentual_padrao  numeric(9,4) NOT NULL DEFAULT 0 CHECK (multa_percentual_padrao >= 0 AND multa_percentual_padrao <= 100),
  -- NULL = usar a mesma taxa do contrato
  juros_atraso_padrao      numeric(9,4) CHECK (juros_atraso_padrao IS NULL OR (juros_atraso_padrao >= 0 AND juros_atraso_padrao <= 1000)),
  -- Empresa (recibos, mensagens)
  empresa_nome             text NOT NULL DEFAULT '',
  empresa_documento        text NOT NULL DEFAULT '',
  empresa_endereco         text NOT NULL DEFAULT '',
  empresa_telefone         text NOT NULL DEFAULT '',
  empresa_email            text NOT NULL DEFAULT '',
  empresa_logo_url         text,
  -- PIX: { chave, tipo, nome_recebedor, cidade, mensagem }
  pix                      jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(pix) = 'object'),
  -- Modelos de mensagem de WhatsApp avulsos e automação de cobrança
  mensagens                jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(mensagens) = 'object'),
  cobranca_automatica      jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(cobranca_automatica) = 'object'),
  notificacoes             jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(notificacoes) = 'object'),
  criado_em                timestamptz NOT NULL DEFAULT now(),
  atualizado_em            timestamptz NOT NULL DEFAULT now()
);

-- Assinatura do SaaS (Cakto). Escrita só pelo servidor (webhook / service_role).
CREATE TABLE IF NOT EXISTS public.assinaturas (
  owner_id               uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  status                 text NOT NULL DEFAULT 'TESTE'
                         CHECK (status IN ('TESTE', 'ATIVA', 'PENDENTE', 'ATRASADA', 'CANCELADA', 'EXPIRADA')),
  plano                  text CHECK (plano IS NULL OR plano IN ('MENSAL', 'ANUAL', 'VITALICIO')),
  teste_termina_em       timestamptz,
  periodo_termina_em     timestamptz,
  cancelar_no_fim        boolean NOT NULL DEFAULT false,
  cakto_cliente_email    text,
  cakto_pedido_id        text,
  cakto_assinatura_id    text,
  criado_em              timestamptz NOT NULL DEFAULT now(),
  atualizado_em          timestamptz NOT NULL DEFAULT now()
);

-- Eventos recebidos do webhook; event_id único garante idempotência.
CREATE TABLE IF NOT EXISTS public.eventos_webhook (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provedor       text NOT NULL DEFAULT 'cakto',
  evento_id      text NOT NULL,
  tipo           text NOT NULL,
  payload        jsonb NOT NULL,
  owner_id       uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  processado_em  timestamptz,
  erro           text,
  recebido_em    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provedor, evento_id)
);

-- -----------------------------------------------------------------------------
-- 2. Infraestrutura das RPCs: numeração sequencial por dono e idempotência
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.sequencias (
  owner_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  nome     text NOT NULL,
  ultimo   bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (owner_id, nome)
);

-- Cada operação financeira recebe uma chave (uuid gerado no app). Repetir a mesma
-- chave (duplo clique, rede instável) devolve o resultado da primeira vez.
CREATE TABLE IF NOT EXISTS public.operacoes (
  owner_id   uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  chave      uuid NOT NULL,
  operacao   text NOT NULL,
  resultado  jsonb,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, chave)
);

-- -----------------------------------------------------------------------------
-- 3. Clientes
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.clientes (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id              uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
  nome                  text NOT NULL CHECK (length(btrim(nome)) BETWEEN 2 AND 150),
  cpf                   text CHECK (cpf IS NULL OR cpf ~ '^\d{11}$'),
  rg                    text,
  data_nascimento       date,
  genero                text,
  estado_civil          text,
  profissao             text,
  renda_mensal          bigint NOT NULL DEFAULT 0 CHECK (renda_mensal >= 0),
  nome_mae              text,
  nome_pai              text,
  telefone              text CHECK (telefone IS NULL OR telefone ~ '^\d{10,11}$'),
  whatsapp              text CHECK (whatsapp IS NULL OR whatsapp ~ '^\d{10,13}$'),
  email                 text CHECK (email IS NULL OR email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  cep                   text CHECK (cep IS NULL OR cep ~ '^\d{8}$'),
  logradouro            text,
  numero                text,
  complemento           text,
  bairro                text,
  cidade                text,
  uf                    text CHECK (uf IS NULL OR uf ~ '^[A-Z]{2}$'),
  banco                 text,
  agencia               text,
  conta                 text,
  chave_pix             text,
  limite_credito        bigint NOT NULL DEFAULT 0 CHECK (limite_credito >= 0),
  score                 integer NOT NULL DEFAULT 500 CHECK (score BETWEEN 0 AND 1000),
  risco                 text NOT NULL DEFAULT 'MEDIO' CHECK (risco IN ('BAIXO', 'MEDIO', 'ALTO')),
  status                text NOT NULL DEFAULT 'ATIVO' CHECK (status IN ('ATIVO', 'INATIVO', 'BLOQUEADO')),
  observacoes           text,
  referencia_comercial  text,
  -- [{ nome, parentesco, telefone }]
  referencias           jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(referencias) = 'array'),
  criado_em             timestamptz NOT NULL DEFAULT now(),
  atualizado_em         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS clientes_cpf_unico ON public.clientes (owner_id, cpf) WHERE cpf IS NOT NULL;
CREATE INDEX IF NOT EXISTS clientes_owner_nome ON public.clientes (owner_id, lower(nome));

-- -----------------------------------------------------------------------------
-- 4. Empréstimos, parcelas, acordos e pagamentos
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.emprestimos (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id                  uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  numero                    bigint NOT NULL,
  cliente_id                uuid NOT NULL,
  tipo                      text NOT NULL DEFAULT 'NORMAL' CHECK (tipo IN ('NORMAL', 'ACORDO')),
  status                    text NOT NULL DEFAULT 'ATIVO'
                            CHECK (status IN ('EM_ANALISE', 'ATIVO', 'QUITADO', 'RENEGOCIADO', 'PERDA', 'REJEITADO')),
  data_emprestimo           date NOT NULL,
  -- Valores do contrato (taxa fechada: valor_juros = valor_principal × taxa)
  valor_principal           bigint NOT NULL CHECK (valor_principal >= 0),
  taxa_juros                numeric(9,4) NOT NULL CHECK (taxa_juros >= 0 AND taxa_juros <= 1000),
  valor_juros               bigint NOT NULL CHECK (valor_juros >= 0),
  valor_total               bigint NOT NULL CHECK (valor_total = valor_principal + valor_juros),
  quantidade_parcelas       integer NOT NULL CHECK (quantidade_parcelas BETWEEN 1 AND 360),
  periodicidade             text NOT NULL CHECK (periodicidade IN ('DIARIO', 'SEMANAL', 'QUINZENAL', 'MENSAL')),
  primeiro_vencimento       date NOT NULL,
  forma_liberacao           text,
  -- Regras de atraso copiadas no momento da criação
  multa_tipo                text NOT NULL CHECK (multa_tipo IN ('VALOR', 'PERCENTUAL')),
  multa_valor               bigint NOT NULL DEFAULT 0 CHECK (multa_valor >= 0),
  multa_percentual          numeric(9,4) NOT NULL DEFAULT 0 CHECK (multa_percentual >= 0 AND multa_percentual <= 100),
  juros_atraso_percentual   numeric(9,4) NOT NULL CHECK (juros_atraso_percentual >= 0 AND juros_atraso_percentual <= 1000),
  finalidade                text,
  observacoes               text,
  -- Acordo (tipo = ACORDO): dívida atualizada dos contratos de origem e entrada
  divida_original           bigint CHECK (divida_original IS NULL OR divida_original >= 0),
  entrada                   bigint NOT NULL DEFAULT 0 CHECK (entrada >= 0),
  -- Contrato de origem substituído por acordo
  renegociado_em            date,
  renegociado_para          uuid,
  -- Baixa como perda / rejeição
  encerramento_motivo       text,
  encerrado_em              date,
  -- Exclusão lógica (só contratos sem pagamentos)
  excluido_em               timestamptz,
  excluido_motivo           text,
  criado_em                 timestamptz NOT NULL DEFAULT now(),
  atualizado_em             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id),
  UNIQUE (owner_id, numero),
  FOREIGN KEY (owner_id, cliente_id) REFERENCES public.clientes (owner_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (owner_id, renegociado_para) REFERENCES public.emprestimos (owner_id, id)
);

CREATE INDEX IF NOT EXISTS emprestimos_owner_status ON public.emprestimos (owner_id, status) WHERE excluido_em IS NULL;
CREATE INDEX IF NOT EXISTS emprestimos_cliente ON public.emprestimos (owner_id, cliente_id);

CREATE TABLE IF NOT EXISTS public.parcelas (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id                  uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  emprestimo_id             uuid NOT NULL,
  numero                    integer NOT NULL CHECK (numero >= 1),
  vencimento_original       date NOT NULL,
  vencimento                date NOT NULL,
  rolagens                  integer NOT NULL DEFAULT 0 CHECK (rolagens >= 0),
  -- Composição da parcela: valor = valor_principal + valor_juros
  valor                     bigint NOT NULL CHECK (valor > 0),
  valor_principal           bigint NOT NULL CHECK (valor_principal >= 0),
  valor_juros               bigint NOT NULL CHECK (valor_juros >= 0),
  -- Quanto do valor já foi abatido (pago ou dado de desconto)
  pago_principal            bigint NOT NULL DEFAULT 0 CHECK (pago_principal >= 0),
  pago_juros                bigint NOT NULL DEFAULT 0 CHECK (pago_juros >= 0),
  desconto                  bigint NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  -- Controle dos encargos de atraso (ver src/lib/juros.ts)
  encargos_desde            date,
  encargos_abatidos         bigint NOT NULL DEFAULT 0 CHECK (encargos_abatidos >= 0),
  -- Histórico acumulado (nunca zerado)
  multa_paga_total          bigint NOT NULL DEFAULT 0 CHECK (multa_paga_total >= 0),
  juros_atraso_pago_total   bigint NOT NULL DEFAULT 0 CHECK (juros_atraso_pago_total >= 0),
  juros_rolagem_pago_total  bigint NOT NULL DEFAULT 0 CHECK (juros_rolagem_pago_total >= 0),
  multa_isenta_total        bigint NOT NULL DEFAULT 0 CHECK (multa_isenta_total >= 0),
  juros_isento_total        bigint NOT NULL DEFAULT 0 CHECK (juros_isento_total >= 0),
  status                    text NOT NULL DEFAULT 'EM_ABERTO' CHECK (status IN ('EM_ABERTO', 'PARCIAL', 'PAGA', 'CANCELADA')),
  quitada_em                date,
  criado_em                 timestamptz NOT NULL DEFAULT now(),
  atualizado_em             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id),
  UNIQUE (emprestimo_id, numero),
  FOREIGN KEY (owner_id, emprestimo_id) REFERENCES public.emprestimos (owner_id, id) ON DELETE CASCADE,
  CHECK (valor = valor_principal + valor_juros),
  CHECK (pago_principal <= valor_principal),
  CHECK (pago_juros <= valor_juros),
  CHECK (desconto <= pago_principal + pago_juros),
  CHECK ((status = 'PAGA') = (pago_principal + pago_juros = valor AND quitada_em IS NOT NULL) OR status = 'CANCELADA')
);

-- ATRASADA não é gravada: é calculada (vencimento < hoje e saldo > 0), assim nunca fica desatualizada.
CREATE INDEX IF NOT EXISTS parcelas_owner_vencimento ON public.parcelas (owner_id, vencimento) WHERE status IN ('EM_ABERTO', 'PARCIAL');
CREATE INDEX IF NOT EXISTS parcelas_emprestimo ON public.parcelas (emprestimo_id);

-- Quais contratos (e com que dívida) deram origem a cada acordo.
CREATE TABLE IF NOT EXISTS public.acordo_origens (
  owner_id         uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  acordo_id        uuid NOT NULL,
  emprestimo_id    uuid NOT NULL,
  saldo_na_data    bigint NOT NULL CHECK (saldo_na_data >= 0),
  encargos_na_data bigint NOT NULL CHECK (encargos_na_data >= 0),
  PRIMARY KEY (acordo_id, emprestimo_id),
  FOREIGN KEY (owner_id, acordo_id) REFERENCES public.emprestimos (owner_id, id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id, emprestimo_id) REFERENCES public.emprestimos (owner_id, id)
);

CREATE TABLE IF NOT EXISTS public.pagamentos (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id             uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  recibo               bigint NOT NULL,
  emprestimo_id        uuid NOT NULL,
  parcela_id           uuid NOT NULL,
  modo                 text NOT NULL CHECK (modo IN ('TOTAL', 'JUROS', 'PARCIAL', 'QUITACAO')),
  forma                text NOT NULL CHECK (forma IN ('PIX', 'DINHEIRO', 'TRANSFERENCIA', 'DEBITO', 'CREDITO', 'BOLETO', 'OUTRO')),
  data_pagamento       date NOT NULL,
  -- valor = dinheiro recebido = soma das partes abaixo
  valor                bigint NOT NULL CHECK (valor >= 0),
  multa_paga           bigint NOT NULL DEFAULT 0 CHECK (multa_paga >= 0),
  juros_atraso_pago    bigint NOT NULL DEFAULT 0 CHECK (juros_atraso_pago >= 0),
  juros_rolagem_pago   bigint NOT NULL DEFAULT 0 CHECK (juros_rolagem_pago >= 0),
  juros_contrato_pago  bigint NOT NULL DEFAULT 0 CHECK (juros_contrato_pago >= 0),
  principal_pago       bigint NOT NULL DEFAULT 0 CHECK (principal_pago >= 0),
  -- Não entram no caixa: registro do que foi perdoado
  multa_isenta         bigint NOT NULL DEFAULT 0 CHECK (multa_isenta >= 0),
  juros_isento         bigint NOT NULL DEFAULT 0 CHECK (juros_isento >= 0),
  desconto             bigint NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  dias_atraso          integer NOT NULL DEFAULT 0 CHECK (dias_atraso >= 0),
  vencimento_anterior  date NOT NULL,
  vencimento_novo      date,
  observacao           text,
  -- Estado da parcela antes do pagamento (permite estornar com exatidão)
  estado_anterior      jsonb NOT NULL,
  estornado_em         timestamptz,
  estorno_motivo       text,
  criado_em            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id),
  UNIQUE (owner_id, recibo),
  FOREIGN KEY (owner_id, emprestimo_id) REFERENCES public.emprestimos (owner_id, id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id, parcela_id) REFERENCES public.parcelas (owner_id, id) ON DELETE CASCADE,
  CHECK (valor = multa_paga + juros_atraso_pago + juros_rolagem_pago + juros_contrato_pago + principal_pago)
);

CREATE INDEX IF NOT EXISTS pagamentos_owner_data ON public.pagamentos (owner_id, data_pagamento DESC);
CREATE INDEX IF NOT EXISTS pagamentos_parcela ON public.pagamentos (parcela_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS pagamentos_emprestimo ON public.pagamentos (emprestimo_id);

-- -----------------------------------------------------------------------------
-- 5. Brique (compra e venda de produtos)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.brique_produtos (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id            uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  codigo              bigint NOT NULL,
  nome                text NOT NULL CHECK (length(btrim(nome)) BETWEEN 1 AND 150),
  categoria           text NOT NULL DEFAULT '',
  quantidade          integer NOT NULL CHECK (quantidade > 0),
  estoque             integer NOT NULL CHECK (estoque >= 0),
  data_compra         date NOT NULL,
  custo_unitario      bigint NOT NULL CHECK (custo_unitario >= 0),
  frete               bigint NOT NULL DEFAULT 0 CHECK (frete >= 0),
  outras_despesas     bigint NOT NULL DEFAULT 0 CHECK (outras_despesas >= 0),
  custo_total         bigint NOT NULL CHECK (custo_total = custo_unitario * quantidade + frete + outras_despesas),
  preco_venda_alvo    bigint NOT NULL DEFAULT 0 CHECK (preco_venda_alvo >= 0),
  fornecedor          text,
  observacoes         text,
  imagem_url          text,
  status              text NOT NULL DEFAULT 'EM_ESTOQUE' CHECK (status IN ('EM_ESTOQUE', 'PARCIALMENTE_VENDIDO', 'VENDIDO', 'RESERVADO', 'CANCELADO')),
  criado_em           timestamptz NOT NULL DEFAULT now(),
  atualizado_em       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id),
  UNIQUE (owner_id, codigo),
  CHECK (estoque <= quantidade)
);

CREATE TABLE IF NOT EXISTS public.brique_vendas (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id             uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  produto_id           uuid NOT NULL,
  cliente_id           uuid,
  cliente_nome         text NOT NULL,
  cliente_telefone     text,
  quantidade           integer NOT NULL CHECK (quantidade > 0),
  data_venda           date NOT NULL,
  preco_unitario       bigint NOT NULL CHECK (preco_unitario >= 0),
  desconto             bigint NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  frete_vendedor       bigint NOT NULL DEFAULT 0 CHECK (frete_vendedor >= 0),
  outras_despesas      bigint NOT NULL DEFAULT 0 CHECK (outras_despesas >= 0),
  tipo_pagamento       text NOT NULL CHECK (tipo_pagamento IN ('A_VISTA', 'PARCELADO')),
  forma                text NOT NULL,
  entrada              bigint NOT NULL DEFAULT 0 CHECK (entrada >= 0),
  taxa_juros           numeric(9,4) NOT NULL DEFAULT 0 CHECK (taxa_juros >= 0 AND taxa_juros <= 1000),
  quantidade_parcelas  integer NOT NULL DEFAULT 0 CHECK (quantidade_parcelas BETWEEN 0 AND 120),
  periodicidade        text CHECK (periodicidade IS NULL OR periodicidade IN ('DIARIO', 'SEMANAL', 'QUINZENAL', 'MENSAL')),
  -- valor_total = quantidade × preço − desconto + juros do parcelamento
  valor_total          bigint NOT NULL CHECK (valor_total >= 0),
  custo_proporcional   bigint NOT NULL CHECK (custo_proporcional >= 0),
  observacoes          text,
  status               text NOT NULL DEFAULT 'CONCLUIDA' CHECK (status IN ('CONCLUIDA', 'CANCELADA')),
  criado_em            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id),
  FOREIGN KEY (owner_id, produto_id) REFERENCES public.brique_produtos (owner_id, id),
  FOREIGN KEY (owner_id, cliente_id) REFERENCES public.clientes (owner_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS brique_vendas_owner_data ON public.brique_vendas (owner_id, data_venda DESC);

CREATE TABLE IF NOT EXISTS public.brique_parcelas (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  venda_id    uuid NOT NULL,
  numero      integer NOT NULL CHECK (numero >= 1),
  vencimento  date NOT NULL,
  valor       bigint NOT NULL CHECK (valor > 0),
  pago        bigint NOT NULL DEFAULT 0 CHECK (pago >= 0),
  status      text NOT NULL DEFAULT 'EM_ABERTO' CHECK (status IN ('EM_ABERTO', 'PARCIAL', 'PAGA', 'CANCELADA')),
  quitada_em  date,
  UNIQUE (owner_id, id),
  UNIQUE (venda_id, numero),
  FOREIGN KEY (owner_id, venda_id) REFERENCES public.brique_vendas (owner_id, id) ON DELETE CASCADE,
  CHECK (pago <= valor)
);

CREATE INDEX IF NOT EXISTS brique_parcelas_owner_vencimento ON public.brique_parcelas (owner_id, vencimento) WHERE status IN ('EM_ABERTO', 'PARCIAL');

CREATE TABLE IF NOT EXISTS public.brique_recebimentos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id        uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  parcela_id      uuid NOT NULL,
  valor           bigint NOT NULL CHECK (valor > 0),
  data            date NOT NULL,
  forma           text NOT NULL,
  observacao      text,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id),
  FOREIGN KEY (owner_id, parcela_id) REFERENCES public.brique_parcelas (owner_id, id) ON DELETE CASCADE
);

-- -----------------------------------------------------------------------------
-- 6. Caixa
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.lancamentos_caixa (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id              uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  tipo                  text NOT NULL CHECK (tipo IN ('ENTRADA', 'SAIDA')),
  categoria             text NOT NULL CHECK (categoria IN (
                          'PAGAMENTO_PARCELA', 'EMPRESTIMO_LIBERADO', 'ENTRADA_ACORDO', 'ESTORNO_PAGAMENTO',
                          'COMPRA_BRIQUE', 'VENDA_BRIQUE', 'RECEBIMENTO_BRIQUE',
                          'APORTE', 'RETIRADA', 'DESPESA', 'OUTROS')),
  valor                 bigint NOT NULL CHECK (valor > 0),
  data                  date NOT NULL,
  descricao             text NOT NULL DEFAULT '',
  forma                 text,
  -- true = gerado por uma operação (pagamento, empréstimo...); só lançamentos manuais podem ser excluídos
  automatico            boolean NOT NULL DEFAULT false,
  cliente_id            uuid,
  emprestimo_id         uuid,
  pagamento_id          uuid,
  brique_produto_id     uuid,
  brique_venda_id       uuid,
  brique_recebimento_id uuid,
  excluido_em           timestamptz,
  excluido_motivo       text,
  criado_em             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id),
  FOREIGN KEY (owner_id, cliente_id) REFERENCES public.clientes (owner_id, id) ON DELETE SET NULL (cliente_id),
  FOREIGN KEY (owner_id, emprestimo_id) REFERENCES public.emprestimos (owner_id, id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id, pagamento_id) REFERENCES public.pagamentos (owner_id, id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id, brique_produto_id) REFERENCES public.brique_produtos (owner_id, id),
  FOREIGN KEY (owner_id, brique_venda_id) REFERENCES public.brique_vendas (owner_id, id),
  FOREIGN KEY (owner_id, brique_recebimento_id) REFERENCES public.brique_recebimentos (owner_id, id)
);

CREATE INDEX IF NOT EXISTS lancamentos_owner_data ON public.lancamentos_caixa (owner_id, data DESC) WHERE excluido_em IS NULL;

-- -----------------------------------------------------------------------------
-- 7. Cobrança, notificações e auditoria
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cobranca_modelos (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id       uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
  nome           text NOT NULL CHECK (length(btrim(nome)) BETWEEN 1 AND 100),
  categoria      text NOT NULL CHECK (categoria IN ('ANTES_VENCIMENTO', 'NO_VENCIMENTO', 'APOS_VENCIMENTO', 'AVANCADO', 'PAGAMENTO', 'PERSONALIZADO')),
  dias_offset    integer CHECK (dias_offset IS NULL OR dias_offset BETWEEN -60 AND 365),
  descricao      text NOT NULL DEFAULT '',
  mensagem       text NOT NULL CHECK (length(mensagem) BETWEEN 1 AND 4000),
  canal          text NOT NULL DEFAULT 'WHATSAPP' CHECK (canal IN ('WHATSAPP', 'SMS', 'EMAIL', 'LIGACAO', 'VISITA')),
  ativo          boolean NOT NULL DEFAULT true,
  automatico     boolean NOT NULL DEFAULT false,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id)
);

CREATE TABLE IF NOT EXISTS public.cobranca_registros (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id            uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
  cliente_id          uuid,
  emprestimo_id       uuid,
  parcela_id          uuid,
  modelo_id           uuid,
  canal               text NOT NULL CHECK (canal IN ('WHATSAPP', 'SMS', 'EMAIL', 'LIGACAO', 'VISITA')),
  status              text NOT NULL DEFAULT 'ENVIADA' CHECK (status IN ('ENVIADA', 'PENDENTE', 'FALHOU', 'CANCELADA')),
  mensagem            text,
  observacao          text,
  resultado           text,
  total_devido        bigint CHECK (total_devido IS NULL OR total_devido >= 0),
  dias_atraso         integer,
  promessa_pagamento  date,
  criado_em           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_id, cliente_id) REFERENCES public.clientes (owner_id, id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id, emprestimo_id) REFERENCES public.emprestimos (owner_id, id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id, parcela_id) REFERENCES public.parcelas (owner_id, id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id, modelo_id) REFERENCES public.cobranca_modelos (owner_id, id) ON DELETE SET NULL (modelo_id)
);

CREATE INDEX IF NOT EXISTS cobranca_registros_owner_data ON public.cobranca_registros (owner_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS cobranca_registros_parcela ON public.cobranca_registros (parcela_id);

CREATE TABLE IF NOT EXISTS public.notificacoes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id       uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
  tipo           text NOT NULL,
  categoria      text NOT NULL CHECK (categoria IN ('PARCELAS', 'PAGAMENTOS', 'ATRASOS', 'PROPOSTAS', 'SISTEMA')),
  titulo         text NOT NULL,
  mensagem       text NOT NULL,
  entidade_tipo  text,
  entidade_id    uuid,
  -- Evita repetir o mesmo aviso (ex.: "parcela X vence amanhã")
  chave_unica    text NOT NULL,
  lida_em        timestamptz,
  metadados      jsonb NOT NULL DEFAULT '{}'::jsonb,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, chave_unica)
);

CREATE INDEX IF NOT EXISTS notificacoes_owner_data ON public.notificacoes (owner_id, criado_em DESC);

-- Registro de todas as alterações (preenchido por trigger; ninguém altera pelo app).
CREATE TABLE IF NOT EXISTS public.auditoria (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  tabela       text NOT NULL,
  registro_id  text NOT NULL,
  acao         text NOT NULL CHECK (acao IN ('INSERT', 'UPDATE', 'DELETE')),
  operacao     text,
  antes        jsonb,
  depois       jsonb,
  criado_em    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auditoria_owner_data ON public.auditoria (owner_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS auditoria_registro ON public.auditoria (tabela, registro_id);

-- -----------------------------------------------------------------------------
-- 8. Triggers: atualizado_em e auditoria
-- -----------------------------------------------------------------------------

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['perfis', 'configuracoes', 'assinaturas', 'clientes', 'emprestimos', 'parcelas', 'brique_produtos', 'cobranca_modelos']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS atualizado_em ON public.%I', t);
    EXECUTE format('CREATE TRIGGER atualizado_em BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tg_atualizado_em()', t);
  END LOOP;
END $$;

-- Grava só as colunas que mudaram (UPDATE) ou a linha inteira (INSERT/DELETE).
CREATE OR REPLACE FUNCTION public.tg_auditoria()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_antes  jsonb;
  v_depois jsonb;
  v_linha  jsonb;
  v_chave  text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_depois := to_jsonb(NEW);
    v_linha := v_depois;
  ELSIF TG_OP = 'DELETE' THEN
    v_antes := to_jsonb(OLD);
    v_linha := v_antes;
  ELSE
    v_antes := '{}'::jsonb;
    v_depois := '{}'::jsonb;
    FOR v_chave IN SELECT jsonb_object_keys(to_jsonb(NEW)) LOOP
      IF v_chave <> 'atualizado_em' AND (to_jsonb(NEW) -> v_chave) IS DISTINCT FROM (to_jsonb(OLD) -> v_chave) THEN
        v_antes := v_antes || jsonb_build_object(v_chave, to_jsonb(OLD) -> v_chave);
        v_depois := v_depois || jsonb_build_object(v_chave, to_jsonb(NEW) -> v_chave);
      END IF;
    END LOOP;
    IF v_depois = '{}'::jsonb THEN
      RETURN NEW;
    END IF;
    v_linha := to_jsonb(NEW);
  END IF;

  INSERT INTO public.auditoria (owner_id, tabela, registro_id, acao, operacao, antes, depois)
  VALUES (
    (v_linha ->> 'owner_id')::uuid,
    TG_TABLE_NAME,
    coalesce(v_linha ->> 'id', v_linha ->> 'owner_id'),
    TG_OP,
    nullif(current_setting('alfajuros.operacao', true), ''),
    v_antes,
    v_depois
  );
  RETURN coalesce(NEW, OLD);
END $$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'configuracoes', 'clientes', 'emprestimos', 'parcelas', 'pagamentos', 'lancamentos_caixa',
    'brique_produtos', 'brique_vendas', 'brique_parcelas', 'brique_recebimentos', 'cobranca_modelos']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS auditoria ON public.%I', t);
    EXECUTE format('CREATE TRIGGER auditoria AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tg_auditoria()', t);
  END LOOP;
END $$;

-- Novo usuário: cria perfil, configurações e o período de teste.
CREATE OR REPLACE FUNCTION public.tg_novo_usuario()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.perfis (id, nome, email)
  VALUES (NEW.id, left(coalesce(NEW.raw_user_meta_data ->> 'nome', NEW.raw_user_meta_data ->> 'full_name', ''), 120), coalesce(NEW.email, ''))
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.configuracoes (owner_id) VALUES (NEW.id) ON CONFLICT (owner_id) DO NOTHING;
  INSERT INTO public.assinaturas (owner_id, status, teste_termina_em)
  VALUES (NEW.id, 'TESTE', now() + interval '5 days')
  ON CONFLICT (owner_id) DO NOTHING;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS alfajuros_novo_usuario ON auth.users;
CREATE TRIGGER alfajuros_novo_usuario AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.tg_novo_usuario();

-- -----------------------------------------------------------------------------
-- 9. Segurança: RLS por dono + permissões mínimas
-- -----------------------------------------------------------------------------

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'perfis', 'configuracoes', 'assinaturas', 'eventos_webhook', 'sequencias', 'operacoes',
    'clientes', 'emprestimos', 'parcelas', 'acordo_origens', 'pagamentos',
    'brique_produtos', 'brique_vendas', 'brique_parcelas', 'brique_recebimentos',
    'lancamentos_caixa', 'cobranca_modelos', 'cobranca_registros', 'notificacoes', 'auditoria']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS dono ON public.%I', t);
  END LOOP;

  -- Tabelas com dono em owner_id: o usuário só enxerga (e só grava) as próprias linhas.
  FOREACH t IN ARRAY ARRAY[
    'configuracoes', 'assinaturas', 'clientes', 'emprestimos', 'parcelas', 'acordo_origens', 'pagamentos',
    'brique_produtos', 'brique_vendas', 'brique_parcelas', 'brique_recebimentos',
    'lancamentos_caixa', 'cobranca_modelos', 'cobranca_registros', 'notificacoes', 'auditoria']
  LOOP
    EXECUTE format(
      'CREATE POLICY dono ON public.%I FOR ALL TO authenticated USING (owner_id = (SELECT auth.uid())) WITH CHECK (owner_id = (SELECT auth.uid()))',
      t);
  END LOOP;
END $$;

CREATE POLICY dono ON public.perfis FOR ALL TO authenticated
  USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));
-- sequencias, operacoes e eventos_webhook: sem policy = nenhum acesso pelo app (só RPC/servidor).

-- Leitura de tudo que é do dono
GRANT SELECT ON
  public.perfis, public.configuracoes, public.assinaturas,
  public.clientes, public.emprestimos, public.parcelas, public.acordo_origens, public.pagamentos,
  public.brique_produtos, public.brique_vendas, public.brique_parcelas, public.brique_recebimentos,
  public.lancamentos_caixa, public.cobranca_modelos, public.cobranca_registros, public.notificacoes, public.auditoria
TO authenticated;

-- Escrita direta só onde não há dinheiro envolvido
GRANT INSERT, UPDATE, DELETE ON public.clientes, public.cobranca_modelos, public.cobranca_registros, public.notificacoes TO authenticated;
GRANT UPDATE (nome, avatar) ON public.perfis TO authenticated;
GRANT UPDATE (
  taxa_juros_padrao, multa_tipo_padrao, multa_valor_padrao, multa_percentual_padrao, juros_atraso_padrao,
  empresa_nome, empresa_documento, empresa_endereco, empresa_telefone, empresa_email, empresa_logo_url,
  pix, mensagens, cobranca_automatica, notificacoes
) ON public.configuracoes TO authenticated;
GRANT UPDATE (finalidade, observacoes) ON public.emprestimos TO authenticated;
GRANT UPDATE (nome, categoria, preco_venda_alvo, fornecedor, observacoes, imagem_url) ON public.brique_produtos TO authenticated;

-- O webhook (Edge Function com service_role) grava assinaturas e eventos.
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

-- -----------------------------------------------------------------------------
-- 10. Realtime: o app recebe as mudanças sem recarregar
-- -----------------------------------------------------------------------------

DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY[
      'clientes', 'emprestimos', 'parcelas', 'pagamentos', 'lancamentos_caixa',
      'brique_produtos', 'brique_vendas', 'brique_parcelas', 'cobranca_registros', 'notificacoes', 'assinaturas', 'configuracoes']
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;
