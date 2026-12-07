-- =============================================================================
-- Fim do teste grátis (2026-12-06)
--
-- Contas novas não ganham mais 5 dias grátis: nascem SEM_ASSINATURA e caem direto
-- na tela de planos. A venda passa a ter garantia de 7 dias (reembolso pela Cakto;
-- o webhook de reembolso já tira o acesso).
--
-- Quem já está em teste continua com os dias que tem (nada muda nas linhas atuais).
-- Compras feitas antes do cadastro e liberações manuais pendentes continuam sendo
-- aplicadas no cadastro, como antes.
-- =============================================================================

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
  -- Sem linha em assinaturas: situacao_acesso() responde SEM_ASSINATURA (sem acesso)
  -- até o pagamento ou uma liberação manual criarem a assinatura.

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

REVOKE ALL ON FUNCTION public.tg_novo_usuario() FROM PUBLIC, anon, authenticated;
