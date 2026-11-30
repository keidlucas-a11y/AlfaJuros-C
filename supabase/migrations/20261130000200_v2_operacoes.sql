-- =============================================================================
-- AlfaJuros v2 — operações financeiras (RPCs atômicas e idempotentes).
--
-- Regras de cálculo: as MESMAS de src/lib/juros.ts (os testes comparam as duas).
-- Toda RPC que mexe em dinheiro:
--   * roda numa transação só (tudo ou nada);
--   * recebe p_chave (uuid gerado no app): repetir a chave devolve o mesmo resultado;
--   * trava as linhas envolvidas (FOR UPDATE) para evitar pagamentos simultâneos;
--   * confere que tudo pertence ao usuário logado (auth.uid()).
-- Erros de regra usam ERRCODE P0001 e mensagem em português pronta para a tela;
-- HINT traz um código estável (ex.: VALOR_DIVERGENTE) quando o app precisa reagir.
-- =============================================================================

SET check_function_bodies = off;

-- Funções internas ficam fora do schema exposto pela API.
CREATE SCHEMA IF NOT EXISTS interno;
REVOKE ALL ON SCHEMA interno FROM PUBLIC;

-- -----------------------------------------------------------------------------
-- 1. Cálculo (puro, igual ao TypeScript)
-- -----------------------------------------------------------------------------

-- valor × taxa% arredondado ao centavo (meio para cima). Igual a aplicarTaxa().
CREATE OR REPLACE FUNCTION public.aplicar_taxa(p_valor bigint, p_taxa numeric)
RETURNS bigint
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = ''
AS $$ SELECT round(p_valor::numeric * p_taxa / 100)::bigint $$;

-- Vencimento da parcela i (0 = primeira). Mensal: sempre a partir da primeira data,
-- com ajuste para o fim do mês (31/01 + 1 mês = 28/02; + 2 meses = 31/03).
CREATE OR REPLACE FUNCTION public.vencimento_parcela(p_primeiro date, p_indice integer, p_periodicidade text)
RETURNS date
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
  SELECT CASE p_periodicidade
    WHEN 'DIARIO' THEN p_primeiro + p_indice
    WHEN 'SEMANAL' THEN p_primeiro + p_indice * 7
    WHEN 'QUINZENAL' THEN p_primeiro + p_indice * 15
    ELSE (p_primeiro + make_interval(months => p_indice))::date
  END
$$;

-- Encargos de atraso de uma parcela numa data. Igual a calcularEncargos().
CREATE OR REPLACE FUNCTION public.calcular_encargos(
  p_saldo                   bigint,
  p_vencimento              date,
  p_encargos_desde          date,
  p_encargos_abatidos       bigint,
  p_multa_tipo              text,
  p_multa_valor             bigint,
  p_multa_percentual        numeric,
  p_juros_atraso_percentual numeric,
  p_data                    date
)
RETURNS TABLE (dias integer, meses integer, multa_bruta bigint, juros_brutos bigint, multa bigint, juros bigint)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_inicio    date;
  v_multa_dia bigint;
  v_base      bigint;
  v_acumulado bigint;
  v_abat_m    bigint;
  v_abat_j    bigint;
  i           integer;
BEGIN
  dias := 0; meses := 0; multa_bruta := 0; juros_brutos := 0; multa := 0; juros := 0;
  IF p_saldo <= 0 THEN
    RETURN NEXT;
    RETURN;
  END IF;

  v_inicio := CASE WHEN p_encargos_desde IS NOT NULL AND p_encargos_desde > p_vencimento THEN p_encargos_desde ELSE p_vencimento END;
  dias := p_data - v_inicio;
  IF dias <= 0 THEN
    dias := 0;
    RETURN NEXT;
    RETURN;
  END IF;

  v_multa_dia := CASE WHEN p_multa_tipo = 'VALOR' THEN p_multa_valor ELSE public.aplicar_taxa(p_saldo, p_multa_percentual) END;
  multa_bruta := v_multa_dia * dias;

  meses := dias / 30;
  v_base := p_saldo + multa_bruta;
  v_acumulado := v_base;
  FOR i IN 1..meses LOOP
    v_acumulado := v_acumulado + public.aplicar_taxa(v_acumulado, p_juros_atraso_percentual);
  END LOOP;
  juros_brutos := v_acumulado - v_base;

  v_abat_m := least(coalesce(p_encargos_abatidos, 0), multa_bruta);
  v_abat_j := least(coalesce(p_encargos_abatidos, 0) - v_abat_m, juros_brutos);
  multa := multa_bruta - v_abat_m;
  juros := juros_brutos - v_abat_j;
  RETURN NEXT;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Infraestrutura interna
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION interno.erro(p_mensagem text, p_codigo text DEFAULT 'REGRA')
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = p_mensagem, HINT = p_codigo;
END $$;

CREATE OR REPLACE FUNCTION interno.usuario()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v uuid := auth.uid();
BEGIN
  IF v IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Sua sessão expirou. Entre novamente.', HINT = 'SEM_SESSAO';
  END IF;
  RETURN v;
END $$;

-- Retorna o resultado anterior se a chave já foi usada; senão reserva a chave e retorna NULL.
-- Uma segunda chamada simultânea com a mesma chave espera a primeira terminar.
CREATE OR REPLACE FUNCTION interno.iniciar_operacao(p_owner uuid, p_chave uuid, p_operacao text)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_operacao  text;
  v_resultado jsonb;
BEGIN
  IF p_chave IS NULL THEN
    PERFORM interno.erro('Operação sem chave de segurança. Atualize a página e tente de novo.', 'SEM_CHAVE');
  END IF;
  INSERT INTO public.operacoes (owner_id, chave, operacao) VALUES (p_owner, p_chave, p_operacao)
  ON CONFLICT (owner_id, chave) DO NOTHING;
  IF FOUND THEN
    PERFORM set_config('alfajuros.operacao', p_operacao, true);
    RETURN NULL;
  END IF;
  SELECT o.operacao, o.resultado INTO v_operacao, v_resultado
  FROM public.operacoes o WHERE o.owner_id = p_owner AND o.chave = p_chave;
  IF v_operacao <> p_operacao THEN
    PERFORM interno.erro('Chave de operação reutilizada em outra ação.', 'CHAVE_REUTILIZADA');
  END IF;
  RETURN coalesce(v_resultado, '{}'::jsonb) || jsonb_build_object('repetida', true);
END $$;

CREATE OR REPLACE FUNCTION interno.concluir_operacao(p_owner uuid, p_chave uuid, p_resultado jsonb)
RETURNS jsonb
LANGUAGE sql
SET search_path = ''
AS $$
  UPDATE public.operacoes SET resultado = p_resultado WHERE owner_id = p_owner AND chave = p_chave;
  SELECT p_resultado;
$$;

CREATE OR REPLACE FUNCTION interno.proximo_numero(p_owner uuid, p_nome text)
RETURNS bigint
LANGUAGE sql
SET search_path = ''
AS $$
  INSERT INTO public.sequencias AS s (owner_id, nome, ultimo) VALUES (p_owner, p_nome, 1)
  ON CONFLICT (owner_id, nome) DO UPDATE SET ultimo = s.ultimo + 1
  RETURNING ultimo;
$$;

CREATE OR REPLACE FUNCTION interno.configuracoes(p_owner uuid)
RETURNS public.configuracoes
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v public.configuracoes;
BEGIN
  INSERT INTO public.configuracoes (owner_id) VALUES (p_owner) ON CONFLICT (owner_id) DO NOTHING;
  SELECT * INTO v FROM public.configuracoes WHERE owner_id = p_owner;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION interno.lancar(
  p_owner          uuid,
  p_tipo           text,
  p_categoria      text,
  p_valor          bigint,
  p_data           date,
  p_descricao      text,
  p_forma          text DEFAULT NULL,
  p_cliente_id     uuid DEFAULT NULL,
  p_emprestimo_id  uuid DEFAULT NULL,
  p_pagamento_id   uuid DEFAULT NULL,
  p_produto_id     uuid DEFAULT NULL,
  p_venda_id       uuid DEFAULT NULL,
  p_recebimento_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_valor <= 0 THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.lancamentos_caixa (
    owner_id, tipo, categoria, valor, data, descricao, forma, automatico,
    cliente_id, emprestimo_id, pagamento_id, brique_produto_id, brique_venda_id, brique_recebimento_id)
  VALUES (
    p_owner, p_tipo, p_categoria, p_valor, p_data, p_descricao, p_forma, true,
    p_cliente_id, p_emprestimo_id, p_pagamento_id, p_produto_id, p_venda_id, p_recebimento_id)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION interno.validar_taxa(p_taxa numeric, p_nome text)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF p_taxa IS NULL OR p_taxa < 0 OR p_taxa > 1000 OR p_taxa <> round(p_taxa, 4) THEN
    PERFORM interno.erro(format('%s inválida (use de 0 a 1000%%, com até 4 casas).', p_nome));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION interno.validar_forma(p_forma text)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF p_forma IS NULL OR p_forma NOT IN ('PIX', 'DINHEIRO', 'TRANSFERENCIA', 'DEBITO', 'CREDITO', 'BOLETO', 'OUTRO') THEN
    PERFORM interno.erro('Forma de pagamento inválida.');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION interno.validar_data(p_data date, p_minima date DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF p_data > public.hoje_br() THEN
    PERFORM interno.erro('A data não pode ser no futuro.', 'DATA_FUTURA');
  END IF;
  IF p_minima IS NOT NULL AND p_data < p_minima THEN
    PERFORM interno.erro(format('A data não pode ser anterior a %s.', to_char(p_minima, 'DD/MM/YYYY')), 'DATA_ANTERIOR');
  END IF;
END $$;

-- Cria as parcelas: o TOTAL e o principal são divididos igualmente (sobra na última);
-- os juros de cada parcela são a diferença. Igual a calcularContrato().
CREATE OR REPLACE FUNCTION interno.gerar_parcelas(
  p_owner uuid, p_emprestimo_id uuid, p_principal bigint, p_total bigint,
  p_quantidade integer, p_periodicidade text, p_primeiro date)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_base_total     bigint := p_total / p_quantidade;
  v_base_principal bigint := p_principal / p_quantidade;
  v_valor          bigint;
  v_principal      bigint;
  v_venc           date;
  i                integer;
BEGIN
  FOR i IN 1..p_quantidade LOOP
    IF i < p_quantidade THEN
      v_valor := v_base_total;
      v_principal := v_base_principal;
    ELSE
      v_valor := p_total - v_base_total * (p_quantidade - 1);
      v_principal := p_principal - v_base_principal * (p_quantidade - 1);
    END IF;
    v_venc := public.vencimento_parcela(p_primeiro, i - 1, p_periodicidade);
    INSERT INTO public.parcelas (owner_id, emprestimo_id, numero, vencimento_original, vencimento, valor, valor_principal, valor_juros)
    VALUES (p_owner, p_emprestimo_id, i, v_venc, v_venc, v_valor, v_principal, v_valor - v_principal);
  END LOOP;
END $$;

-- Marca o contrato como QUITADO quando não sobra parcela aberta.
CREATE OR REPLACE FUNCTION interno.atualizar_quitacao(p_emprestimo_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_status text;
BEGIN
  IF EXISTS (SELECT 1 FROM public.parcelas WHERE emprestimo_id = p_emprestimo_id AND status IN ('EM_ABERTO', 'PARCIAL')) THEN
    RETURN false;
  END IF;
  UPDATE public.emprestimos
  SET status = 'QUITADO',
      encerrado_em = (SELECT max(quitada_em) FROM public.parcelas WHERE emprestimo_id = p_emprestimo_id)
  WHERE id = p_emprestimo_id AND status = 'ATIVO'
  RETURNING status INTO v_status;
  RETURN coalesce(v_status = 'QUITADO', false);
END $$;

-- Núcleo do pagamento de UMA parcela (já travada pelo chamador). Igual a calcularPagamento().
-- p_modo: TOTAL | JUROS | PARCIAL | QUITACAO (TOTAL com desconto, usado por quitar_contrato).
CREATE OR REPLACE FUNCTION interno.aplicar_pagamento(
  p_owner         uuid,
  p_parcela_id    uuid,
  p_modo          text,
  p_forma         text,
  p_valor         bigint,
  p_data          date,
  p_isentar_multa boolean,
  p_isentar_juros boolean,
  p_observacao    text,
  p_desconto      bigint DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_p              public.parcelas;
  v_e              public.emprestimos;
  v_cliente        text;
  v_enc            record;
  v_saldo_j        bigint;
  v_saldo_p        bigint;
  v_multa_isenta   bigint;
  v_juros_isento   bigint;
  v_multa_cobr     bigint;
  v_juros_cobr     bigint;
  v_esperado       bigint;
  v_valor          bigint;
  v_resto          bigint;
  v_multa_paga     bigint := 0;
  v_juros_atr_pago bigint := 0;
  v_juros_rolagem  bigint := 0;
  v_juros_contrato bigint := 0;
  v_principal      bigint := 0;
  v_desc_j         bigint := 0;
  v_desc_p         bigint := 0;
  v_liquidados     bigint;
  v_desde          date;
  v_abatidos       bigint;
  v_rolagens       integer;
  v_vencimento     date;
  v_quitada        boolean;
  v_status         text;
  v_recibo         bigint;
  v_pagamento_id   uuid;
  v_ultimo         date;
BEGIN
  SELECT * INTO v_p FROM public.parcelas WHERE id = p_parcela_id AND owner_id = p_owner;
  SELECT * INTO v_e FROM public.emprestimos WHERE id = v_p.emprestimo_id;
  SELECT nome INTO v_cliente FROM public.clientes WHERE id = v_e.cliente_id;

  IF v_p.status = 'PAGA' THEN
    PERFORM interno.erro('Esta parcela já está quitada.', 'PARCELA_QUITADA');
  ELSIF v_p.status = 'CANCELADA' THEN
    PERFORM interno.erro('Esta parcela foi cancelada.', 'PARCELA_CANCELADA');
  END IF;

  SELECT max(data_pagamento) INTO v_ultimo FROM public.pagamentos
  WHERE parcela_id = v_p.id AND estornado_em IS NULL;
  PERFORM interno.validar_data(p_data, greatest(v_e.data_emprestimo, v_ultimo));
  PERFORM interno.validar_forma(p_forma);

  v_saldo_j := v_p.valor_juros - v_p.pago_juros;
  v_saldo_p := v_p.valor_principal - v_p.pago_principal;

  SELECT * INTO v_enc FROM public.calcular_encargos(
    v_saldo_j + v_saldo_p, v_p.vencimento, v_p.encargos_desde, v_p.encargos_abatidos,
    v_e.multa_tipo, v_e.multa_valor, v_e.multa_percentual, v_e.juros_atraso_percentual, p_data);

  v_multa_isenta := CASE WHEN p_isentar_multa THEN v_enc.multa ELSE 0 END;
  v_juros_isento := CASE WHEN p_isentar_juros THEN v_enc.juros ELSE 0 END;
  v_multa_cobr := v_enc.multa - v_multa_isenta;
  v_juros_cobr := v_enc.juros - v_juros_isento;

  IF p_desconto < 0 OR p_desconto > v_saldo_j + v_saldo_p THEN
    PERFORM interno.erro('Desconto maior que o saldo da parcela.');
  END IF;

  IF p_modo = 'JUROS' THEN
    v_esperado := v_multa_cobr + v_juros_cobr + v_p.valor_juros;
  ELSE
    v_esperado := v_multa_cobr + v_juros_cobr + v_saldo_j + v_saldo_p - p_desconto;
  END IF;

  IF p_modo = 'PARCIAL' THEN
    IF p_valor IS NULL OR p_valor <= 0 THEN
      PERFORM interno.erro('Informe um valor maior que zero.');
    ELSIF p_valor > v_esperado THEN
      PERFORM interno.erro('O valor é maior que o total devido na parcela.', 'VALOR_ACIMA');
    END IF;
    v_valor := p_valor;
  ELSE
    IF p_valor IS NOT NULL AND p_valor <> v_esperado THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001',
        MESSAGE = 'O valor devido mudou. Confira o novo valor e tente de novo.',
        HINT = 'VALOR_DIVERGENTE', DETAIL = v_esperado::text;
    END IF;
    v_valor := v_esperado;
  END IF;

  -- Abatimento: multa → juros de atraso → (rolagem | juros do contrato → principal)
  v_resto := v_valor;
  v_multa_paga := least(v_resto, v_multa_cobr);      v_resto := v_resto - v_multa_paga;
  v_juros_atr_pago := least(v_resto, v_juros_cobr);  v_resto := v_resto - v_juros_atr_pago;
  IF p_modo = 'JUROS' THEN
    v_juros_rolagem := least(v_resto, v_p.valor_juros); v_resto := v_resto - v_juros_rolagem;
  ELSIF p_modo = 'QUITACAO' THEN
    -- O desconto abate primeiro os juros do contrato, depois o principal.
    v_desc_j := least(p_desconto, v_saldo_j);
    v_desc_p := p_desconto - v_desc_j;
    v_juros_contrato := least(v_resto, v_saldo_j - v_desc_j); v_resto := v_resto - v_juros_contrato;
    v_principal := least(v_resto, v_saldo_p - v_desc_p);     v_resto := v_resto - v_principal;
  ELSE
    v_juros_contrato := least(v_resto, v_saldo_j); v_resto := v_resto - v_juros_contrato;
    v_principal := least(v_resto, v_saldo_p);      v_resto := v_resto - v_principal;
  END IF;
  IF v_resto <> 0 THEN
    PERFORM interno.erro('Sobrou valor sem destino no pagamento.', 'ERRO_INTERNO');
  END IF;

  v_quitada := (v_saldo_j - v_juros_contrato - v_desc_j) + (v_saldo_p - v_principal - v_desc_p) = 0;

  -- Encargos liquidados por completo: o atraso volta a contar desta data (sem cobrar de novo o período pago).
  v_desde := v_p.encargos_desde;
  v_abatidos := v_p.encargos_abatidos;
  IF v_enc.dias > 0 THEN
    v_liquidados := v_multa_paga + v_juros_atr_pago + v_multa_isenta + v_juros_isento;
    IF v_liquidados = v_enc.multa + v_enc.juros THEN
      v_desde := p_data;
      v_abatidos := 0;
    ELSE
      v_abatidos := v_p.encargos_abatidos + v_liquidados;
    END IF;
  END IF;

  v_rolagens := v_p.rolagens;
  v_vencimento := v_p.vencimento;
  IF p_modo = 'JUROS' THEN
    v_rolagens := v_rolagens + 1;
    v_vencimento := public.vencimento_parcela(v_p.vencimento_original, v_rolagens, 'MENSAL');
  END IF;

  v_status := CASE
    WHEN v_quitada THEN 'PAGA'
    WHEN v_p.pago_juros + v_p.pago_principal + v_juros_contrato + v_principal > 0 THEN 'PARCIAL'
    ELSE 'EM_ABERTO'
  END;

  v_recibo := interno.proximo_numero(p_owner, 'recibo');
  INSERT INTO public.pagamentos (
    owner_id, recibo, emprestimo_id, parcela_id, modo, forma, data_pagamento, valor,
    multa_paga, juros_atraso_pago, juros_rolagem_pago, juros_contrato_pago, principal_pago,
    multa_isenta, juros_isento, desconto, dias_atraso, vencimento_anterior, vencimento_novo, observacao, estado_anterior)
  VALUES (
    p_owner, v_recibo, v_e.id, v_p.id, p_modo, p_forma, p_data, v_valor,
    v_multa_paga, v_juros_atr_pago, v_juros_rolagem, v_juros_contrato, v_principal,
    v_multa_isenta, v_juros_isento, p_desconto, v_enc.dias, v_p.vencimento,
    CASE WHEN p_modo = 'JUROS' THEN v_vencimento END, nullif(btrim(p_observacao), ''), to_jsonb(v_p))
  RETURNING id INTO v_pagamento_id;

  UPDATE public.parcelas SET
    pago_juros = pago_juros + v_juros_contrato + v_desc_j,
    pago_principal = pago_principal + v_principal + v_desc_p,
    desconto = desconto + p_desconto,
    encargos_desde = v_desde,
    encargos_abatidos = v_abatidos,
    rolagens = v_rolagens,
    vencimento = v_vencimento,
    multa_paga_total = multa_paga_total + v_multa_paga,
    juros_atraso_pago_total = juros_atraso_pago_total + v_juros_atr_pago,
    juros_rolagem_pago_total = juros_rolagem_pago_total + v_juros_rolagem,
    multa_isenta_total = multa_isenta_total + v_multa_isenta,
    juros_isento_total = juros_isento_total + v_juros_isento,
    status = v_status,
    quitada_em = CASE WHEN v_quitada THEN p_data END
  WHERE id = v_p.id;

  PERFORM interno.lancar(
    p_owner, 'ENTRADA', 'PAGAMENTO_PARCELA', v_valor, p_data,
    format('Contrato nº %s — parcela %s — %s', v_e.numero, v_p.numero, v_cliente),
    p_forma, v_e.cliente_id, v_e.id, v_pagamento_id);

  RETURN jsonb_build_object(
    'pagamento_id', v_pagamento_id,
    'recibo', v_recibo,
    'valor', v_valor,
    'parcela_quitada', v_quitada,
    'vencimento', v_vencimento,
    'multa_paga', v_multa_paga,
    'juros_atraso_pago', v_juros_atr_pago,
    'juros_rolagem_pago', v_juros_rolagem,
    'juros_contrato_pago', v_juros_contrato,
    'principal_pago', v_principal,
    'multa_isenta', v_multa_isenta,
    'juros_isento', v_juros_isento,
    'dias_atraso', v_enc.dias);
END $$;

-- -----------------------------------------------------------------------------
-- 3. Empréstimos
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.criar_emprestimo(
  p_chave                uuid,
  p_cliente_id           uuid,
  p_valor                bigint,
  p_taxa                 numeric,
  p_quantidade_parcelas  integer,
  p_periodicidade        text,
  p_primeiro_vencimento  date,
  p_data_emprestimo      date DEFAULT NULL,
  p_forma_liberacao      text DEFAULT 'PIX',
  p_multa_tipo           text DEFAULT NULL,
  p_multa_valor          bigint DEFAULT NULL,
  p_multa_percentual     numeric DEFAULT NULL,
  p_juros_atraso         numeric DEFAULT NULL,
  p_finalidade           text DEFAULT NULL,
  p_observacoes          text DEFAULT NULL,
  p_em_analise           boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner    uuid := interno.usuario();
  v_rep      jsonb;
  v_cfg      public.configuracoes;
  v_cli      public.clientes;
  v_data     date := coalesce(p_data_emprestimo, public.hoje_br());
  v_juros    bigint;
  v_numero   bigint;
  v_id       uuid;
  v_multa_t  text;
  v_juros_at numeric;
BEGIN
  v_rep := interno.iniciar_operacao(v_owner, p_chave, 'criar_emprestimo');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;

  SELECT * INTO v_cli FROM public.clientes WHERE id = p_cliente_id AND owner_id = v_owner;
  IF NOT FOUND THEN
    PERFORM interno.erro('Cliente não encontrado.', 'NAO_ENCONTRADO');
  ELSIF v_cli.status = 'BLOQUEADO' THEN
    PERFORM interno.erro('Este cliente está bloqueado para novos empréstimos.', 'CLIENTE_BLOQUEADO');
  END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN
    PERFORM interno.erro('Informe o valor emprestado.');
  END IF;
  PERFORM interno.validar_taxa(p_taxa, 'Taxa de juros');
  IF p_quantidade_parcelas IS NULL OR p_quantidade_parcelas NOT BETWEEN 1 AND 360 THEN
    PERFORM interno.erro('Quantidade de parcelas inválida (1 a 360).');
  END IF;
  IF p_periodicidade IS NULL OR p_periodicidade NOT IN ('DIARIO', 'SEMANAL', 'QUINZENAL', 'MENSAL') THEN
    PERFORM interno.erro('Periodicidade inválida.');
  END IF;
  IF p_primeiro_vencimento IS NULL OR p_primeiro_vencimento < v_data THEN
    PERFORM interno.erro('O primeiro vencimento não pode ser antes da data do empréstimo.');
  END IF;
  IF v_data > public.hoje_br() THEN
    PERFORM interno.erro('A data do empréstimo não pode ser no futuro.', 'DATA_FUTURA');
  END IF;
  IF NOT p_em_analise THEN
    PERFORM interno.validar_forma(p_forma_liberacao);
  END IF;

  v_cfg := interno.configuracoes(v_owner);
  v_multa_t := coalesce(p_multa_tipo, v_cfg.multa_tipo_padrao);
  IF v_multa_t NOT IN ('VALOR', 'PERCENTUAL') THEN
    PERFORM interno.erro('Tipo de multa inválido.');
  END IF;
  v_juros_at := coalesce(p_juros_atraso, v_cfg.juros_atraso_padrao, p_taxa);
  PERFORM interno.validar_taxa(v_juros_at, 'Taxa de juros de atraso');
  PERFORM interno.validar_taxa(coalesce(p_multa_percentual, v_cfg.multa_percentual_padrao), 'Multa percentual');
  IF coalesce(p_multa_valor, v_cfg.multa_valor_padrao) < 0 THEN
    PERFORM interno.erro('Multa diária inválida.');
  END IF;

  v_juros := public.aplicar_taxa(p_valor, p_taxa);
  v_numero := interno.proximo_numero(v_owner, 'emprestimo');

  INSERT INTO public.emprestimos (
    owner_id, numero, cliente_id, tipo, status, data_emprestimo,
    valor_principal, taxa_juros, valor_juros, valor_total, quantidade_parcelas, periodicidade, primeiro_vencimento,
    forma_liberacao, multa_tipo, multa_valor, multa_percentual, juros_atraso_percentual, finalidade, observacoes)
  VALUES (
    v_owner, v_numero, p_cliente_id, 'NORMAL', CASE WHEN p_em_analise THEN 'EM_ANALISE' ELSE 'ATIVO' END, v_data,
    p_valor, p_taxa, v_juros, p_valor + v_juros, p_quantidade_parcelas, p_periodicidade, p_primeiro_vencimento,
    CASE WHEN p_em_analise THEN NULL ELSE p_forma_liberacao END,
    v_multa_t, coalesce(p_multa_valor, v_cfg.multa_valor_padrao), coalesce(p_multa_percentual, v_cfg.multa_percentual_padrao),
    v_juros_at, nullif(btrim(p_finalidade), ''), nullif(btrim(p_observacoes), ''))
  RETURNING id INTO v_id;

  PERFORM interno.gerar_parcelas(v_owner, v_id, p_valor, p_valor + v_juros, p_quantidade_parcelas, p_periodicidade, p_primeiro_vencimento);

  IF NOT p_em_analise THEN
    PERFORM interno.lancar(v_owner, 'SAIDA', 'EMPRESTIMO_LIBERADO', p_valor, v_data,
      format('Empréstimo nº %s — %s', v_numero, v_cli.nome), p_forma_liberacao, p_cliente_id, v_id);
  END IF;

  RETURN interno.concluir_operacao(v_owner, p_chave, jsonb_build_object('emprestimo_id', v_id, 'numero', v_numero));
END $$;

-- Proposta (EM_ANALISE) aprovada: o dinheiro sai do caixa agora.
CREATE OR REPLACE FUNCTION public.aprovar_emprestimo(p_chave uuid, p_emprestimo_id uuid, p_forma_liberacao text DEFAULT 'PIX')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner uuid := interno.usuario();
  v_rep   jsonb;
  v_e     public.emprestimos;
  v_nome  text;
BEGIN
  v_rep := interno.iniciar_operacao(v_owner, p_chave, 'aprovar_emprestimo');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;
  SELECT * INTO v_e FROM public.emprestimos WHERE id = p_emprestimo_id AND owner_id = v_owner AND excluido_em IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM interno.erro('Contrato não encontrado.', 'NAO_ENCONTRADO');
  ELSIF v_e.status <> 'EM_ANALISE' THEN
    PERFORM interno.erro('Só propostas em análise podem ser aprovadas.', 'STATUS_INVALIDO');
  END IF;
  PERFORM interno.validar_forma(p_forma_liberacao);
  UPDATE public.emprestimos SET status = 'ATIVO', forma_liberacao = p_forma_liberacao WHERE id = v_e.id;
  SELECT nome INTO v_nome FROM public.clientes WHERE id = v_e.cliente_id;
  PERFORM interno.lancar(v_owner, 'SAIDA', 'EMPRESTIMO_LIBERADO', v_e.valor_principal, public.hoje_br(),
    format('Empréstimo nº %s — %s', v_e.numero, v_nome), p_forma_liberacao, v_e.cliente_id, v_e.id);
  RETURN interno.concluir_operacao(v_owner, p_chave, jsonb_build_object('emprestimo_id', v_e.id));
END $$;

CREATE OR REPLACE FUNCTION public.rejeitar_emprestimo(p_emprestimo_id uuid, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner uuid := interno.usuario();
  v_e     public.emprestimos;
BEGIN
  PERFORM set_config('alfajuros.operacao', 'rejeitar_emprestimo', true);
  SELECT * INTO v_e FROM public.emprestimos WHERE id = p_emprestimo_id AND owner_id = v_owner AND excluido_em IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM interno.erro('Contrato não encontrado.', 'NAO_ENCONTRADO');
  ELSIF v_e.status = 'REJEITADO' THEN
    RETURN jsonb_build_object('emprestimo_id', v_e.id, 'repetida', true);
  ELSIF v_e.status <> 'EM_ANALISE' THEN
    PERFORM interno.erro('Só propostas em análise podem ser rejeitadas.', 'STATUS_INVALIDO');
  END IF;
  UPDATE public.emprestimos SET status = 'REJEITADO', encerramento_motivo = nullif(btrim(p_motivo), ''), encerrado_em = public.hoje_br()
  WHERE id = v_e.id;
  UPDATE public.parcelas SET status = 'CANCELADA' WHERE emprestimo_id = v_e.id;
  RETURN jsonb_build_object('emprestimo_id', v_e.id);
END $$;

CREATE OR REPLACE FUNCTION public.baixar_perda(p_emprestimo_id uuid, p_motivo text, p_data date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner uuid := interno.usuario();
  v_e     public.emprestimos;
  v_data  date := coalesce(p_data, public.hoje_br());
BEGIN
  PERFORM set_config('alfajuros.operacao', 'baixar_perda', true);
  SELECT * INTO v_e FROM public.emprestimos WHERE id = p_emprestimo_id AND owner_id = v_owner AND excluido_em IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM interno.erro('Contrato não encontrado.', 'NAO_ENCONTRADO');
  ELSIF v_e.status = 'PERDA' THEN
    RETURN jsonb_build_object('emprestimo_id', v_e.id, 'repetida', true);
  ELSIF v_e.status <> 'ATIVO' THEN
    PERFORM interno.erro('Só contratos ativos podem ser baixados como perda.', 'STATUS_INVALIDO');
  END IF;
  IF coalesce(length(btrim(p_motivo)), 0) < 3 THEN
    PERFORM interno.erro('Informe o motivo da baixa.');
  END IF;
  PERFORM interno.validar_data(v_data, v_e.data_emprestimo);
  UPDATE public.emprestimos SET status = 'PERDA', encerramento_motivo = btrim(p_motivo), encerrado_em = v_data WHERE id = v_e.id;
  RETURN jsonb_build_object('emprestimo_id', v_e.id);
END $$;

-- Exclusão lógica: só para contratos lançados por engano (sem pagamentos válidos).
CREATE OR REPLACE FUNCTION public.excluir_emprestimo(p_emprestimo_id uuid, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner uuid := interno.usuario();
  v_e     public.emprestimos;
BEGIN
  PERFORM set_config('alfajuros.operacao', 'excluir_emprestimo', true);
  SELECT * INTO v_e FROM public.emprestimos WHERE id = p_emprestimo_id AND owner_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM interno.erro('Contrato não encontrado.', 'NAO_ENCONTRADO');
  ELSIF v_e.excluido_em IS NOT NULL THEN
    RETURN jsonb_build_object('emprestimo_id', v_e.id, 'repetida', true);
  ELSIF v_e.tipo = 'ACORDO' OR v_e.status = 'RENEGOCIADO' THEN
    PERFORM interno.erro('Contratos que fazem parte de um acordo não podem ser excluídos.', 'ACORDO');
  ELSIF EXISTS (SELECT 1 FROM public.pagamentos WHERE emprestimo_id = v_e.id AND estornado_em IS NULL) THEN
    PERFORM interno.erro('Este contrato tem pagamentos. Estorne os pagamentos ou baixe como perda.', 'TEM_PAGAMENTOS');
  END IF;
  IF coalesce(length(btrim(p_motivo)), 0) < 3 THEN
    PERFORM interno.erro('Informe o motivo da exclusão.');
  END IF;
  UPDATE public.emprestimos SET excluido_em = now(), excluido_motivo = btrim(p_motivo) WHERE id = v_e.id;
  UPDATE public.parcelas SET status = 'CANCELADA' WHERE emprestimo_id = v_e.id AND status <> 'PAGA';
  UPDATE public.lancamentos_caixa SET excluido_em = now(), excluido_motivo = 'Contrato excluído: ' || btrim(p_motivo)
  WHERE emprestimo_id = v_e.id AND excluido_em IS NULL;
  RETURN jsonb_build_object('emprestimo_id', v_e.id);
END $$;

-- -----------------------------------------------------------------------------
-- 4. Pagamentos
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.registrar_pagamento(
  p_chave         uuid,
  p_parcela_id    uuid,
  p_modo          text,
  p_forma         text,
  p_valor         bigint DEFAULT NULL,
  p_data          date DEFAULT NULL,
  p_isentar_multa boolean DEFAULT false,
  p_isentar_juros boolean DEFAULT false,
  p_observacao    text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner uuid := interno.usuario();
  v_rep   jsonb;
  v_emp   uuid;
  v_st    text;
  v_res   jsonb;
BEGIN
  v_rep := interno.iniciar_operacao(v_owner, p_chave, 'registrar_pagamento');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;
  IF p_modo IS NULL OR p_modo NOT IN ('TOTAL', 'JUROS', 'PARCIAL') THEN
    PERFORM interno.erro('Modo de pagamento inválido.');
  END IF;

  SELECT emprestimo_id INTO v_emp FROM public.parcelas WHERE id = p_parcela_id AND owner_id = v_owner;
  IF NOT FOUND THEN
    PERFORM interno.erro('Parcela não encontrada.', 'NAO_ENCONTRADO');
  END IF;
  -- Trava contrato e parcela (sempre nesta ordem, para não haver deadlock).
  SELECT status INTO v_st FROM public.emprestimos WHERE id = v_emp AND excluido_em IS NULL FOR UPDATE;
  IF v_st IS DISTINCT FROM 'ATIVO' THEN
    PERFORM interno.erro('Este contrato não está ativo.', 'STATUS_INVALIDO');
  END IF;
  PERFORM 1 FROM public.parcelas WHERE id = p_parcela_id FOR UPDATE;

  v_res := interno.aplicar_pagamento(v_owner, p_parcela_id, p_modo, p_forma, p_valor,
    coalesce(p_data, public.hoje_br()), coalesce(p_isentar_multa, false), coalesce(p_isentar_juros, false), p_observacao);
  v_res := v_res || jsonb_build_object('contrato_quitado', interno.atualizar_quitacao(v_emp));
  RETURN interno.concluir_operacao(v_owner, p_chave, v_res);
END $$;

-- Quita todas as parcelas abertas de uma vez, com desconto opcional (abate juros antes do principal).
-- p_valor_esperado: o total que a tela mostrou; se mudou, nada é gravado.
CREATE OR REPLACE FUNCTION public.quitar_contrato(
  p_chave          uuid,
  p_emprestimo_id  uuid,
  p_forma          text,
  p_valor_esperado bigint,
  p_desconto       bigint DEFAULT 0,
  p_data           date DEFAULT NULL,
  p_isentar_multa  boolean DEFAULT false,
  p_isentar_juros  boolean DEFAULT false,
  p_observacao     text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner    uuid := interno.usuario();
  v_rep      jsonb;
  v_e        public.emprestimos;
  v_data     date := coalesce(p_data, public.hoje_br());
  v_p        public.parcelas;
  v_enc      record;
  v_total    bigint := 0;
  v_saldos   bigint := 0;
  v_saldos_j bigint := 0;
  v_desconto bigint := coalesce(p_desconto, 0);
  v_restante bigint;
  v_restante_j bigint;
  v_desc_i   bigint;
  v_saldo_i  bigint;
  v_res      jsonb;
  v_pagos    jsonb := '[]'::jsonb;
  v_soma     bigint := 0;
BEGIN
  v_rep := interno.iniciar_operacao(v_owner, p_chave, 'quitar_contrato');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;

  SELECT * INTO v_e FROM public.emprestimos WHERE id = p_emprestimo_id AND owner_id = v_owner AND excluido_em IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM interno.erro('Contrato não encontrado.', 'NAO_ENCONTRADO');
  ELSIF v_e.status <> 'ATIVO' THEN
    PERFORM interno.erro('Este contrato não está ativo.', 'STATUS_INVALIDO');
  END IF;

  -- 1ª passada: total devido
  FOR v_p IN
    SELECT * FROM public.parcelas WHERE emprestimo_id = v_e.id AND status IN ('EM_ABERTO', 'PARCIAL') ORDER BY numero FOR UPDATE
  LOOP
    v_saldo_i := (v_p.valor_juros - v_p.pago_juros) + (v_p.valor_principal - v_p.pago_principal);
    SELECT * INTO v_enc FROM public.calcular_encargos(
      v_saldo_i, v_p.vencimento, v_p.encargos_desde, v_p.encargos_abatidos,
      v_e.multa_tipo, v_e.multa_valor, v_e.multa_percentual, v_e.juros_atraso_percentual, v_data);
    v_saldos := v_saldos + v_saldo_i;
    v_saldos_j := v_saldos_j + (v_p.valor_juros - v_p.pago_juros);
    v_total := v_total + v_saldo_i
      + CASE WHEN p_isentar_multa THEN 0 ELSE v_enc.multa END
      + CASE WHEN p_isentar_juros THEN 0 ELSE v_enc.juros END;
  END LOOP;

  IF v_saldos = 0 THEN
    PERFORM interno.erro('Não há parcelas em aberto neste contrato.', 'SEM_PARCELAS');
  END IF;
  IF v_desconto < 0 OR v_desconto > v_saldos THEN
    PERFORM interno.erro('Desconto inválido (máximo: o saldo das parcelas).');
  END IF;
  IF p_valor_esperado IS NULL OR p_valor_esperado <> v_total - v_desconto THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001',
      MESSAGE = 'O valor devido mudou. Confira o novo valor e tente de novo.',
      HINT = 'VALOR_DIVERGENTE', DETAIL = (v_total - v_desconto)::text;
  END IF;

  -- 2ª passada: paga cada parcela. O desconto abate primeiro os JUROS de todas as
  -- parcelas e só depois o principal (da última parcela para a primeira).
  v_restante_j := least(v_desconto, v_saldos_j);
  v_restante := v_desconto - v_restante_j;
  FOR v_p IN
    SELECT * FROM public.parcelas WHERE emprestimo_id = v_e.id AND status IN ('EM_ABERTO', 'PARCIAL') ORDER BY numero DESC
  LOOP
    v_saldo_i := least(v_restante_j, v_p.valor_juros - v_p.pago_juros);
    v_restante_j := v_restante_j - v_saldo_i;
    v_desc_i := v_saldo_i + least(v_restante, v_p.valor_principal - v_p.pago_principal);
    v_restante := v_restante - (v_desc_i - v_saldo_i);
    v_res := interno.aplicar_pagamento(v_owner, v_p.id, 'QUITACAO', p_forma, NULL, v_data,
      coalesce(p_isentar_multa, false), coalesce(p_isentar_juros, false), p_observacao, v_desc_i);
    v_pagos := v_pagos || jsonb_build_array(v_res);
    v_soma := v_soma + (v_res ->> 'valor')::bigint;
  END LOOP;

  PERFORM interno.atualizar_quitacao(v_e.id);
  RETURN interno.concluir_operacao(v_owner, p_chave,
    jsonb_build_object('emprestimo_id', v_e.id, 'valor', v_soma, 'desconto', v_desconto, 'pagamentos', v_pagos, 'contrato_quitado', true));
END $$;

-- Desfaz um pagamento: a parcela volta exatamente ao estado anterior e o caixa recebe uma saída de estorno.
-- Só o pagamento mais recente (não estornado) de cada parcela pode ser estornado.
CREATE OR REPLACE FUNCTION public.estornar_pagamento(p_chave uuid, p_pagamento_id uuid, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner  uuid := interno.usuario();
  v_rep    jsonb;
  v_pg     public.pagamentos;
  v_e      public.emprestimos;
  v_ant    public.parcelas;
  v_nome   text;
BEGIN
  v_rep := interno.iniciar_operacao(v_owner, p_chave, 'estornar_pagamento');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;

  SELECT * INTO v_pg FROM public.pagamentos WHERE id = p_pagamento_id AND owner_id = v_owner;
  IF NOT FOUND THEN
    PERFORM interno.erro('Pagamento não encontrado.', 'NAO_ENCONTRADO');
  END IF;
  SELECT * INTO v_e FROM public.emprestimos WHERE id = v_pg.emprestimo_id FOR UPDATE;
  PERFORM 1 FROM public.parcelas WHERE id = v_pg.parcela_id FOR UPDATE;
  SELECT * INTO v_pg FROM public.pagamentos WHERE id = p_pagamento_id FOR UPDATE;

  IF v_pg.estornado_em IS NOT NULL THEN
    PERFORM interno.erro('Este pagamento já foi estornado.', 'JA_ESTORNADO');
  ELSIF v_e.status NOT IN ('ATIVO', 'QUITADO') OR v_e.excluido_em IS NOT NULL THEN
    PERFORM interno.erro('Não é possível estornar: o contrato foi renegociado, baixado ou excluído.', 'STATUS_INVALIDO');
  ELSIF EXISTS (
    SELECT 1 FROM public.pagamentos
    WHERE parcela_id = v_pg.parcela_id AND estornado_em IS NULL AND criado_em > v_pg.criado_em
  ) THEN
    PERFORM interno.erro('Estorne primeiro os pagamentos mais recentes desta parcela.', 'NAO_E_O_ULTIMO');
  END IF;
  IF coalesce(length(btrim(p_motivo)), 0) < 3 THEN
    PERFORM interno.erro('Informe o motivo do estorno.');
  END IF;

  v_ant := jsonb_populate_record(NULL::public.parcelas, v_pg.estado_anterior);
  UPDATE public.parcelas SET
    vencimento = v_ant.vencimento,
    rolagens = v_ant.rolagens,
    pago_principal = v_ant.pago_principal,
    pago_juros = v_ant.pago_juros,
    desconto = v_ant.desconto,
    encargos_desde = v_ant.encargos_desde,
    encargos_abatidos = v_ant.encargos_abatidos,
    multa_paga_total = v_ant.multa_paga_total,
    juros_atraso_pago_total = v_ant.juros_atraso_pago_total,
    juros_rolagem_pago_total = v_ant.juros_rolagem_pago_total,
    multa_isenta_total = v_ant.multa_isenta_total,
    juros_isento_total = v_ant.juros_isento_total,
    status = v_ant.status,
    quitada_em = v_ant.quitada_em
  WHERE id = v_pg.parcela_id;

  UPDATE public.pagamentos SET estornado_em = now(), estorno_motivo = btrim(p_motivo) WHERE id = v_pg.id;

  IF v_e.status = 'QUITADO' THEN
    UPDATE public.emprestimos SET status = 'ATIVO', encerrado_em = NULL WHERE id = v_e.id;
  END IF;

  SELECT nome INTO v_nome FROM public.clientes WHERE id = v_e.cliente_id;
  PERFORM interno.lancar(v_owner, 'SAIDA', 'ESTORNO_PAGAMENTO', v_pg.valor, public.hoje_br(),
    format('Estorno do recibo nº %s — contrato nº %s — %s', v_pg.recibo, v_e.numero, v_nome),
    v_pg.forma, v_e.cliente_id, v_e.id, v_pg.id);

  RETURN interno.concluir_operacao(v_owner, p_chave, jsonb_build_object('pagamento_id', v_pg.id, 'valor', v_pg.valor));
END $$;

-- -----------------------------------------------------------------------------
-- 5. Acordos (renegociação)
-- -----------------------------------------------------------------------------

-- Substitui um ou mais contratos ativos do mesmo cliente por um contrato de acordo.
-- p_valor_total inclui a entrada; as parcelas somam p_valor_total − p_entrada.
CREATE OR REPLACE FUNCTION public.criar_acordo(
  p_chave                uuid,
  p_emprestimo_ids       uuid[],
  p_valor_total          bigint,
  p_entrada              bigint,
  p_quantidade_parcelas  integer,
  p_periodicidade        text,
  p_primeiro_vencimento  date,
  p_forma_entrada        text DEFAULT 'PIX',
  p_data                 date DEFAULT NULL,
  p_multa_tipo           text DEFAULT NULL,
  p_multa_valor          bigint DEFAULT NULL,
  p_multa_percentual     numeric DEFAULT NULL,
  p_juros_atraso         numeric DEFAULT NULL,
  p_observacoes          text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner      uuid := interno.usuario();
  v_rep        jsonb;
  v_data       date := coalesce(p_data, public.hoje_br());
  v_cfg        public.configuracoes;
  v_e          public.emprestimos;
  v_p          public.parcelas;
  v_enc        record;
  v_cliente    uuid;
  v_nome       text;
  v_divida     bigint := 0;
  v_capital    bigint := 0;
  v_saldo_emp  bigint;
  v_enc_emp    bigint;
  v_financiado bigint;
  v_principal  bigint;
  v_juros      bigint;
  v_taxa       numeric;
  v_numero     bigint;
  v_id         uuid;
  v_qtd        integer;
  v_multa_t    text;
  v_juros_at   numeric;
  v_origens    jsonb := '[]'::jsonb;
BEGIN
  v_rep := interno.iniciar_operacao(v_owner, p_chave, 'criar_acordo');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;

  v_qtd := coalesce(array_length(p_emprestimo_ids, 1), 0);
  IF v_qtd = 0 THEN
    PERFORM interno.erro('Escolha ao menos um contrato para o acordo.');
  END IF;
  IF (SELECT count(DISTINCT x) FROM unnest(p_emprestimo_ids) x) <> v_qtd THEN
    PERFORM interno.erro('Contrato repetido na lista do acordo.');
  END IF;
  PERFORM interno.validar_data(v_data);
  IF p_entrada IS NULL OR p_entrada < 0 OR p_valor_total IS NULL OR p_entrada >= p_valor_total THEN
    PERFORM interno.erro('O valor do acordo precisa ser maior que a entrada.');
  END IF;
  IF p_quantidade_parcelas IS NULL OR p_quantidade_parcelas NOT BETWEEN 1 AND 360 THEN
    PERFORM interno.erro('Quantidade de parcelas inválida (1 a 360).');
  END IF;
  IF p_periodicidade IS NULL OR p_periodicidade NOT IN ('DIARIO', 'SEMANAL', 'QUINZENAL', 'MENSAL') THEN
    PERFORM interno.erro('Periodicidade inválida.');
  END IF;
  IF p_primeiro_vencimento IS NULL OR p_primeiro_vencimento < v_data THEN
    PERFORM interno.erro('O primeiro vencimento não pode ser antes da data do acordo.');
  END IF;
  IF p_entrada > 0 THEN
    PERFORM interno.validar_forma(p_forma_entrada);
  END IF;

  -- Trava os contratos em ordem fixa e calcula a dívida atualizada de cada um.
  FOR v_e IN
    SELECT * FROM public.emprestimos
    WHERE id = ANY (p_emprestimo_ids) AND owner_id = v_owner AND excluido_em IS NULL
    ORDER BY id FOR UPDATE
  LOOP
    IF v_e.status <> 'ATIVO' THEN
      PERFORM interno.erro(format('O contrato nº %s não está ativo.', v_e.numero), 'STATUS_INVALIDO');
    END IF;
    IF v_cliente IS NULL THEN
      v_cliente := v_e.cliente_id;
    ELSIF v_cliente <> v_e.cliente_id THEN
      PERFORM interno.erro('Todos os contratos do acordo precisam ser do mesmo cliente.');
    END IF;
    v_saldo_emp := 0;
    v_enc_emp := 0;
    FOR v_p IN SELECT * FROM public.parcelas WHERE emprestimo_id = v_e.id AND status IN ('EM_ABERTO', 'PARCIAL') FOR UPDATE LOOP
      SELECT * INTO v_enc FROM public.calcular_encargos(
        (v_p.valor_juros - v_p.pago_juros) + (v_p.valor_principal - v_p.pago_principal),
        v_p.vencimento, v_p.encargos_desde, v_p.encargos_abatidos,
        v_e.multa_tipo, v_e.multa_valor, v_e.multa_percentual, v_e.juros_atraso_percentual, v_data);
      v_saldo_emp := v_saldo_emp + (v_p.valor_juros - v_p.pago_juros) + (v_p.valor_principal - v_p.pago_principal);
      v_enc_emp := v_enc_emp + v_enc.multa + v_enc.juros;
      v_capital := v_capital + (v_p.valor_principal - v_p.pago_principal);
    END LOOP;
    v_divida := v_divida + v_saldo_emp + v_enc_emp;
    v_origens := v_origens || jsonb_build_array(jsonb_build_object('id', v_e.id, 'saldo', v_saldo_emp, 'encargos', v_enc_emp));
  END LOOP;

  IF jsonb_array_length(v_origens) <> v_qtd THEN
    PERFORM interno.erro('Contrato não encontrado.', 'NAO_ENCONTRADO');
  END IF;

  v_cfg := interno.configuracoes(v_owner);
  v_multa_t := coalesce(p_multa_tipo, v_cfg.multa_tipo_padrao);
  IF v_multa_t NOT IN ('VALOR', 'PERCENTUAL') THEN
    PERFORM interno.erro('Tipo de multa inválido.');
  END IF;

  -- O capital ainda na rua vira o principal do acordo; o restante é juros.
  v_financiado := p_valor_total - p_entrada;
  v_principal := least(v_capital, v_financiado);
  v_juros := v_financiado - v_principal;
  v_taxa := CASE WHEN v_principal > 0 THEN round(v_juros::numeric * 100 / v_principal, 4) ELSE 0 END;
  v_juros_at := coalesce(p_juros_atraso, v_cfg.juros_atraso_padrao, least(v_taxa, 1000));
  PERFORM interno.validar_taxa(v_juros_at, 'Taxa de juros de atraso');
  PERFORM interno.validar_taxa(coalesce(p_multa_percentual, v_cfg.multa_percentual_padrao), 'Multa percentual');

  v_numero := interno.proximo_numero(v_owner, 'emprestimo');
  INSERT INTO public.emprestimos (
    owner_id, numero, cliente_id, tipo, status, data_emprestimo,
    valor_principal, taxa_juros, valor_juros, valor_total, quantidade_parcelas, periodicidade, primeiro_vencimento,
    forma_liberacao, multa_tipo, multa_valor, multa_percentual, juros_atraso_percentual, observacoes,
    divida_original, entrada)
  VALUES (
    v_owner, v_numero, v_cliente, 'ACORDO', 'ATIVO', v_data,
    v_principal, least(v_taxa, 1000), v_juros, v_financiado, p_quantidade_parcelas, p_periodicidade, p_primeiro_vencimento,
    NULL, v_multa_t, coalesce(p_multa_valor, v_cfg.multa_valor_padrao), coalesce(p_multa_percentual, v_cfg.multa_percentual_padrao),
    v_juros_at, nullif(btrim(p_observacoes), ''), v_divida, p_entrada)
  RETURNING id INTO v_id;

  PERFORM interno.gerar_parcelas(v_owner, v_id, v_principal, v_financiado, p_quantidade_parcelas, p_periodicidade, p_primeiro_vencimento);

  INSERT INTO public.acordo_origens (owner_id, acordo_id, emprestimo_id, saldo_na_data, encargos_na_data)
  SELECT v_owner, v_id, (o ->> 'id')::uuid, (o ->> 'saldo')::bigint, (o ->> 'encargos')::bigint
  FROM jsonb_array_elements(v_origens) o;

  UPDATE public.emprestimos
  SET status = 'RENEGOCIADO', renegociado_em = v_data, renegociado_para = v_id, encerrado_em = v_data
  WHERE id = ANY (p_emprestimo_ids);
  UPDATE public.parcelas SET status = 'CANCELADA'
  WHERE emprestimo_id = ANY (p_emprestimo_ids) AND status IN ('EM_ABERTO', 'PARCIAL');

  SELECT nome INTO v_nome FROM public.clientes WHERE id = v_cliente;
  PERFORM interno.lancar(v_owner, 'ENTRADA', 'ENTRADA_ACORDO', p_entrada, v_data,
    format('Entrada do acordo nº %s — %s', v_numero, v_nome), p_forma_entrada, v_cliente, v_id);

  RETURN interno.concluir_operacao(v_owner, p_chave,
    jsonb_build_object('emprestimo_id', v_id, 'numero', v_numero, 'divida_original', v_divida));
END $$;

-- -----------------------------------------------------------------------------
-- 6. Caixa (lançamentos manuais)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.lancar_caixa(
  p_chave     uuid,
  p_tipo      text,
  p_categoria text,
  p_valor     bigint,
  p_descricao text,
  p_data      date DEFAULT NULL,
  p_forma     text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner uuid := interno.usuario();
  v_rep   jsonb;
  v_data  date := coalesce(p_data, public.hoje_br());
  v_id    uuid;
BEGIN
  v_rep := interno.iniciar_operacao(v_owner, p_chave, 'lancar_caixa');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;
  IF NOT ((p_tipo = 'ENTRADA' AND p_categoria IN ('APORTE', 'OUTROS'))
       OR (p_tipo = 'SAIDA' AND p_categoria IN ('RETIRADA', 'DESPESA', 'OUTROS'))) THEN
    PERFORM interno.erro('Tipo ou categoria de lançamento inválidos.');
  END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN
    PERFORM interno.erro('Informe um valor maior que zero.');
  END IF;
  IF coalesce(length(btrim(p_descricao)), 0) < 2 THEN
    PERFORM interno.erro('Informe uma descrição.');
  END IF;
  PERFORM interno.validar_data(v_data);
  INSERT INTO public.lancamentos_caixa (owner_id, tipo, categoria, valor, data, descricao, forma, automatico)
  VALUES (v_owner, p_tipo, p_categoria, p_valor, v_data, btrim(p_descricao), p_forma, false)
  RETURNING id INTO v_id;
  RETURN interno.concluir_operacao(v_owner, p_chave, jsonb_build_object('lancamento_id', v_id));
END $$;

CREATE OR REPLACE FUNCTION public.excluir_lancamento(p_lancamento_id uuid, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner uuid := interno.usuario();
  v_l     public.lancamentos_caixa;
BEGIN
  PERFORM set_config('alfajuros.operacao', 'excluir_lancamento', true);
  SELECT * INTO v_l FROM public.lancamentos_caixa WHERE id = p_lancamento_id AND owner_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM interno.erro('Lançamento não encontrado.', 'NAO_ENCONTRADO');
  ELSIF v_l.excluido_em IS NOT NULL THEN
    RETURN jsonb_build_object('lancamento_id', v_l.id, 'repetida', true);
  ELSIF v_l.automatico THEN
    PERFORM interno.erro('Este lançamento foi gerado por uma operação. Desfaça a operação (ex.: estorne o pagamento).', 'AUTOMATICO');
  END IF;
  IF coalesce(length(btrim(p_motivo)), 0) < 3 THEN
    PERFORM interno.erro('Informe o motivo da exclusão.');
  END IF;
  UPDATE public.lancamentos_caixa SET excluido_em = now(), excluido_motivo = btrim(p_motivo) WHERE id = v_l.id;
  RETURN jsonb_build_object('lancamento_id', v_l.id);
END $$;

-- -----------------------------------------------------------------------------
-- 7. Brique
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.criar_produto_brique(
  p_chave            uuid,
  p_nome             text,
  p_quantidade       integer,
  p_custo_unitario   bigint,
  p_forma            text DEFAULT 'PIX',
  p_categoria        text DEFAULT '',
  p_frete            bigint DEFAULT 0,
  p_outras_despesas  bigint DEFAULT 0,
  p_preco_venda_alvo bigint DEFAULT 0,
  p_data_compra      date DEFAULT NULL,
  p_fornecedor       text DEFAULT NULL,
  p_observacoes      text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner  uuid := interno.usuario();
  v_rep    jsonb;
  v_data   date := coalesce(p_data_compra, public.hoje_br());
  v_codigo bigint;
  v_total  bigint;
  v_id     uuid;
BEGIN
  v_rep := interno.iniciar_operacao(v_owner, p_chave, 'criar_produto_brique');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;
  IF coalesce(length(btrim(p_nome)), 0) < 1 THEN
    PERFORM interno.erro('Informe o nome do produto.');
  END IF;
  IF p_quantidade IS NULL OR p_quantidade <= 0 THEN
    PERFORM interno.erro('Quantidade inválida.');
  END IF;
  IF p_custo_unitario IS NULL OR p_custo_unitario < 0 OR coalesce(p_frete, 0) < 0 OR coalesce(p_outras_despesas, 0) < 0
     OR coalesce(p_preco_venda_alvo, 0) < 0 THEN
    PERFORM interno.erro('Valores não podem ser negativos.');
  END IF;
  PERFORM interno.validar_data(v_data);
  v_total := p_custo_unitario * p_quantidade + coalesce(p_frete, 0) + coalesce(p_outras_despesas, 0);
  IF v_total > 0 THEN
    PERFORM interno.validar_forma(p_forma);
  END IF;
  v_codigo := interno.proximo_numero(v_owner, 'brique_produto');
  INSERT INTO public.brique_produtos (
    owner_id, codigo, nome, categoria, quantidade, estoque, data_compra, custo_unitario, frete, outras_despesas,
    custo_total, preco_venda_alvo, fornecedor, observacoes)
  VALUES (
    v_owner, v_codigo, btrim(p_nome), coalesce(btrim(p_categoria), ''), p_quantidade, p_quantidade, v_data, p_custo_unitario,
    coalesce(p_frete, 0), coalesce(p_outras_despesas, 0), v_total, coalesce(p_preco_venda_alvo, 0),
    nullif(btrim(p_fornecedor), ''), nullif(btrim(p_observacoes), ''))
  RETURNING id INTO v_id;
  PERFORM interno.lancar(v_owner, 'SAIDA', 'COMPRA_BRIQUE', v_total, v_data,
    format('Brique — compra: %s (%s unid.)', btrim(p_nome), p_quantidade), p_forma, p_produto_id => v_id);
  RETURN interno.concluir_operacao(v_owner, p_chave, jsonb_build_object('produto_id', v_id, 'codigo', v_codigo));
END $$;

CREATE OR REPLACE FUNCTION public.vender_brique(
  p_chave                uuid,
  p_produto_id           uuid,
  p_quantidade           integer,
  p_preco_unitario       bigint,
  p_tipo_pagamento       text,
  p_forma                text,
  p_cliente_id           uuid DEFAULT NULL,
  p_cliente_nome         text DEFAULT NULL,
  p_cliente_telefone     text DEFAULT NULL,
  p_data                 date DEFAULT NULL,
  p_desconto             bigint DEFAULT 0,
  p_frete_vendedor       bigint DEFAULT 0,
  p_outras_despesas      bigint DEFAULT 0,
  p_entrada              bigint DEFAULT 0,
  p_taxa_juros           numeric DEFAULT 0,
  p_quantidade_parcelas  integer DEFAULT 0,
  p_periodicidade        text DEFAULT NULL,
  p_primeiro_vencimento  date DEFAULT NULL,
  p_observacoes          text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner      uuid := interno.usuario();
  v_rep        jsonb;
  v_data       date := coalesce(p_data, public.hoje_br());
  v_prod       public.brique_produtos;
  v_nome       text;
  v_tel        text;
  v_bruto      bigint;
  v_financiado bigint := 0;
  v_juros      bigint := 0;
  v_total      bigint;
  v_custo      bigint;
  v_id         uuid;
  v_base       bigint;
  v_valor      bigint;
  i            integer;
BEGIN
  v_rep := interno.iniciar_operacao(v_owner, p_chave, 'vender_brique');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;

  SELECT * INTO v_prod FROM public.brique_produtos WHERE id = p_produto_id AND owner_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM interno.erro('Produto não encontrado.', 'NAO_ENCONTRADO');
  ELSIF v_prod.status = 'CANCELADO' THEN
    PERFORM interno.erro('Este produto está cancelado.', 'STATUS_INVALIDO');
  ELSIF p_quantidade IS NULL OR p_quantidade <= 0 OR p_quantidade > v_prod.estoque THEN
    PERFORM interno.erro(format('Quantidade indisponível (estoque: %s).', v_prod.estoque), 'SEM_ESTOQUE');
  END IF;
  IF p_preco_unitario IS NULL OR p_preco_unitario < 0 OR coalesce(p_desconto, 0) < 0
     OR coalesce(p_frete_vendedor, 0) < 0 OR coalesce(p_outras_despesas, 0) < 0 OR coalesce(p_entrada, 0) < 0 THEN
    PERFORM interno.erro('Valores não podem ser negativos.');
  END IF;
  PERFORM interno.validar_data(v_data);
  PERFORM interno.validar_forma(p_forma);

  IF p_cliente_id IS NOT NULL THEN
    SELECT nome, coalesce(whatsapp, telefone) INTO v_nome, v_tel FROM public.clientes WHERE id = p_cliente_id AND owner_id = v_owner;
    IF NOT FOUND THEN
      PERFORM interno.erro('Cliente não encontrado.', 'NAO_ENCONTRADO');
    END IF;
  ELSE
    v_nome := nullif(btrim(p_cliente_nome), '');
    v_tel := nullif(btrim(p_cliente_telefone), '');
    IF v_nome IS NULL THEN
      PERFORM interno.erro('Informe o comprador.');
    END IF;
  END IF;

  v_bruto := p_quantidade * p_preco_unitario - coalesce(p_desconto, 0);
  IF v_bruto < 0 THEN
    PERFORM interno.erro('O desconto é maior que o valor da venda.');
  END IF;

  IF p_tipo_pagamento = 'A_VISTA' THEN
    v_total := v_bruto;
  ELSIF p_tipo_pagamento = 'PARCELADO' THEN
    IF coalesce(p_entrada, 0) >= v_bruto THEN
      PERFORM interno.erro('A entrada precisa ser menor que o valor da venda.');
    END IF;
    IF p_quantidade_parcelas IS NULL OR p_quantidade_parcelas NOT BETWEEN 1 AND 120 THEN
      PERFORM interno.erro('Quantidade de parcelas inválida (1 a 120).');
    END IF;
    IF p_periodicidade IS NULL OR p_periodicidade NOT IN ('DIARIO', 'SEMANAL', 'QUINZENAL', 'MENSAL') THEN
      PERFORM interno.erro('Periodicidade inválida.');
    END IF;
    IF p_primeiro_vencimento IS NULL OR p_primeiro_vencimento < v_data THEN
      PERFORM interno.erro('O primeiro vencimento não pode ser antes da venda.');
    END IF;
    PERFORM interno.validar_taxa(coalesce(p_taxa_juros, 0), 'Taxa de juros');
    v_financiado := v_bruto - coalesce(p_entrada, 0);
    v_juros := public.aplicar_taxa(v_financiado, coalesce(p_taxa_juros, 0));
    v_total := v_bruto + v_juros;
  ELSE
    PERFORM interno.erro('Tipo de pagamento inválido.');
  END IF;

  v_custo := round(v_prod.custo_total::numeric * p_quantidade / v_prod.quantidade)::bigint;

  INSERT INTO public.brique_vendas (
    owner_id, produto_id, cliente_id, cliente_nome, cliente_telefone, quantidade, data_venda, preco_unitario,
    desconto, frete_vendedor, outras_despesas, tipo_pagamento, forma, entrada, taxa_juros, quantidade_parcelas,
    periodicidade, valor_total, custo_proporcional, observacoes)
  VALUES (
    v_owner, p_produto_id, p_cliente_id, v_nome, v_tel, p_quantidade, v_data, p_preco_unitario,
    coalesce(p_desconto, 0), coalesce(p_frete_vendedor, 0), coalesce(p_outras_despesas, 0), p_tipo_pagamento, p_forma,
    CASE WHEN p_tipo_pagamento = 'PARCELADO' THEN coalesce(p_entrada, 0) ELSE 0 END,
    CASE WHEN p_tipo_pagamento = 'PARCELADO' THEN coalesce(p_taxa_juros, 0) ELSE 0 END,
    CASE WHEN p_tipo_pagamento = 'PARCELADO' THEN p_quantidade_parcelas ELSE 0 END,
    CASE WHEN p_tipo_pagamento = 'PARCELADO' THEN p_periodicidade END,
    v_total, v_custo, nullif(btrim(p_observacoes), ''))
  RETURNING id INTO v_id;

  IF p_tipo_pagamento = 'PARCELADO' THEN
    v_base := (v_financiado + v_juros) / p_quantidade_parcelas;
    FOR i IN 1..p_quantidade_parcelas LOOP
      v_valor := CASE WHEN i < p_quantidade_parcelas THEN v_base ELSE (v_financiado + v_juros) - v_base * (p_quantidade_parcelas - 1) END;
      INSERT INTO public.brique_parcelas (owner_id, venda_id, numero, vencimento, valor)
      VALUES (v_owner, v_id, i, public.vencimento_parcela(p_primeiro_vencimento, i - 1, p_periodicidade), v_valor);
    END LOOP;
    PERFORM interno.lancar(v_owner, 'ENTRADA', 'VENDA_BRIQUE', coalesce(p_entrada, 0), v_data,
      format('Brique — entrada da venda parcelada: %s (%s unid.) — %s', v_prod.nome, p_quantidade, v_nome),
      p_forma, p_cliente_id, p_produto_id => p_produto_id, p_venda_id => v_id);
  ELSE
    PERFORM interno.lancar(v_owner, 'ENTRADA', 'VENDA_BRIQUE', v_total, v_data,
      format('Brique — venda à vista: %s (%s unid.) — %s', v_prod.nome, p_quantidade, v_nome),
      p_forma, p_cliente_id, p_produto_id => p_produto_id, p_venda_id => v_id);
  END IF;

  UPDATE public.brique_produtos SET
    estoque = estoque - p_quantidade,
    status = CASE WHEN estoque - p_quantidade = 0 THEN 'VENDIDO' ELSE 'PARCIALMENTE_VENDIDO' END
  WHERE id = p_produto_id;

  RETURN interno.concluir_operacao(v_owner, p_chave, jsonb_build_object('venda_id', v_id, 'valor_total', v_total));
END $$;

CREATE OR REPLACE FUNCTION public.receber_brique(
  p_chave      uuid,
  p_parcela_id uuid,
  p_valor      bigint,
  p_forma      text,
  p_data       date DEFAULT NULL,
  p_observacao text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner uuid := interno.usuario();
  v_rep   jsonb;
  v_data  date := coalesce(p_data, public.hoje_br());
  v_p     public.brique_parcelas;
  v_v     public.brique_vendas;
  v_id    uuid;
  v_pago  bigint;
BEGIN
  v_rep := interno.iniciar_operacao(v_owner, p_chave, 'receber_brique');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;
  SELECT * INTO v_p FROM public.brique_parcelas WHERE id = p_parcela_id AND owner_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM interno.erro('Parcela não encontrada.', 'NAO_ENCONTRADO');
  ELSIF v_p.status IN ('PAGA', 'CANCELADA') THEN
    PERFORM interno.erro('Esta parcela não está em aberto.', 'STATUS_INVALIDO');
  END IF;
  SELECT * INTO v_v FROM public.brique_vendas WHERE id = v_p.venda_id;
  IF v_v.status <> 'CONCLUIDA' THEN
    PERFORM interno.erro('Esta venda foi cancelada.', 'STATUS_INVALIDO');
  END IF;
  IF p_valor IS NULL OR p_valor <= 0 OR p_valor > v_p.valor - v_p.pago THEN
    PERFORM interno.erro(format('Valor inválido (em aberto: %s centavos).', v_p.valor - v_p.pago), 'VALOR_ACIMA');
  END IF;
  PERFORM interno.validar_data(v_data, v_v.data_venda);
  PERFORM interno.validar_forma(p_forma);

  INSERT INTO public.brique_recebimentos (owner_id, parcela_id, valor, data, forma, observacao)
  VALUES (v_owner, v_p.id, p_valor, v_data, p_forma, nullif(btrim(p_observacao), ''))
  RETURNING id INTO v_id;
  v_pago := v_p.pago + p_valor;
  UPDATE public.brique_parcelas SET
    pago = v_pago,
    status = CASE WHEN v_pago = valor THEN 'PAGA' ELSE 'PARCIAL' END,
    quitada_em = CASE WHEN v_pago = valor THEN v_data END
  WHERE id = v_p.id;
  PERFORM interno.lancar(v_owner, 'ENTRADA', 'RECEBIMENTO_BRIQUE', p_valor, v_data,
    format('Brique — parcela %s — %s', v_p.numero, v_v.cliente_nome), p_forma, v_v.cliente_id,
    p_venda_id => v_v.id, p_recebimento_id => v_id);
  RETURN interno.concluir_operacao(v_owner, p_chave, jsonb_build_object('recebimento_id', v_id, 'parcela_quitada', v_pago = v_p.valor));
END $$;

-- -----------------------------------------------------------------------------
-- 8. Permissões de execução
-- -----------------------------------------------------------------------------

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA interno FROM PUBLIC;

DO $$
DECLARE
  f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS assinatura, p.proname
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f.assinatura);
    IF f.proname IN (
      'hoje_br', 'aplicar_taxa', 'vencimento_parcela', 'calcular_encargos',
      'criar_emprestimo', 'aprovar_emprestimo', 'rejeitar_emprestimo', 'baixar_perda', 'excluir_emprestimo',
      'registrar_pagamento', 'quitar_contrato', 'estornar_pagamento', 'criar_acordo',
      'lancar_caixa', 'excluir_lancamento', 'criar_produto_brique', 'vender_brique', 'receber_brique')
    THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.assinatura);
    ELSE
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', f.assinatura);
    END IF;
  END LOOP;
END $$;
