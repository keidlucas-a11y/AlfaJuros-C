-- =============================================================================
-- AlfaJuros v2 — painel do administrador: todos os usuários da plataforma.
--
--  * public.admin_listar_usuarios(): cada conta com assinatura, situação de acesso,
--    último acesso e TOTAIS de uso (quantos clientes/contratos). Nunca devolve os
--    dados dos clientes de cada usuário (nomes, valores): são dados de terceiros.
--  * public.admin_detalhe_usuario(): histórico de pagamentos da Cakto e liberações manuais.
--  * public.admin_bloquear_usuario(): bloqueia/desbloqueia a conta. Bloqueada, a conta
--    fica sem acesso (somente leitura, como assinatura vencida) mesmo se pagar, até o
--    administrador desbloquear. Não dá para bloquear a si mesmo nem outro administrador.
-- Todas recusam quem não é administrador (interno.admin()).
-- Idempotente: pode ser executada de novo sem erro.
-- =============================================================================

SET check_function_bodies = off;

ALTER TABLE public.assinaturas ADD COLUMN IF NOT EXISTS bloqueada_em timestamptz;
ALTER TABLE public.assinaturas ADD COLUMN IF NOT EXISTS bloqueio_motivo text
  CHECK (bloqueio_motivo IS NULL OR length(bloqueio_motivo) <= 300);

-- -----------------------------------------------------------------------------
-- 1. Situação de acesso: conta bloqueada não tem acesso (vale para app, RPCs e RLS)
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

  IF a.bloqueada_em IS NOT NULL THEN
    RETURN jsonb_build_object(
      'tem_acesso', false,
      'motivo', 'BLOQUEADA',
      'status', a.status,
      'plano', a.plano,
      'termina_em', NULL,
      'agora', now());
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

-- -----------------------------------------------------------------------------
-- 2. Lista de usuários
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_listar_usuarios()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid := interno.admin();
BEGIN
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', u.id,
      'email', coalesce(u.email, ''),
      'nome', coalesce(p.nome, ''),
      'criado_em', u.created_at,
      'ultimo_login', (to_jsonb(u) ->> 'last_sign_in_at')::timestamptz,
      'ultima_atividade', (SELECT max(o.criado_em) FROM public.operacoes o WHERE o.owner_id = u.id),
      'telefone', nullif(regexp_replace(coalesce(c.empresa_telefone, ''), '\D', '', 'g'), ''),
      'admin', EXISTS (SELECT 1 FROM interno.administradores ad WHERE ad.usuario_id = u.id),
      'status', a.status,
      'plano', a.plano,
      'bloqueada_em', a.bloqueada_em,
      'bloqueio_motivo', a.bloqueio_motivo,
      'acesso', interno.situacao_acesso(u.id),
      'clientes', (SELECT count(*) FROM public.clientes cl WHERE cl.owner_id = u.id),
      'contratos', (SELECT count(*) FROM public.emprestimos e WHERE e.owner_id = u.id AND e.excluido_em IS NULL),
      'contratos_ativos', (SELECT count(*) FROM public.emprestimos e WHERE e.owner_id = u.id AND e.excluido_em IS NULL AND e.status = 'ATIVO')
    ) ORDER BY u.created_at DESC)
    FROM auth.users u
    LEFT JOIN public.perfis p ON p.id = u.id
    LEFT JOIN public.configuracoes c ON c.owner_id = u.id
    LEFT JOIN public.assinaturas a ON a.owner_id = u.id
  ), '[]'::jsonb);
END $$;

-- -----------------------------------------------------------------------------
-- 3. Detalhe: pagamentos da Cakto e liberações manuais da conta
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_detalhe_usuario(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid := interno.admin();
  v_email text;
BEGIN
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = p_id;
  IF NOT FOUND THEN
    PERFORM interno.erro('Usuário não encontrado.', 'NAO_ENCONTRADO');
  END IF;

  RETURN jsonb_build_object(
    'pagamentos', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'tipo', x.tipo, 'recebido_em', x.recebido_em, 'resultado', x.resultado, 'erro', x.erro,
        'valor', x.valor
      ) ORDER BY x.recebido_em DESC)
      FROM (
        SELECT ev.tipo, ev.recebido_em, ev.resultado, ev.erro,
               CASE WHEN jsonb_typeof(ev.payload -> 'data') = 'array' THEN ev.payload -> 'data' -> 0 ELSE coalesce(ev.payload -> 'data', ev.payload) END ->> 'amount' AS valor
        FROM public.eventos_webhook ev
        WHERE ev.provedor = 'cakto' AND (ev.owner_id = p_id OR (ev.owner_id IS NULL AND lower(ev.email) = v_email))
        ORDER BY ev.recebido_em DESC
        LIMIT 30
      ) x
    ), '[]'::jsonb),
    'liberacoes', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', l.id, 'plano', l.plano, 'valor', l.valor, 'status', l.status,
        'observacao', l.observacao, 'criada_em', l.criada_em
      ) ORDER BY l.criada_em DESC)
      FROM public.liberacoes l
      WHERE l.owner_id = p_id OR l.email = v_email
    ), '[]'::jsonb));
END $$;

-- -----------------------------------------------------------------------------
-- 4. Bloquear / desbloquear
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_bloquear_usuario(p_chave uuid, p_id uuid, p_bloquear boolean, p_motivo text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid := interno.admin();
  v_rep   jsonb;
BEGIN
  v_rep := interno.iniciar_operacao(v_admin, p_chave, 'admin_bloquear_usuario');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;

  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_id) THEN
    PERFORM interno.erro('Usuário não encontrado.', 'NAO_ENCONTRADO');
  END IF;
  IF p_bloquear AND p_id = v_admin THEN
    PERFORM interno.erro('Não dá para bloquear a sua própria conta.', 'PROPRIA_CONTA');
  END IF;
  IF p_bloquear AND EXISTS (SELECT 1 FROM interno.administradores WHERE usuario_id = p_id) THEN
    PERFORM interno.erro('Não dá para bloquear um administrador.', 'ADMIN');
  END IF;

  INSERT INTO public.assinaturas (owner_id, status, teste_termina_em)
  VALUES (p_id, 'TESTE', now()) ON CONFLICT (owner_id) DO NOTHING;

  IF p_bloquear THEN
    UPDATE public.assinaturas
    SET bloqueada_em = coalesce(bloqueada_em, now()),
        bloqueio_motivo = nullif(left(btrim(coalesce(p_motivo, '')), 300), '')
    WHERE owner_id = p_id;
  ELSE
    UPDATE public.assinaturas SET bloqueada_em = NULL, bloqueio_motivo = NULL WHERE owner_id = p_id;
  END IF;

  RETURN interno.concluir_operacao(v_admin, p_chave, jsonb_build_object(
    'bloqueada', p_bloquear,
    'acesso', interno.situacao_acesso(p_id)));
END $$;

-- -----------------------------------------------------------------------------
-- 5. Permissões
-- -----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.admin_listar_usuarios() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_listar_usuarios() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_detalhe_usuario(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_detalhe_usuario(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_bloquear_usuario(uuid, uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_bloquear_usuario(uuid, uuid, boolean, text) TO authenticated;
