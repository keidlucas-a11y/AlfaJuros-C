-- =============================================================================
-- AlfaJuros v2 — venda por Pix no X1: liberação manual de acesso pelo administrador.
--
--  * interno.administradores: quem pode liberar acesso (só o dono do sistema).
--  * public.liberacoes: cada venda/liberação feita à mão (e-mail, plano, valor).
--    Se a conta ainda não existe, a liberação fica PENDENTE e é aplicada
--    sozinha quando a pessoa se cadastrar com o mesmo e-mail.
--  * public.admin_liberar_acesso / admin_listar_liberacoes / admin_cancelar_liberacao:
--    RPCs usadas pela tela "Liberar acesso" (recusam quem não é administrador).
--  * public.eh_admin(): o app pergunta se deve mostrar o menu de administrador.
-- O pagamento automático pela Cakto continua existindo (para quando escalar).
-- Idempotente: pode ser executada de novo sem erro.
-- =============================================================================

SET check_function_bodies = off;

-- -----------------------------------------------------------------------------
-- 1. Administradores
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS interno.administradores (
  usuario_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  criado_em  timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE interno.administradores FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION interno.admin()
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
  IF NOT EXISTS (SELECT 1 FROM interno.administradores WHERE usuario_id = v) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Só o administrador do sistema pode fazer isso.', HINT = 'SEM_PERMISSAO';
  END IF;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.eh_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM interno.administradores WHERE usuario_id = auth.uid()) $$;

-- -----------------------------------------------------------------------------
-- 2. Liberações (vendas feitas por fora: Pix no X1)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.liberacoes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email        text NOT NULL CHECK (email = lower(btrim(email)) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  plano        text NOT NULL CHECK (plano IN ('MENSAL', 'ANUAL', 'VITALICIO')),
  valor        bigint NOT NULL DEFAULT 0 CHECK (valor >= 0),
  observacao   text CHECK (observacao IS NULL OR length(observacao) <= 300),
  status       text NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE', 'APLICADA', 'CANCELADA')),
  owner_id     uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  aplicada_em  timestamptz,
  cancelada_em timestamptz,
  criada_por   uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  criada_em    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS liberacoes_pendentes ON public.liberacoes (email) WHERE status = 'PENDENTE';
CREATE INDEX IF NOT EXISTS liberacoes_criada_em ON public.liberacoes (criada_em DESC);

-- Só pelas RPCs abaixo (nem o dono da conta lê direto).
ALTER TABLE public.liberacoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.liberacoes FROM PUBLIC, anon, authenticated;

-- Aplica uma liberação a uma conta. Soma ao período atual se ainda estiver valendo.
CREATE OR REPLACE FUNCTION interno.aplicar_liberacao(p_id uuid, p_owner uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  l         public.liberacoes;
  v_atual   public.assinaturas;
  v_duracao interval;
  v_base    timestamptz;
BEGIN
  SELECT * INTO l FROM public.liberacoes WHERE id = p_id FOR UPDATE;
  IF l.status <> 'PENDENTE' THEN RETURN; END IF;

  INSERT INTO public.assinaturas (owner_id, status, teste_termina_em)
  VALUES (p_owner, 'TESTE', now()) ON CONFLICT (owner_id) DO NOTHING;
  SELECT * INTO v_atual FROM public.assinaturas WHERE owner_id = p_owner FOR UPDATE;

  SELECT duracao INTO v_duracao FROM interno.planos_cakto WHERE plano = l.plano;
  v_base := CASE
    WHEN v_atual.status IN ('ATIVA', 'ATRASADA') AND v_atual.periodo_termina_em > now() THEN v_atual.periodo_termina_em
    ELSE now()
  END;

  UPDATE public.assinaturas SET
    status = 'ATIVA',
    plano = CASE WHEN plano = 'VITALICIO' AND status IN ('ATIVA', 'ATRASADA') THEN 'VITALICIO' ELSE l.plano END,
    periodo_termina_em = CASE
      WHEN l.plano = 'VITALICIO' OR (plano = 'VITALICIO' AND status IN ('ATIVA', 'ATRASADA')) THEN NULL
      ELSE v_base + v_duracao
    END,
    cancelar_no_fim = false
  WHERE owner_id = p_owner;

  UPDATE public.liberacoes SET status = 'APLICADA', owner_id = p_owner, aplicada_em = now() WHERE id = p_id;
END $$;

-- -----------------------------------------------------------------------------
-- 3. RPCs do administrador
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_liberar_acesso(
  p_chave uuid, p_email text, p_plano text, p_valor bigint DEFAULT 0, p_observacao text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid := interno.admin();
  v_rep   jsonb;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id    uuid;
  v_owner uuid;
  v_sit   jsonb;
BEGIN
  v_rep := interno.iniciar_operacao(v_admin, p_chave, 'admin_liberar_acesso');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;

  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    PERFORM interno.erro('Digite um e-mail válido.', 'EMAIL_INVALIDO');
  END IF;
  IF p_plano IS NULL OR p_plano NOT IN ('MENSAL', 'ANUAL', 'VITALICIO') THEN
    PERFORM interno.erro('Escolha o tempo de acesso.', 'PLANO_INVALIDO');
  END IF;
  IF coalesce(p_valor, 0) < 0 THEN
    PERFORM interno.erro('O valor não pode ser negativo.', 'VALOR_INVALIDO');
  END IF;

  INSERT INTO public.liberacoes (email, plano, valor, observacao, criada_por)
  VALUES (v_email, p_plano, coalesce(p_valor, 0), nullif(left(btrim(coalesce(p_observacao, '')), 300), ''), v_admin)
  RETURNING id INTO v_id;

  SELECT id INTO v_owner FROM auth.users WHERE lower(email) = v_email ORDER BY created_at LIMIT 1;
  IF v_owner IS NOT NULL THEN
    PERFORM interno.aplicar_liberacao(v_id, v_owner);
    v_sit := interno.situacao_acesso(v_owner);
  END IF;

  RETURN interno.concluir_operacao(v_admin, p_chave, jsonb_build_object(
    'liberacao_id', v_id,
    'aplicada', v_owner IS NOT NULL,
    'termina_em', v_sit -> 'termina_em'));
END $$;

-- Lista as liberações (mais recentes primeiro) com a situação atual de cada conta.
CREATE OR REPLACE FUNCTION public.admin_listar_liberacoes()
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
      'id', l.id,
      'email', l.email,
      'plano', l.plano,
      'valor', l.valor,
      'observacao', l.observacao,
      'status', l.status,
      'criada_em', l.criada_em,
      'aplicada_em', l.aplicada_em,
      'nome', p.nome,
      'acesso', CASE WHEN l.owner_id IS NOT NULL THEN interno.situacao_acesso(l.owner_id) END
    ) ORDER BY l.criada_em DESC)
    FROM public.liberacoes l
    LEFT JOIN public.perfis p ON p.id = l.owner_id
  ), '[]'::jsonb);
END $$;

-- Cancela uma liberação. Pendente: não será mais aplicada. Aplicada (ex.: devolveu o Pix):
-- a conta perde o acesso na hora.
CREATE OR REPLACE FUNCTION public.admin_cancelar_liberacao(p_chave uuid, p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid := interno.admin();
  v_rep   jsonb;
  l       public.liberacoes;
BEGIN
  v_rep := interno.iniciar_operacao(v_admin, p_chave, 'admin_cancelar_liberacao');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;

  SELECT * INTO l FROM public.liberacoes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM interno.erro('Liberação não encontrada.', 'NAO_ENCONTRADO');
  END IF;
  IF l.status = 'CANCELADA' THEN
    PERFORM interno.erro('Esta liberação já foi cancelada.', 'JA_CANCELADA');
  END IF;
  IF l.owner_id = v_admin THEN
    PERFORM interno.erro('Não dá para cancelar o acesso da sua própria conta.', 'PROPRIA_CONTA');
  END IF;

  IF l.status = 'APLICADA' AND l.owner_id IS NOT NULL THEN
    UPDATE public.assinaturas
    SET status = 'CANCELADA', periodo_termina_em = now(), cancelar_no_fim = false
    WHERE owner_id = l.owner_id;
  END IF;
  UPDATE public.liberacoes SET status = 'CANCELADA', cancelada_em = now() WHERE id = p_id;

  RETURN interno.concluir_operacao(v_admin, p_chave, jsonb_build_object('cancelada', p_id));
END $$;

-- -----------------------------------------------------------------------------
-- 4. Cadastro: aplica compras da Cakto e liberações pendentes do mesmo e-mail
-- -----------------------------------------------------------------------------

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

    FOR ev IN
      SELECT id FROM public.liberacoes
      WHERE status = 'PENDENTE' AND email = lower(btrim(NEW.email))
      ORDER BY criada_em
    LOOP
      PERFORM interno.aplicar_liberacao(ev.id, NEW.id);
    END LOOP;
  END IF;
  RETURN NEW;
END $$;

-- -----------------------------------------------------------------------------
-- 5. Permissões
-- -----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION interno.admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION interno.aplicar_liberacao(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_novo_usuario() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.eh_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.eh_admin() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_liberar_acesso(uuid, text, text, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_liberar_acesso(uuid, text, text, bigint, text) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_listar_liberacoes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_listar_liberacoes() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_cancelar_liberacao(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_cancelar_liberacao(uuid, uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. Administrador do sistema (conta do Lucas) e acesso vitalício para ele.
--    Só tem efeito no banco em que essa conta existe.
-- -----------------------------------------------------------------------------

INSERT INTO interno.administradores (usuario_id)
SELECT id FROM auth.users WHERE id = 'fad77e00-1147-401c-bc07-cc0faaad8568'
ON CONFLICT (usuario_id) DO NOTHING;

UPDATE public.assinaturas
SET status = 'ATIVA', plano = 'VITALICIO', periodo_termina_em = NULL, cancelar_no_fim = false
WHERE owner_id = 'fad77e00-1147-401c-bc07-cc0faaad8568';
