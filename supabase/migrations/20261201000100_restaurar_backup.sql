-- =============================================================================
-- AlfaJuros v2 — restaurar um backup (.zip baixado na tela Backup).
--
-- public.restaurar_backup(p_chave, p_dados):
--   * p_dados = { "clientes": [...], "emprestimos": [...], ... } (o conteúdo de dados/*.json);
--   * SUBSTITUI os dados da conta pelos do backup, numa transação só (tudo ou nada);
--   * só aceita backup da PRÓPRIA conta (owner_id de todas as linhas = usuário logado);
--   * não mexe em assinatura nem no histórico (auditoria): a restauração fica registrada nele;
--   * a numeração (contratos, recibos, produtos) nunca volta para trás, para não repetir número.
-- Idempotente: pode ser executada de novo sem erro.
-- =============================================================================

SET check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.restaurar_backup(p_chave uuid, p_dados jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  -- Ordem de inserção (pais antes dos filhos). Apaga na ordem inversa.
  v_tabelas  text[] := ARRAY[
    'configuracoes', 'clientes', 'emprestimos', 'parcelas', 'acordo_origens', 'pagamentos',
    'brique_produtos', 'brique_vendas', 'brique_parcelas', 'brique_recebimentos',
    'lancamentos_caixa', 'cobranca_modelos', 'cobranca_registros', 'notificacoes'];
  v_owner    uuid := interno.usuario();
  v_rep      jsonb;
  v_linhas   jsonb;
  v_perfil   jsonb;
  v_contagem jsonb := '{}'::jsonb;
  v_n        bigint;
  t          text;
  i          integer;
BEGIN
  v_rep := interno.iniciar_operacao(v_owner, p_chave, 'restaurar_backup');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;

  IF p_dados IS NULL OR jsonb_typeof(p_dados) <> 'object' THEN
    PERFORM interno.erro('Arquivo de backup inválido.', 'BACKUP_INVALIDO');
  END IF;

  -- Confere tudo antes de apagar qualquer coisa.
  FOREACH t IN ARRAY v_tabelas LOOP
    v_linhas := coalesce(p_dados -> t, '[]'::jsonb);
    IF jsonb_typeof(v_linhas) <> 'array' THEN
      PERFORM interno.erro(format('Arquivo de backup inválido (%s).', t), 'BACKUP_INVALIDO');
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_linhas) e
      WHERE jsonb_typeof(e) <> 'object' OR (e ->> 'owner_id') IS DISTINCT FROM v_owner::text
    ) THEN
      PERFORM interno.erro('Este backup é de outra conta. Só dá para restaurar um backup feito nesta mesma conta.', 'OUTRA_CONTA');
    END IF;
  END LOOP;
  IF p_dados ? 'perfis' AND jsonb_typeof(p_dados -> 'perfis') = 'array' THEN
    SELECT e INTO v_perfil FROM jsonb_array_elements(p_dados -> 'perfis') e WHERE e ->> 'id' = v_owner::text LIMIT 1;
  END IF;

  PERFORM set_config('alfajuros.operacao', 'restaurar_backup', true);

  -- 1. Apaga os dados atuais (filhos primeiro).
  FOR i IN REVERSE array_length(v_tabelas, 1)..1 LOOP
    EXECUTE format('DELETE FROM public.%I WHERE owner_id = $1', v_tabelas[i]) USING v_owner;
  END LOOP;

  -- 2. Grava os do backup (pais primeiro), sempre com o dono = usuário logado.
  FOREACH t IN ARRAY v_tabelas LOOP
    EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_recordset(NULL::public.%I, $1)', t, t)
      USING coalesce(p_dados -> t, '[]'::jsonb);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_contagem := v_contagem || jsonb_build_object(t, v_n);
  END LOOP;

  -- Sem configurações no backup: volta aos padrões.
  INSERT INTO public.configuracoes (owner_id) VALUES (v_owner) ON CONFLICT (owner_id) DO NOTHING;

  -- 3. Perfil: só nome e foto.
  IF v_perfil IS NOT NULL THEN
    UPDATE public.perfis SET
      nome = left(coalesce(v_perfil ->> 'nome', nome), 120),
      avatar = v_perfil ->> 'avatar'
    WHERE id = v_owner;
  END IF;

  -- 4. Numeração: continua do maior número já usado (nunca volta para trás).
  INSERT INTO public.sequencias AS s (owner_id, nome, ultimo)
  SELECT v_owner, x.nome, x.ultimo FROM (VALUES
    ('emprestimo', (SELECT coalesce(max(numero), 0) FROM public.emprestimos WHERE owner_id = v_owner)),
    ('recibo', (SELECT coalesce(max(recibo), 0) FROM public.pagamentos WHERE owner_id = v_owner)),
    ('brique_produto', (SELECT coalesce(max(codigo), 0) FROM public.brique_produtos WHERE owner_id = v_owner))
  ) AS x (nome, ultimo)
  ON CONFLICT (owner_id, nome) DO UPDATE SET ultimo = greatest(s.ultimo, excluded.ultimo);

  RETURN interno.concluir_operacao(v_owner, p_chave, jsonb_build_object('restaurado', v_contagem));
END $$;

REVOKE ALL ON FUNCTION public.restaurar_backup(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restaurar_backup(uuid, jsonb) TO authenticated;
