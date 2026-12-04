-- =============================================================================
-- AlfaJuros v2 — opção de usar ou não o Caixa (botão "Caixa" no Painel e
-- Configurações › Controle de caixa).
--
-- configuracoes.usar_caixa: PADRÃO DESLIGADO. true mostra o menu Caixa e o "Saldo em caixa"
-- no Painel. Desligado (false ou vazio) esconde. Os lançamentos automáticos (empréstimo
-- liberado, pagamento, brique) continuam sendo gravados, para o Caixa voltar completo
-- quando for ligado. Aceita NULL (= desligado) para backups antigos restaurarem sem erro.
-- Idempotente: pode ser executada de novo sem erro e sem desfazer a escolha de ninguém.
-- =============================================================================

ALTER TABLE public.configuracoes ADD COLUMN IF NOT EXISTS usar_caixa boolean DEFAULT false;
ALTER TABLE public.configuracoes ALTER COLUMN usar_caixa SET DEFAULT false;

-- Uma única vez: quem ganhou a coluna ligada (versão anterior desta migration) passa a desligado.
-- O comentário na coluna marca que isso já foi feito.
DO $$
BEGIN
  IF col_description('public.configuracoes'::regclass,
       (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.configuracoes'::regclass AND attname = 'usar_caixa'))
     IS DISTINCT FROM 'Mostra o Caixa. Padrão: desligado.' THEN
    UPDATE public.configuracoes SET usar_caixa = false;
    COMMENT ON COLUMN public.configuracoes.usar_caixa IS 'Mostra o Caixa. Padrão: desligado.';
  END IF;
END $$;

GRANT UPDATE (usar_caixa) ON public.configuracoes TO authenticated;
