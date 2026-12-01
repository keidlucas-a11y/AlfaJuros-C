-- =============================================================================
-- PASSO 1 — CONFERIR (só leitura, não apaga nada)
--
-- Mostra tudo que o passo 2 vai apagar: o "Cliente Teste (Claude)" da conta
-- lucaskeid@icloud.com e tudo que é dele. Confira a lista antes de rodar o passo 2.
-- =============================================================================

WITH dono AS (
  SELECT id FROM auth.users WHERE lower(email) = lower('lucaskeid@icloud.com')
),
cli AS (
  SELECT c.id, c.nome FROM public.clientes c, dono WHERE c.owner_id = dono.id AND c.nome = 'Cliente Teste (Claude)'
),
emp AS (
  SELECT e.* FROM public.emprestimos e JOIN cli ON e.cliente_id = cli.id
)
SELECT 1 AS ordem, 'Cliente' AS item, count(*)::text AS quantidade, string_agg(nome, ', ') AS detalhe FROM cli
UNION ALL
SELECT 2, 'Contratos e acordos', count(*)::text,
       string_agg(CASE WHEN tipo = 'ACORDO' THEN 'Acordo' ELSE 'Contrato' END || ' nº ' || numero || ' (' || status || ')', ', ' ORDER BY numero)
FROM emp
UNION ALL
SELECT 3, 'Parcelas', count(*)::text, NULL FROM public.parcelas p JOIN emp ON p.emprestimo_id = emp.id
UNION ALL
SELECT 4, 'Pagamentos', count(*)::text, NULL FROM public.pagamentos p JOIN emp ON p.emprestimo_id = emp.id
UNION ALL
SELECT 5, 'Lançamentos do caixa', count(*)::text,
       string_agg(l.descricao || ' (' || CASE WHEN l.tipo = 'SAIDA' THEN '-' ELSE '+' END || to_char(l.valor / 100.0, 'FM999G999G990D00') || ')', ' | ')
FROM public.lancamentos_caixa l
WHERE l.emprestimo_id IN (SELECT id FROM emp) OR l.cliente_id IN (SELECT id FROM cli)
UNION ALL
SELECT 6, 'Cobranças registradas', count(*)::text, NULL FROM public.cobranca_registros r WHERE r.cliente_id IN (SELECT id FROM cli)
UNION ALL
SELECT 7, 'Vendas do brique para ele (bloqueiam a remoção)', count(*)::text, NULL FROM public.brique_vendas v WHERE v.cliente_id IN (SELECT id FROM cli)
UNION ALL
SELECT 8, 'Outros clientes da conta (NÃO serão apagados)', count(*)::text, NULL
FROM public.clientes c, dono WHERE c.owner_id = dono.id AND c.id NOT IN (SELECT id FROM cli)
ORDER BY ordem;
