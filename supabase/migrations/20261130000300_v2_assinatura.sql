-- =============================================================================
-- AlfaJuros v2 — assinatura (Cakto) e controle de acesso.
--
--  * public.situacao_acesso(): o app pergunta ao SERVIDOR se a conta tem acesso
--    (teste grátis, assinatura ativa, vitalícia...). Nada disso fica no navegador.
--  * Sem acesso, a conta vira SOMENTE LEITURA: as RPCs e as gravações diretas
--    recusam; os dados continuam visíveis (e exportáveis) pelo dono.
--  * public.processar_evento_cakto(): chamada só pela Edge Function do webhook
--    (service_role). Idempotente: o mesmo evento nunca é aplicado duas vezes.
--    Compra feita antes de criar a conta fica guardada e é aplicada no cadastro.
-- Idempotente: pode ser executada de novo sem erro.
-- =============================================================================

SET check_function_bodies = off;

-- -----------------------------------------------------------------------------
-- 1. Planos da Cakto (códigos de produto/oferta/checkout que identificam cada plano)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS interno.planos_cakto (
  plano    text PRIMARY KEY CHECK (plano IN ('MENSAL', 'ANUAL', 'VITALICIO')),
  codigos  text[] NOT NULL,
  palavras text[] NOT NULL,
  duracao  interval
);

INSERT INTO interno.planos_cakto (plano, codigos, palavras, duracao) VALUES
  ('MENSAL',    ARRAY['m2xgmyr', '1132544'], ARRAY['mensal', 'monthly'], interval '1 month'),
  ('ANUAL',     ARRAY['fvrdvxb', '1132529'], ARRAY['anual', 'annual', 'yearly'], interval '1 year'),
  ('VITALICIO', ARRAY['t6dv94b', '1132551'], ARRAY['vitalicio', 'vitalício', 'lifetime'], NULL)
ON CONFLICT (plano) DO UPDATE SET codigos = EXCLUDED.codigos, palavras = EXCLUDED.palavras, duracao = EXCLUDED.duracao;

ALTER TABLE public.eventos_webhook ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.eventos_webhook ADD COLUMN IF NOT EXISTS resultado text;
CREATE INDEX IF NOT EXISTS eventos_webhook_pendentes ON public.eventos_webhook (lower(email)) WHERE processado_em IS NULL;

-- -----------------------------------------------------------------------------
-- 2. Situação de acesso
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION interno.situacao_acesso(p_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  a       public.assinaturas;
  v_fim   timestamptz;
  v_tem   boolean;
  v_motivo text;
BEGIN
  SELECT * INTO a FROM public.assinaturas WHERE owner_id = p_owner;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('tem_acesso', false, 'motivo', 'SEM_ASSINATURA');
  END IF;

  IF a.status = 'TESTE' THEN
    v_fim := a.teste_termina_em;
    v_tem := v_fim > now();
    v_motivo := CASE WHEN v_tem THEN 'TESTE' ELSE 'TESTE_EXPIRADO' END;
  ELSIF a.status IN ('ATIVA', 'ATRASADA') AND a.plano = 'VITALICIO' THEN
    v_fim := NULL;
    v_tem := true;
    v_motivo := 'VITALICIA';
  ELSIF a.status IN ('ATIVA', 'ATRASADA', 'PENDENTE') THEN
    v_fim := a.periodo_termina_em;
    v_tem := v_fim IS NOT NULL AND v_fim > now();
    v_motivo := CASE
      WHEN NOT v_tem THEN 'EXPIRADA'
      WHEN a.status = 'ATRASADA' THEN 'PAGAMENTO_ATRASADO'
      WHEN a.cancelar_no_fim THEN 'CANCELADA_NO_FIM'
      ELSE 'ATIVA'
    END;
  ELSE
    -- CANCELADA (reembolso/estorno) ou EXPIRADA: acesso até o fim do período já pago, se houver.
    v_fim := a.periodo_termina_em;
    v_tem := v_fim IS NOT NULL AND v_fim > now();
    v_motivo := CASE WHEN v_tem THEN 'CANCELADA_NO_FIM' ELSE a.status END;
  END IF;

  RETURN jsonb_build_object(
    'tem_acesso', v_tem,
    'motivo', v_motivo,
    'status', a.status,
    'plano', a.plano,
    'termina_em', v_fim,
    'agora', now());
END $$;

CREATE OR REPLACE FUNCTION interno.tem_acesso(p_owner uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$ SELECT coalesce((interno.situacao_acesso(p_owner) ->> 'tem_acesso')::boolean, false) $$;

-- Chamada pelo app (tela de assinatura, aviso de teste, bloqueio).
CREATE OR REPLACE FUNCTION public.situacao_acesso()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v uuid := auth.uid();
BEGIN
  IF v IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Sua sessão expirou. Entre novamente.', HINT = 'SEM_SESSAO';
  END IF;
  RETURN interno.situacao_acesso(v);
END $$;

-- Toda RPC de operação chama interno.usuario(): a partir daqui ela também exige acesso ativo.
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
  IF NOT interno.tem_acesso(v) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001',
      MESSAGE = 'Seu acesso está bloqueado. Assine um plano para voltar a registrar operações.',
      HINT = 'SEM_ACESSO';
  END IF;
  RETURN v;
END $$;

-- Gravações diretas (clientes, modelos e registros de cobrança) também exigem acesso.
-- Política RESTRICTIVE: soma-se à política "dono" (as duas precisam passar).
GRANT USAGE ON SCHEMA interno TO authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA interno FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION interno.tem_acesso(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION interno.situacao_acesso(uuid) TO authenticated;

DO $$
DECLARE
  t text;
  op text;
BEGIN
  FOREACH t IN ARRAY ARRAY['clientes', 'cobranca_modelos', 'cobranca_registros'] LOOP
    FOREACH op IN ARRAY ARRAY['INSERT', 'UPDATE', 'DELETE'] LOOP
      EXECUTE format('DROP POLICY IF EXISTS acesso_%s ON public.%I', lower(op), t);
      IF op = 'INSERT' THEN
        EXECUTE format('CREATE POLICY acesso_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (interno.tem_acesso((SELECT auth.uid())))', t);
      ELSE
        EXECUTE format('CREATE POLICY acesso_%s ON public.%I AS RESTRICTIVE FOR %s TO authenticated USING (interno.tem_acesso((SELECT auth.uid())))', lower(op), t, op);
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 3. Eventos da Cakto
-- -----------------------------------------------------------------------------

-- Qual plano a compra representa (por código de produto/oferta/checkout; nome como reserva).
CREATE OR REPLACE FUNCTION interno.plano_do_evento(p_dados jsonb)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v_codigos text;
  v_nomes   text;
  v_plano   text;
BEGIN
  v_codigos := lower(concat_ws(' ',
    p_dados #>> '{product,id}', p_dados #>> '{product,short_id}', p_dados #>> '{offer,id}',
    p_dados #>> '{offer,code}', p_dados ->> 'checkoutUrl', p_dados ->> 'checkout_url', p_dados ->> 'productId', p_dados ->> 'offerId'));
  v_nomes := lower(concat_ws(' ', p_dados #>> '{product,name}', p_dados #>> '{offer,name}', p_dados ->> 'product_name'));

  -- Vitalício primeiro: o nome dele também pode conter "mensal"/"anual" em descrições.
  SELECT plano INTO v_plano FROM interno.planos_cakto
  WHERE EXISTS (SELECT 1 FROM unnest(codigos) c WHERE v_codigos LIKE '%' || c || '%')
  ORDER BY CASE plano WHEN 'VITALICIO' THEN 1 WHEN 'ANUAL' THEN 2 ELSE 3 END
  LIMIT 1;
  IF v_plano IS NULL THEN
    SELECT plano INTO v_plano FROM interno.planos_cakto
    WHERE EXISTS (SELECT 1 FROM unnest(palavras) p WHERE v_nomes LIKE '%' || p || '%')
    ORDER BY CASE plano WHEN 'VITALICIO' THEN 1 WHEN 'ANUAL' THEN 2 ELSE 3 END
    LIMIT 1;
  END IF;
  RETURN v_plano;
END $$;

-- Aplica um evento já identificado a uma conta. Retorna a descrição do que foi feito.
CREATE OR REPLACE FUNCTION interno.aplicar_evento_cakto(p_evento_id uuid, p_owner uuid)
RETURNS text
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  ev        public.eventos_webhook;
  v_dados   jsonb;
  v_tipo    text;
  v_status  text;
  v_plano   text;
  v_duracao interval;
  v_atual   public.assinaturas;
  v_base    timestamptz;
  v_res     text;
BEGIN
  SELECT * INTO ev FROM public.eventos_webhook WHERE id = p_evento_id FOR UPDATE;
  IF ev.processado_em IS NOT NULL THEN
    RETURN coalesce(ev.resultado, 'JA_PROCESSADO');
  END IF;

  v_dados := CASE WHEN jsonb_typeof(ev.payload -> 'data') = 'array' THEN ev.payload -> 'data' -> 0 ELSE coalesce(ev.payload -> 'data', ev.payload) END;
  v_tipo := lower(ev.tipo);
  v_status := lower(coalesce(v_dados ->> 'status', ''));

  INSERT INTO public.assinaturas (owner_id, status, teste_termina_em)
  VALUES (p_owner, 'TESTE', now()) ON CONFLICT (owner_id) DO NOTHING;
  SELECT * INTO v_atual FROM public.assinaturas WHERE owner_id = p_owner FOR UPDATE;

  IF v_tipo IN ('refund', 'chargeback', 'purchase_refunded', 'purchase_chargeback')
     OR v_status IN ('refunded', 'chargedback', 'chargeback') THEN
    -- Reembolso/estorno: perde o acesso na hora.
    UPDATE public.assinaturas
    SET status = 'CANCELADA', periodo_termina_em = least(coalesce(periodo_termina_em, now()), now()), cancelar_no_fim = false
    WHERE owner_id = p_owner;
    v_res := 'CANCELADA_REEMBOLSO';

  ELSIF v_tipo IN ('subscription_canceled', 'subscription_cancelled') THEN
    -- Cancelou a recorrência: usa até o fim do período já pago.
    UPDATE public.assinaturas SET cancelar_no_fim = true WHERE owner_id = p_owner;
    v_res := 'CANCELA_NO_FIM';

  ELSIF v_tipo IN ('subscription_renewal_refused', 'purchase_refused') AND v_atual.status IN ('ATIVA', 'ATRASADA') THEN
    UPDATE public.assinaturas SET status = 'ATRASADA' WHERE owner_id = p_owner;
    v_res := 'ATRASADA';

  ELSIF v_tipo IN ('purchase_approved', 'subscription_renewed', 'subscription_created')
     OR v_status IN ('paid', 'approved', 'authorized', 'completed') THEN
    v_plano := interno.plano_do_evento(v_dados);
    IF v_plano IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Plano não identificado no evento da Cakto.', HINT = 'PLANO_DESCONHECIDO';
    END IF;
    SELECT duracao INTO v_duracao FROM interno.planos_cakto WHERE plano = v_plano;
    -- Renovação antecipada não perde dias: soma a partir do fim do período atual, se ainda vigente.
    v_base := CASE
      WHEN v_atual.status IN ('ATIVA', 'ATRASADA') AND v_atual.periodo_termina_em > now() THEN v_atual.periodo_termina_em
      ELSE now()
    END;
    UPDATE public.assinaturas SET
      status = 'ATIVA',
      plano = CASE WHEN plano = 'VITALICIO' THEN 'VITALICIO' ELSE v_plano END,
      periodo_termina_em = CASE WHEN v_plano = 'VITALICIO' OR plano = 'VITALICIO' THEN NULL ELSE v_base + v_duracao END,
      cancelar_no_fim = false,
      cakto_cliente_email = lower(v_dados #>> '{customer,email}'),
      cakto_pedido_id = v_dados ->> 'id',
      cakto_assinatura_id = coalesce(v_dados #>> '{subscription,id}', cakto_assinatura_id)
    WHERE owner_id = p_owner;
    v_res := 'ATIVADA_' || v_plano;

  ELSE
    -- PIX/boleto gerado, carrinho abandonado etc.: só fica registrado.
    v_res := 'IGNORADO';
  END IF;

  UPDATE public.eventos_webhook SET owner_id = p_owner, processado_em = now(), resultado = v_res, erro = NULL WHERE id = ev.id;
  RETURN v_res;
END $$;

-- Ponto de entrada do webhook. p_payload: o JSON recebido da Cakto (sem o segredo).
CREATE OR REPLACE FUNCTION public.processar_evento_cakto(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_dados   jsonb;
  v_tipo    text;
  v_pedido  text;
  v_email   text;
  v_ref     text;
  v_chave   text;
  v_id      uuid;
  v_owner   uuid;
  v_email_u text;
  v_res     text;
  v_proc    timestamptz;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Evento inválido.', HINT = 'EVENTO_INVALIDO';
  END IF;
  v_dados := CASE WHEN jsonb_typeof(p_payload -> 'data') = 'array' THEN p_payload -> 'data' -> 0 ELSE coalesce(p_payload -> 'data', p_payload) END;
  v_tipo := lower(coalesce(nullif(p_payload ->> 'event', ''), nullif(v_dados ->> 'event', ''), 'desconhecido'));
  v_pedido := coalesce(nullif(v_dados ->> 'id', ''), nullif(v_dados ->> 'refId', ''), nullif(p_payload ->> 'id', ''));
  v_email := lower(btrim(coalesce(v_dados #>> '{customer,email}', v_dados ->> 'email', '')));
  IF v_pedido IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Evento sem identificação do pedido.', HINT = 'EVENTO_INVALIDO';
  END IF;

  -- Mesmo pedido + mesmo tipo de evento = mesmo evento (a Cakto reenvia em caso de falha).
  v_chave := v_tipo || ':' || v_pedido;
  INSERT INTO public.eventos_webhook (provedor, evento_id, tipo, payload, email)
  VALUES ('cakto', v_chave, v_tipo, p_payload - 'secret', nullif(v_email, ''))
  ON CONFLICT (provedor, evento_id) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id, processado_em, resultado INTO v_id, v_proc, v_res FROM public.eventos_webhook
    WHERE provedor = 'cakto' AND evento_id = v_chave FOR UPDATE;
    IF v_proc IS NOT NULL THEN
      RETURN jsonb_build_object('ok', true, 'repetido', true, 'resultado', v_res);
    END IF;
  END IF;

  -- Identifica a conta: id enviado no checkout (sck/metadata) se o e-mail bater; senão, pelo e-mail.
  v_ref := coalesce(v_dados #>> '{metadata,user_id}', v_dados ->> 'sck', p_payload ->> 'sck', '');
  IF v_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT id, lower(email) INTO v_owner, v_email_u FROM auth.users WHERE id = v_ref::uuid;
    IF v_owner IS NOT NULL AND v_email <> '' AND v_email_u IS DISTINCT FROM v_email THEN
      v_owner := NULL; -- id de outra pessoa: ignora e usa o e-mail do comprador
    END IF;
  END IF;
  IF v_owner IS NULL AND v_email <> '' THEN
    SELECT id INTO v_owner FROM auth.users WHERE lower(email) = v_email ORDER BY created_at LIMIT 1;
  END IF;

  IF v_owner IS NULL THEN
    UPDATE public.eventos_webhook SET erro = 'Conta ainda não cadastrada para este e-mail.' WHERE id = v_id;
    RETURN jsonb_build_object('ok', true, 'pendente', true, 'motivo', 'CONTA_NAO_ENCONTRADA');
  END IF;

  BEGIN
    v_res := interno.aplicar_evento_cakto(v_id, v_owner);
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    UPDATE public.eventos_webhook SET owner_id = v_owner, erro = SQLERRM WHERE id = v_id;
    RETURN jsonb_build_object('ok', false, 'erro', SQLERRM);
  END;
  RETURN jsonb_build_object('ok', true, 'resultado', v_res);
END $$;

-- Compra feita antes do cadastro: aplicada quando a conta é criada com o mesmo e-mail.
CREATE OR REPLACE FUNCTION public.tg_novo_usuario()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  ev record;
BEGIN
  INSERT INTO public.perfis (id, nome, email)
  VALUES (NEW.id, left(coalesce(NEW.raw_user_meta_data ->> 'nome', NEW.raw_user_meta_data ->> 'full_name', ''), 120), coalesce(NEW.email, ''))
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.configuracoes (owner_id) VALUES (NEW.id) ON CONFLICT (owner_id) DO NOTHING;
  INSERT INTO public.assinaturas (owner_id, status, teste_termina_em)
  VALUES (NEW.id, 'TESTE', now() + interval '5 days')
  ON CONFLICT (owner_id) DO NOTHING;

  IF NEW.email IS NOT NULL THEN
    FOR ev IN
      SELECT id FROM public.eventos_webhook
      WHERE processado_em IS NULL AND provedor = 'cakto' AND lower(email) = lower(NEW.email)
      ORDER BY recebido_em
    LOOP
      BEGIN
        PERFORM interno.aplicar_evento_cakto(ev.id, NEW.id);
      EXCEPTION WHEN SQLSTATE 'P0001' THEN
        UPDATE public.eventos_webhook SET owner_id = NEW.id, erro = SQLERRM WHERE id = ev.id;
      END;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;

-- -----------------------------------------------------------------------------
-- 4. Permissões
-- -----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.situacao_acesso() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.situacao_acesso() TO authenticated;
REVOKE ALL ON FUNCTION public.processar_evento_cakto(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.processar_evento_cakto(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.tg_novo_usuario() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE interno.planos_cakto FROM PUBLIC, anon, authenticated;
