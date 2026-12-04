-- =============================================================================
-- AlfaJuros v2 — zerar os dados da conta (tela Backup › Zerar dados).
--
-- public.resetar_dados(p_chave):
--   * APAGA clientes, contratos, parcelas, acordos, pagamentos, caixa, brique,
--     histórico de cobranças e notificações da conta do usuário logado;
--   * MANTÉM: conta e perfil, assinatura, configurações (empresa, PIX, padrões),
--     modelos de mensagem de cobrança e o histórico (auditoria), onde o reset fica registrado;
--   * a numeração (contratos, recibos, produtos do brique) volta para o nº 1;
--   * numa transação só (tudo ou nada) e só mexe nos dados de quem chamou.
-- Antes de chamar, a tela baixa um backup automático dos dados.
-- Idempotente: pode ser executada de novo sem erro.
-- =============================================================================

SET check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.resetar_dados(p_chave uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  -- Filhos antes dos pais.
  v_tabelas  text[] := ARRAY[
    'notificacoes', 'cobranca_registros', 'lancamentos_caixa',
    'brique_recebimentos', 'brique_parcelas', 'brique_vendas', 'brique_produtos',
    'pagamentos', 'acordo_origens', 'parcelas', 'emprestimos', 'clientes'];
  v_owner    uuid := interno.usuario();
  v_rep      jsonb;
  v_contagem jsonb := '{}'::jsonb;
  v_n        bigint;
  t          text;
BEGIN
  v_rep := interno.iniciar_operacao(v_owner, p_chave, 'resetar_dados');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;

  PERFORM set_config('alfajuros.operacao', 'resetar_dados', true);

  FOREACH t IN ARRAY v_tabelas LOOP
    EXECUTE format('DELETE FROM public.%I WHERE owner_id = $1', t) USING v_owner;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_contagem := v_contagem || jsonb_build_object(t, v_n);
  END LOOP;

  -- Numeração recomeça do 1 (não sobrou nenhum contrato, recibo ou produto com número).
  DELETE FROM public.sequencias
  WHERE owner_id = v_owner AND nome IN ('emprestimo', 'recibo', 'brique_produto');

  RETURN interno.concluir_operacao(v_owner, p_chave, jsonb_build_object('apagado', v_contagem));
END $$;

REVOKE ALL ON FUNCTION public.resetar_dados(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resetar_dados(uuid) TO authenticated;
