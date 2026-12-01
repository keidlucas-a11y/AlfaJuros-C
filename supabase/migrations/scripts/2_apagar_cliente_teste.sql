-- =============================================================================
-- PASSO 2 — APAGAR o "Cliente Teste (Claude)" e tudo que é dele
--
-- Rode SÓ depois de conferir o passo 1. É tudo-ou-nada: se qualquer conferência
-- falhar, nada é apagado e aparece a mensagem do motivo.
--
-- Apaga: o cliente, seus contratos/acordos, parcelas, pagamentos, lançamentos do
-- caixa ligados a eles, cobranças registradas e o histórico (auditoria) desses
-- registros. Se a conta ficar sem nenhum contrato, a numeração volta a começar do 1.
-- NÃO mexe em nenhum outro cliente, contrato, configuração ou assinatura.
-- =============================================================================

DO $$
DECLARE
  c_email   CONSTANT text := 'lucaskeid@icloud.com';
  c_cliente CONSTANT text := 'Cliente Teste (Claude)';
  v_owner   uuid;
  v_cliente uuid;
  v_ids     text[];
  v_emp     int;
  v_parc    int;
  v_pag     int;
  v_lanc    int;
  v_aud     int;
  v_resto   int;
BEGIN
  SELECT id INTO v_owner FROM auth.users WHERE lower(email) = lower(c_email);
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Conta % não encontrada. Nada foi apagado.', c_email;
  END IF;

  SELECT id INTO v_cliente FROM public.clientes WHERE owner_id = v_owner AND nome = c_cliente;
  IF v_cliente IS NULL THEN
    RAISE EXCEPTION 'Cliente "%" não encontrado (talvez já tenha sido apagado). Nada foi apagado.', c_cliente;
  END IF;
  IF (SELECT count(*) FROM public.clientes WHERE owner_id = v_owner AND nome = c_cliente) > 1 THEN
    RAISE EXCEPTION 'Há mais de um cliente com esse nome. Nada foi apagado.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.brique_vendas WHERE cliente_id = v_cliente) THEN
    RAISE EXCEPTION 'O cliente tem vendas no brique. Nada foi apagado.';
  END IF;
  -- Um acordo de OUTRO cliente nunca pode depender destes contratos.
  IF EXISTS (
    SELECT 1 FROM public.acordo_origens o
    JOIN public.emprestimos a ON a.id = o.acordo_id
    WHERE o.emprestimo_id IN (SELECT id FROM public.emprestimos WHERE cliente_id = v_cliente)
      AND a.cliente_id <> v_cliente
  ) THEN
    RAISE EXCEPTION 'Um acordo de outro cliente usa estes contratos. Nada foi apagado.';
  END IF;

  -- Guarda os ids de tudo que vai sair (para limpar o histórico depois).
  SELECT array_agg(id::text) INTO v_ids FROM (
    SELECT v_cliente AS id
    UNION ALL SELECT id FROM public.emprestimos WHERE cliente_id = v_cliente
    UNION ALL SELECT p.id FROM public.parcelas p JOIN public.emprestimos e ON e.id = p.emprestimo_id WHERE e.cliente_id = v_cliente
    UNION ALL SELECT p.id FROM public.pagamentos p JOIN public.emprestimos e ON e.id = p.emprestimo_id WHERE e.cliente_id = v_cliente
    UNION ALL SELECT l.id FROM public.lancamentos_caixa l
      WHERE l.emprestimo_id IN (SELECT id FROM public.emprestimos WHERE cliente_id = v_cliente) OR l.cliente_id = v_cliente
  ) t;

  SELECT count(*) INTO v_parc FROM public.parcelas p JOIN public.emprestimos e ON e.id = p.emprestimo_id WHERE e.cliente_id = v_cliente;
  SELECT count(*) INTO v_pag FROM public.pagamentos p JOIN public.emprestimos e ON e.id = p.emprestimo_id WHERE e.cliente_id = v_cliente;

  -- Lançamentos do caixa ligados só ao cliente (sem contrato) também saem.
  DELETE FROM public.lancamentos_caixa
  WHERE owner_id = v_owner
    AND (emprestimo_id IN (SELECT id FROM public.emprestimos WHERE cliente_id = v_cliente) OR cliente_id = v_cliente);
  GET DIAGNOSTICS v_lanc = ROW_COUNT;

  -- Contratos e acordos de uma vez (parcelas, pagamentos, origens do acordo e
  -- cobranças saem junto, pelas chaves com ON DELETE CASCADE).
  DELETE FROM public.emprestimos WHERE owner_id = v_owner AND cliente_id = v_cliente;
  GET DIAGNOSTICS v_emp = ROW_COUNT;

  DELETE FROM public.cobranca_registros WHERE owner_id = v_owner AND cliente_id = v_cliente;
  DELETE FROM public.clientes WHERE owner_id = v_owner AND id = v_cliente;

  -- Histórico: tira os registros desses itens (inclusive o da própria remoção).
  DELETE FROM public.auditoria WHERE owner_id = v_owner AND registro_id = ANY (v_ids);
  GET DIAGNOSTICS v_aud = ROW_COUNT;

  -- Sem nenhum contrato restante, a numeração recomeça (o primeiro real será o nº 1).
  SELECT count(*) INTO v_resto FROM public.emprestimos WHERE owner_id = v_owner;
  IF v_resto = 0 THEN
    UPDATE public.sequencias SET ultimo = 0 WHERE owner_id = v_owner AND nome IN ('emprestimo', 'recibo');
  END IF;

  RAISE NOTICE 'Apagado: 1 cliente, % contratos/acordos, % parcelas, % pagamentos, % lançamentos do caixa, % registros do histórico. Contratos restantes na conta: %.',
    v_emp, v_parc, v_pag, v_lanc, v_aud, v_resto;
END $$;

-- Resultado final (deve mostrar 0 em tudo do cliente de teste):
SELECT
  (SELECT count(*) FROM public.clientes WHERE nome = 'Cliente Teste (Claude)') AS clientes_teste,
  (SELECT count(*) FROM public.emprestimos e JOIN auth.users u ON u.id = e.owner_id WHERE lower(u.email) = 'lucaskeid@icloud.com') AS contratos_na_conta,
  (SELECT coalesce(sum(CASE WHEN l.tipo = 'ENTRADA' THEN l.valor ELSE -l.valor END), 0) / 100.0
     FROM public.lancamentos_caixa l JOIN auth.users u ON u.id = l.owner_id
     WHERE lower(u.email) = 'lucaskeid@icloud.com' AND l.excluido_em IS NULL) AS saldo_caixa_reais;
