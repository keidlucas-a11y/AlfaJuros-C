-- =============================================================================
-- AlfaJuros v2 — resumos para as listas (somente leitura).
--
-- emprestimos_resumo: uma linha por contrato com saldo, atraso e total devido
-- HOJE (com multa e juros de atraso calculados pelas mesmas regras das RPCs).
-- parcelas_situacao: cada parcela com saldo e encargos de hoje.
-- As views usam security_invoker: o RLS de cada tabela vale normalmente
-- (cada conta só enxerga as próprias linhas).
-- Idempotente.
-- =============================================================================

CREATE OR REPLACE VIEW public.parcelas_situacao
WITH (security_invoker = true) AS
SELECT
  p.id,
  p.owner_id,
  p.emprestimo_id,
  p.numero,
  p.vencimento,
  p.vencimento_original,
  p.rolagens,
  p.valor,
  p.valor_principal,
  p.valor_juros,
  p.pago_principal,
  p.pago_juros,
  p.desconto,
  p.encargos_desde,
  p.encargos_abatidos,
  p.multa_paga_total,
  p.juros_atraso_pago_total,
  p.juros_rolagem_pago_total,
  p.multa_isenta_total,
  p.juros_isento_total,
  p.status,
  p.quitada_em,
  (p.valor - p.pago_principal - p.pago_juros) AS saldo,
  CASE WHEN p.status IN ('EM_ABERTO', 'PARCIAL') AND p.vencimento < public.hoje_br() THEN true ELSE false END AS atrasada,
  coalesce(e.dias, 0) AS dias_atraso,
  coalesce(e.multa, 0) AS multa,
  coalesce(e.juros, 0) AS juros_atraso,
  (p.valor - p.pago_principal - p.pago_juros) + coalesce(e.multa, 0) + coalesce(e.juros, 0) AS total_devido
FROM public.parcelas p
JOIN public.emprestimos emp ON emp.id = p.emprestimo_id
LEFT JOIN LATERAL public.calcular_encargos(
  CASE WHEN p.status IN ('EM_ABERTO', 'PARCIAL') AND emp.status = 'ATIVO' THEN p.valor - p.pago_principal - p.pago_juros ELSE 0 END,
  p.vencimento, p.encargos_desde, p.encargos_abatidos,
  emp.multa_tipo, emp.multa_valor, emp.multa_percentual, emp.juros_atraso_percentual,
  public.hoje_br()
) e ON true;

CREATE OR REPLACE VIEW public.emprestimos_resumo
WITH (security_invoker = true) AS
SELECT
  emp.id,
  emp.owner_id,
  emp.numero,
  emp.cliente_id,
  c.nome AS cliente_nome,
  coalesce(c.whatsapp, c.telefone) AS cliente_telefone,
  emp.tipo,
  emp.status,
  emp.data_emprestimo,
  emp.valor_principal,
  emp.taxa_juros,
  emp.valor_juros,
  emp.valor_total,
  emp.entrada,
  emp.quantidade_parcelas,
  emp.periodicidade,
  emp.primeiro_vencimento,
  emp.encerrado_em,
  emp.renegociado_para,
  emp.criado_em,
  coalesce(s.parcelas_pagas, 0) AS parcelas_pagas,
  coalesce(s.parcelas_abertas, 0) AS parcelas_abertas,
  coalesce(s.parcelas_atrasadas, 0) AS parcelas_atrasadas,
  s.proximo_vencimento,
  coalesce(s.dias_atraso, 0) AS dias_atraso,
  coalesce(s.saldo, 0) AS saldo,
  coalesce(s.saldo_principal, 0) AS saldo_principal,
  coalesce(s.encargos, 0) AS encargos,
  coalesce(s.saldo, 0) + coalesce(s.encargos, 0) AS total_devido,
  coalesce(r.recebido, 0) AS total_recebido
FROM public.emprestimos emp
JOIN public.clientes c ON c.id = emp.cliente_id
LEFT JOIN LATERAL (
  SELECT
    count(*) FILTER (WHERE ps.status = 'PAGA')::integer AS parcelas_pagas,
    count(*) FILTER (WHERE ps.status IN ('EM_ABERTO', 'PARCIAL'))::integer AS parcelas_abertas,
    count(*) FILTER (WHERE ps.atrasada)::integer AS parcelas_atrasadas,
    min(ps.vencimento) FILTER (WHERE ps.status IN ('EM_ABERTO', 'PARCIAL')) AS proximo_vencimento,
    max(ps.dias_atraso) AS dias_atraso,
    sum(ps.saldo) FILTER (WHERE ps.status IN ('EM_ABERTO', 'PARCIAL'))::bigint AS saldo,
    sum(ps.valor_principal - ps.pago_principal) FILTER (WHERE ps.status IN ('EM_ABERTO', 'PARCIAL'))::bigint AS saldo_principal,
    sum(ps.multa + ps.juros_atraso)::bigint AS encargos
  FROM public.parcelas_situacao ps
  WHERE ps.emprestimo_id = emp.id
) s ON true
LEFT JOIN LATERAL (
  SELECT sum(pg.valor)::bigint AS recebido
  FROM public.pagamentos pg
  WHERE pg.emprestimo_id = emp.id AND pg.estornado_em IS NULL
) r ON true
WHERE emp.excluido_em IS NULL;

REVOKE ALL ON public.parcelas_situacao, public.emprestimos_resumo FROM PUBLIC, anon;
GRANT SELECT ON public.parcelas_situacao, public.emprestimos_resumo TO authenticated;
GRANT EXECUTE ON FUNCTION public.calcular_encargos(bigint, date, date, bigint, text, bigint, numeric, numeric, date) TO authenticated;
