-- =============================================================================
-- AlfaJuros v2 — informar o lucro de um contrato cadastrado com 0% de juros.
--
-- Caso típico: a pessoa deve R$ 1.000 em 5× de R$ 200, lançado a 0%, e desses R$ 1.000
-- R$ 200 são lucro. Sem informar, todo pagamento entra como "só capital devolvido".
-- O lucro entra PRIMEIRO: a 1ª parcela (R$ 200) já conta inteira como lucro.
--
-- public.definir_lucro_emprestimo(p_chave, p_emprestimo_id, p_lucro):
--   * só contratos NORMAIS, ATIVOS ou QUITADOS, sem juros (valor_juros = 0);
--   * o cliente continua pagando o MESMO valor (valor_total e parcelas não mudam);
--   * emprestado (valor_principal) = total − lucro; juros = lucro; taxa recalculada;
--   * o lucro vai para as primeiras parcelas (enche a 1ª, depois a 2ª...);
--   * o que já foi pago é redistribuído (juros primeiro, como em todo pagamento),
--     então os pagamentos já feitos passam a mostrar o lucro deles;
--   * o estado guardado em cada pagamento (para estorno) acompanha a nova divisão;
--   * a saída "Empréstimo liberado" do caixa passa para o valor emprestado.
-- Idempotente: pode ser executada de novo sem erro.
-- =============================================================================

SET check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.definir_lucro_emprestimo(p_chave uuid, p_emprestimo_id uuid, p_lucro bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner      uuid := interno.usuario();
  v_rep        jsonb;
  v_e          public.emprestimos;
  v_principal  bigint;
  v_taxa       numeric;
  v_restante   bigint;
  v_juros_p    bigint;
  v_p          record;
  v_pg         record;
  v_contrib    bigint;
  v_dinheiro   bigint;
  v_desc_j     bigint;
  v_jur_din    bigint;
  v_acum_j     bigint;
  v_acum_p     bigint;
  v_aloc_j     bigint;
  v_estado     jsonb;
BEGIN
  v_rep := interno.iniciar_operacao(v_owner, p_chave, 'definir_lucro_emprestimo');
  IF v_rep IS NOT NULL THEN RETURN v_rep; END IF;

  SELECT * INTO v_e FROM public.emprestimos WHERE id = p_emprestimo_id AND owner_id = v_owner FOR UPDATE;
  IF NOT FOUND OR v_e.excluido_em IS NOT NULL THEN
    PERFORM interno.erro('Contrato não encontrado.', 'NAO_ENCONTRADO');
  ELSIF v_e.tipo <> 'NORMAL' THEN
    PERFORM interno.erro('Só dá para informar o lucro de um contrato normal (não de acordo).', 'STATUS_INVALIDO');
  ELSIF v_e.status NOT IN ('ATIVO', 'QUITADO') THEN
    PERFORM interno.erro('Só dá para informar o lucro de um contrato ativo ou quitado.', 'STATUS_INVALIDO');
  ELSIF v_e.valor_juros <> 0 THEN
    PERFORM interno.erro('Este contrato já tem lucro definido.', 'JA_TEM_LUCRO');
  END IF;
  IF p_lucro IS NULL OR p_lucro <= 0 THEN
    PERFORM interno.erro('Informe um lucro maior que zero.');
  ELSIF p_lucro >= v_e.valor_total THEN
    PERFORM interno.erro('O lucro precisa ser menor que o total que o cliente vai pagar.', 'LUCRO_ALTO');
  END IF;

  v_principal := v_e.valor_total - p_lucro;
  v_taxa := round(p_lucro::numeric * 100 / v_principal, 4);
  IF v_taxa > 1000 THEN
    PERFORM interno.erro('Lucro alto demais para o valor emprestado.', 'LUCRO_ALTO');
  END IF;

  PERFORM set_config('alfajuros.operacao', 'definir_lucro_emprestimo', true);

  UPDATE public.emprestimos
  SET valor_principal = v_principal, valor_juros = p_lucro, taxa_juros = v_taxa
  WHERE id = v_e.id;

  v_restante := p_lucro;

  FOR v_p IN
    SELECT * FROM public.parcelas WHERE emprestimo_id = v_e.id ORDER BY numero FOR UPDATE
  LOOP
    -- O lucro enche as parcelas pela ordem: primeiro a 1ª, o que sobrar vai para a próxima.
    v_juros_p := least(v_p.valor, v_restante);
    v_restante := v_restante - v_juros_p;

    -- Pagamentos válidos desta parcela, na ordem: redistribui juros primeiro.
    v_acum_j := 0;
    v_acum_p := 0;
    FOR v_pg IN
      SELECT * FROM public.pagamentos
      WHERE parcela_id = v_p.id AND estornado_em IS NULL
      ORDER BY criado_em, recibo
    LOOP
      v_estado := v_pg.estado_anterior || jsonb_build_object(
        'valor_principal', v_p.valor - v_juros_p, 'valor_juros', v_juros_p,
        'pago_juros', v_acum_j, 'pago_principal', v_acum_p);

      v_dinheiro := v_pg.juros_contrato_pago + v_pg.principal_pago;
      v_contrib := v_dinheiro + v_pg.desconto;
      v_aloc_j := least(v_contrib, v_juros_p - v_acum_j);
      v_desc_j := least(v_pg.desconto, v_aloc_j);
      v_jur_din := v_aloc_j - v_desc_j;

      UPDATE public.pagamentos
      SET juros_contrato_pago = v_jur_din, principal_pago = v_dinheiro - v_jur_din, estado_anterior = v_estado
      WHERE id = v_pg.id;

      v_acum_j := v_acum_j + v_aloc_j;
      v_acum_p := v_acum_p + (v_contrib - v_aloc_j);
    END LOOP;

    -- Pagamentos já estornados: o estado guardado também acompanha a nova divisão.
    UPDATE public.pagamentos
    SET estado_anterior = estado_anterior || jsonb_build_object(
      'valor_principal', v_p.valor - v_juros_p, 'valor_juros', v_juros_p,
      'pago_juros', least((estado_anterior->>'pago_juros')::bigint + (estado_anterior->>'pago_principal')::bigint, v_juros_p),
      'pago_principal', (estado_anterior->>'pago_juros')::bigint + (estado_anterior->>'pago_principal')::bigint
                        - least((estado_anterior->>'pago_juros')::bigint + (estado_anterior->>'pago_principal')::bigint, v_juros_p))
    WHERE parcela_id = v_p.id AND estornado_em IS NOT NULL;

    IF v_acum_j + v_acum_p <> v_p.pago_juros + v_p.pago_principal THEN
      PERFORM interno.erro('Os pagamentos desta parcela não batem com o valor pago.', 'ERRO_INTERNO');
    END IF;

    UPDATE public.parcelas
    SET valor_principal = v_p.valor - v_juros_p, valor_juros = v_juros_p,
        pago_juros = v_acum_j, pago_principal = v_acum_p
    WHERE id = v_p.id;
  END LOOP;

  IF v_restante <> 0 THEN
    PERFORM interno.erro('Não foi possível dividir o lucro entre as parcelas.', 'ERRO_INTERNO');
  END IF;

  -- Caixa: a saída do empréstimo passa a ser o valor realmente emprestado.
  UPDATE public.lancamentos_caixa
  SET valor = v_principal
  WHERE owner_id = v_owner AND emprestimo_id = v_e.id
    AND categoria = 'EMPRESTIMO_LIBERADO' AND automatico AND excluido_em IS NULL;

  RETURN interno.concluir_operacao(v_owner, p_chave, jsonb_build_object(
    'emprestimo_id', v_e.id,
    'valor_principal', v_principal,
    'valor_juros', p_lucro,
    'taxa_juros', v_taxa,
    'lucro_ja_recebido', (SELECT coalesce(sum(juros_contrato_pago), 0) FROM public.pagamentos
                          WHERE emprestimo_id = v_e.id AND estornado_em IS NULL)));
END $$;

REVOKE ALL ON FUNCTION public.definir_lucro_emprestimo(uuid, uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_lucro_emprestimo(uuid, uuid, bigint) TO authenticated;
