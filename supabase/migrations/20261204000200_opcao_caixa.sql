-- =============================================================================
-- AlfaJuros v2 — opção de usar ou não o Caixa (Configurações › Controle de caixa).
--
-- configuracoes.usar_caixa: true (padrão) mostra o menu Caixa e o "Saldo em caixa" no Painel;
-- false esconde. Os lançamentos automáticos (empréstimo liberado, pagamento, brique) continuam
-- sendo gravados, para o Caixa voltar completo se a opção for ligada de novo.
-- Aceita NULL (= ligado) para backups antigos, que não têm a coluna, restaurarem sem erro.
-- Idempotente: pode ser executada de novo sem erro.
-- =============================================================================

ALTER TABLE public.configuracoes ADD COLUMN IF NOT EXISTS usar_caixa boolean DEFAULT true;

GRANT UPDATE (usar_caixa) ON public.configuracoes TO authenticated;
