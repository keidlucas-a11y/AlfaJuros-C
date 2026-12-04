-- =============================================================================
-- AlfaJuros v2 — ajustes nos eventos da Cakto (planos Mensal R$ 19,90, Anual R$ 97,00
-- e Vitalício R$ 197,00, pagos por Pix ou cartão no checkout da Cakto).
--
-- Conforme a documentação oficial dos webhooks da Cakto (docs.cakto.com.br/conceitos/webhooks):
--  * Uma compra de assinatura chega como "purchase_approved" E "subscription_created" do
--    MESMO pedido: o tempo de acesso é somado UMA vez por pedido (antes somava 2×).
--  * "subscription_late" (renovação não paga) marca pagamento atrasado, como
--    "subscription_renewal_refused"; "subscription_late_recovered" pago volta a ativo.
--  * "purchase_refused" (cartão recusado numa compra nova) não mexe em quem já está ativo.
--  * Conta da compra: e-mail do comprador; se esse e-mail não tem conta, vale o id da conta
--    enviado no link do checkout (sck), para quem digitou outro e-mail na Cakto.
-- Idempotente: pode ser executada de novo sem erro.
-- =============================================================================

SET check_function_bodies = off;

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
  v_pedido  text;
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
  v_pedido := nullif(v_dados ->> 'id', '');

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

  ELSIF v_tipo IN ('subscription_renewal_refused', 'subscription_late') THEN
    IF v_atual.status IN ('ATIVA', 'ATRASADA') THEN
      UPDATE public.assinaturas SET status = 'ATRASADA' WHERE owner_id = p_owner;
      v_res := 'ATRASADA';
    ELSE
      v_res := 'IGNORADO';
    END IF;

  ELSIF v_tipo IN ('purchase_approved', 'subscription_created', 'subscription_renewed', 'subscription_late_recovered')
        AND v_status IN ('paid', 'approved', 'authorized', 'completed', '') THEN
    v_plano := interno.plano_do_evento(v_dados);
    IF v_plano IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Plano não identificado no evento da Cakto.', HINT = 'PLANO_DESCONHECIDO';
    END IF;

    IF v_pedido IS NOT NULL AND v_atual.cakto_pedido_id = v_pedido AND v_atual.status IN ('ATIVA', 'ATRASADA') THEN
      -- Outro aviso do MESMO pedido (ex.: purchase_approved + subscription_created): não soma de novo.
      UPDATE public.assinaturas SET
        status = 'ATIVA',
        cakto_assinatura_id = coalesce(v_dados #>> '{subscription,id}', cakto_assinatura_id)
      WHERE owner_id = p_owner;
      v_res := 'MESMO_PEDIDO';
    ELSE
      SELECT duracao INTO v_duracao FROM interno.planos_cakto WHERE plano = v_plano;
      -- Renovação antecipada não perde dias: soma a partir do fim do período atual, se ainda vigente.
      v_base := CASE
        WHEN v_atual.status IN ('ATIVA', 'ATRASADA') AND v_atual.periodo_termina_em > now() THEN v_atual.periodo_termina_em
        ELSE now()
      END;
      UPDATE public.assinaturas SET
        status = 'ATIVA',
        plano = CASE WHEN plano = 'VITALICIO' AND status IN ('ATIVA', 'ATRASADA') THEN 'VITALICIO' ELSE v_plano END,
        periodo_termina_em = CASE
          WHEN v_plano = 'VITALICIO' OR (plano = 'VITALICIO' AND status IN ('ATIVA', 'ATRASADA')) THEN NULL
          ELSE v_base + v_duracao END,
        cancelar_no_fim = false,
        cakto_cliente_email = lower(v_dados #>> '{customer,email}'),
        cakto_pedido_id = v_pedido,
        cakto_assinatura_id = coalesce(v_dados #>> '{subscription,id}', cakto_assinatura_id)
      WHERE owner_id = p_owner;
      v_res := 'ATIVADA_' || v_plano;
    END IF;

  ELSE
    -- Pix gerado/expirado, cartão recusado em compra nova, carrinho abandonado etc.: só fica registrado.
    v_res := 'IGNORADO';
  END IF;

  UPDATE public.eventos_webhook SET owner_id = p_owner, processado_em = now(), resultado = v_res, erro = NULL WHERE id = ev.id;
  RETURN v_res;
END $$;

REVOKE ALL ON FUNCTION interno.aplicar_evento_cakto(uuid, uuid) FROM PUBLIC, anon, authenticated;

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
  -- Comprador digitou no checkout um e-mail que não tem conta, mas o link veio da tela de
  -- assinatura do app (sck = id da conta): libera a conta de onde a compra saiu.
  IF v_owner IS NULL AND v_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT id INTO v_owner FROM auth.users WHERE id = v_ref::uuid;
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

REVOKE ALL ON FUNCTION public.processar_evento_cakto(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.processar_evento_cakto(jsonb) TO service_role;
