-- ==============================================================================
-- MIGRATION: Exclusão Segura, Lógica (Soft Delete) e Atômica de Empréstimos
-- Data: 2026-11-23
-- Objetivo:
--   1. Adicionar colunas de soft delete (deleted_at, deleted_by, deletion_reason)
--      às tabelas vinculadas a empréstimos para preservar rastreabilidade e
--      auditoria sem manter dados órfãos nos cálculos financeiros.
--   2. Adicionar loan_id em cash_transactions para vínculo referencial exato
--      entre liberações/recebimentos de empréstimos e o fluxo de caixa.
--   3. Criar RPC transacional atômica public.delete_loan_safely(...) com
--      validação estrita de auth.uid(), propriedade user_id, permissão de perfil
--      (bloqueando COBRADOR), limpeza de referências e registro em audit_logs.
--   4. Atualizar register_loan_payment para gravar loan_id em cash_transactions
--      e bloquear pagamento em empréstimos/parcelas já excluídos.
-- ==============================================================================

BEGIN;

-- 1. Evolução aditiva de colunas (100% compatível com dados existentes)
ALTER TABLE IF EXISTS public.loans
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by UUID,
  ADD COLUMN IF NOT EXISTS deletion_reason TEXT;

ALTER TABLE IF EXISTS public.loan_installments
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by UUID,
  ADD COLUMN IF NOT EXISTS deletion_reason TEXT;

ALTER TABLE IF EXISTS public.payments
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by UUID,
  ADD COLUMN IF NOT EXISTS deletion_reason TEXT;

ALTER TABLE IF EXISTS public.collections
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by UUID,
  ADD COLUMN IF NOT EXISTS deletion_reason TEXT;

ALTER TABLE IF EXISTS public.cash_transactions
  ADD COLUMN IF NOT EXISTS loan_id TEXT,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by UUID,
  ADD COLUMN IF NOT EXISTS deletion_reason TEXT;

ALTER TABLE IF EXISTS public.notifications
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by UUID,
  ADD COLUMN IF NOT EXISTS deletion_reason TEXT;

-- 2. Índices de desempenho para filtros de registros ativos (deleted_at IS NULL) e cash -> loan
CREATE INDEX IF NOT EXISTS idx_loans_user_deleted_at ON public.loans(user_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_loan_installments_user_deleted_at ON public.loan_installments(user_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_payments_user_deleted_at ON public.payments(user_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_collections_user_deleted_at ON public.collections(user_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_cash_transactions_user_deleted_at ON public.cash_transactions(user_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_cash_transactions_loan_id_txt ON public.cash_transactions((loan_id::text));
CREATE INDEX IF NOT EXISTS idx_notifications_user_deleted_at ON public.notifications((user_id::text), deleted_at);

-- 3. Atualiza register_loan_payment para vincular cash_transactions.loan_id e recusar contrato excluído
CREATE OR REPLACE FUNCTION public.register_loan_payment(
  p_idempotency_key TEXT,
  p_payment_id TEXT,
  p_loan_id TEXT,
  p_installment_id TEXT,
  p_amount_paid NUMERIC,
  p_principal_paid NUMERIC,
  p_fine_paid NUMERIC,
  p_interest_paid NUMERIC,
  p_payment_method TEXT,
  p_client_name TEXT,
  p_operator_email TEXT,
  p_notes TEXT DEFAULT NULL,
  p_payment_type TEXT DEFAULT NULL,
  p_mark_as_paid BOOLEAN DEFAULT FALSE,
  p_next_due_date DATE DEFAULT NULL,
  p_fine_paid_days_delta INTEGER DEFAULT 0,
  p_receipt_number TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_current_uid UUID;
  v_existing_pay_id TEXT;
  v_existing_cash_id TEXT;
  v_inst RECORD;
  v_loan RECORD;
  v_pay_id_type TEXT;
  v_pay_loan_type TEXT;
  v_pay_inst_type TEXT;
  v_pay_uid_type TEXT;
  v_cash_id_type TEXT;
  v_cash_uid_type TEXT;
  v_cash_loan_type TEXT;
  v_eff_payment_id TEXT;
  v_eff_cash_id TEXT;
  v_safe_principal NUMERIC(12,2) := ROUND(COALESCE(p_principal_paid, 0), 2);
  v_safe_fine NUMERIC(12,2) := ROUND(COALESCE(p_fine_paid, 0), 2);
  v_safe_interest NUMERIC(12,2) := ROUND(COALESCE(p_interest_paid, 0), 2);
  v_safe_amount NUMERIC(12,2) := ROUND(COALESCE(p_amount_paid, 0), 2);
  v_effective_type TEXT := UPPER(COALESCE(NULLIF(TRIM(p_payment_type), ''), 'TOTAL'));
  v_valid_method TEXT;
  v_new_paid NUMERIC(12,2);
  v_new_fine_paid NUMERIC(12,2);
  v_new_interest_paid NUMERIC(12,2);
  v_new_fine_days INTEGER;
  v_new_due_date DATE;
  v_inst_status TEXT;
  v_all_paid BOOLEAN;
BEGIN
  v_current_uid := auth.uid();
  IF v_current_uid IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: operação requer usuário autenticado.' USING ERRCODE = '42501';
  END IF;

  IF v_safe_amount <= 0 THEN
    RAISE EXCEPTION 'Valor pago deve ser maior que zero (Informado: R$ %).', v_safe_amount USING ERRCODE = '22023';
  END IF;

  IF v_safe_principal < 0 OR v_safe_fine < 0 OR v_safe_interest < 0 THEN
    RAISE EXCEPTION 'Componentes do pagamento (principal, multa, juros) não podem ser negativos.' USING ERRCODE = '22023';
  END IF;

  IF ABS((v_safe_principal + v_safe_fine + v_safe_interest) - v_safe_amount) > 0.05 THEN
    RAISE EXCEPTION 'Inconsistência contábil: soma de principal (%), multa (%) e juros (%) difere do total pago (%).',
      v_safe_principal, v_safe_fine, v_safe_interest, v_safe_amount USING ERRCODE = '22023';
  END IF;

  v_valid_method := CASE
    WHEN UPPER(COALESCE(p_payment_method, '')) IN ('PIX', 'DINHEIRO', 'TRANSFERENCIA', 'DEBITO', 'CREDITO')
    THEN UPPER(p_payment_method)
    ELSE 'PIX'
  END;

  v_pay_id_type := (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'id');
  v_pay_loan_type := (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'loan_id');
  v_pay_inst_type := (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'installment_id');
  v_pay_uid_type := (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'user_id');
  v_cash_id_type := (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cash_transactions' AND column_name = 'id');
  v_cash_uid_type := (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cash_transactions' AND column_name = 'user_id');
  v_cash_loan_type := (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cash_transactions' AND column_name = 'loan_id');

  v_eff_payment_id := CASE
    WHEN v_pay_id_type = 'uuid' THEN public.deterministic_uuid_from_text(COALESCE(NULLIF(TRIM(p_payment_id), ''), gen_random_uuid()::text))::text
    ELSE COALESCE(
      NULLIF(TRIM(p_payment_id), ''),
      'pay_' || floor(extract(epoch from clock_timestamp()) * 1000)::bigint::text || '_' || substr(md5(gen_random_uuid()::text), 1, 8)
    )
  END;

  v_eff_cash_id := CASE
    WHEN v_cash_id_type = 'uuid' THEN public.deterministic_uuid_from_text('tx_' || v_eff_payment_id)::text
    ELSE 'tx_' || v_eff_payment_id
  END;

  IF (p_idempotency_key IS NOT NULL AND p_idempotency_key <> '') OR v_eff_payment_id <> '' THEN
    SELECT p.id::text INTO v_existing_pay_id
    FROM public.payments p
    WHERE p.user_id::text = v_current_uid::text
      AND p.deleted_at IS NULL
      AND (
        (p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' AND p.idempotency_key = p_idempotency_key)
        OR p.id::text = v_eff_payment_id
      )
    LIMIT 1;

    IF v_existing_pay_id IS NOT NULL THEN
      v_existing_cash_id := CASE
        WHEN v_cash_id_type = 'uuid' THEN public.deterministic_uuid_from_text('tx_' || v_existing_pay_id)::text
        ELSE 'tx_' || v_existing_pay_id
      END;
      RETURN jsonb_build_object(
        'success', true,
        'idempotent', true,
        'payment_id', v_existing_pay_id,
        'cash_transaction_id', v_existing_cash_id,
        'message', 'Pagamento já processado anteriormente.'
      );
    END IF;
  END IF;

  SELECT * INTO v_loan
  FROM public.loans
  WHERE id::text = p_loan_id::text
    AND user_id::text = v_current_uid::text
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Empréstimo % não encontrado, foi excluído ou pertence a outra conta.', p_loan_id USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inst
  FROM public.loan_installments
  WHERE id::text = p_installment_id::text
    AND loan_id::text = p_loan_id::text
    AND user_id::text = v_current_uid::text
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parcela % não encontrada para o contrato %.', p_installment_id, p_loan_id USING ERRCODE = '42501';
  END IF;

  IF v_inst.status = 'PAGA' THEN
    RAISE EXCEPTION 'A parcela #% do contrato #% já se encontra quitada.',
      COALESCE(v_inst.installment_number, v_inst.number, 1), v_loan.contract_number USING ERRCODE = '22023';
  END IF;

  IF v_inst.status = 'CANCELADA' THEN
    RAISE EXCEPTION 'Não é permitido registrar pagamento em parcela cancelada.' USING ERRCODE = '22023';
  END IF;

  EXECUTE format(
    $ins_pay$
      INSERT INTO public.payments (
        id, idempotency_key, receipt_number, contract_number,
        loan_id, installment_id, installment_number,
        client_name, amount, amount_paid, principal_paid, fine_paid, interest_paid,
        fine_days_cleared, payment_type, payment_method, payment_date,
        operator_email, user_id, notes
      ) VALUES (
        $1::%s, $2, $3, $4,
        $5::%s, $6::%s, $7,
        $8, $9, $9, $10, $11, $12,
        $13, $14, $15, NOW(),
        $16, $17::%s, $18
      )
    $ins_pay$,
    CASE WHEN v_pay_id_type = 'uuid' THEN 'uuid' ELSE 'text' END,
    CASE WHEN v_pay_loan_type = 'uuid' THEN 'uuid' ELSE 'text' END,
    CASE WHEN v_pay_inst_type = 'uuid' THEN 'uuid' ELSE 'text' END,
    CASE WHEN v_pay_uid_type = 'uuid' THEN 'uuid' ELSE 'text' END
  )
  USING
    v_eff_payment_id,
    NULLIF(TRIM(COALESCE(p_idempotency_key, '')), ''),
    p_receipt_number,
    v_loan.contract_number,
    CASE WHEN v_pay_loan_type = 'uuid' THEN public.deterministic_uuid_from_text(p_loan_id)::text ELSE p_loan_id END,
    CASE WHEN v_pay_inst_type = 'uuid' THEN public.deterministic_uuid_from_text(p_installment_id)::text ELSE p_installment_id END,
    COALESCE(v_inst.installment_number, v_inst.number, 1),
    COALESCE(NULLIF(TRIM(p_client_name), ''), v_loan.client_name, 'Cliente'),
    v_safe_amount,
    v_safe_principal,
    v_safe_fine,
    v_safe_interest,
    CASE WHEN v_safe_fine > 0 THEN GREATEST(0, COALESCE(p_fine_paid_days_delta, 0)) ELSE 0 END,
    v_effective_type,
    v_valid_method,
    COALESCE(NULLIF(TRIM(p_operator_email), ''), 'operador@alfajuros.com.br'),
    v_current_uid::text,
    p_notes;

  v_new_paid := ROUND(COALESCE(v_inst.paid_amount, 0) + v_safe_principal, 2);
  v_new_fine_paid := ROUND(COALESCE(v_inst.fine_paid_amount, 0) + v_safe_fine, 2);
  v_new_interest_paid := ROUND(COALESCE(v_inst.interest_paid_amount, 0) + v_safe_interest, 2);
  v_new_fine_days := COALESCE(v_inst.fine_paid_days, 0)
    + CASE WHEN v_safe_fine > 0 THEN GREATEST(0, COALESCE(p_fine_paid_days_delta, 0)) ELSE 0 END;
  v_new_due_date := v_inst.due_date;

  IF v_effective_type = 'APENAS_MULTA' THEN
    v_inst_status := CASE
      WHEN v_new_paid >= COALESCE(v_inst.amount, 0) AND COALESCE(v_inst.amount, 0) > 0 THEN 'PAGA'
      WHEN v_new_paid > 0 THEN 'PARCIAL'
      ELSE 'EM_ABERTO'
    END;
  ELSIF v_effective_type IN ('APENAS_JUROS', 'MULTA_E_JUROS') THEN
    v_new_due_date := COALESCE(p_next_due_date, (COALESCE(v_inst.due_date, CURRENT_DATE) + INTERVAL '1 month')::date);
    v_inst_status := CASE WHEN v_new_paid > 0 THEN 'PARCIAL' ELSE 'EM_ABERTO' END;
  ELSIF COALESCE(p_mark_as_paid, FALSE) OR (v_new_paid >= COALESCE(v_inst.amount, 0) AND COALESCE(v_inst.amount, 0) > 0) THEN
    v_inst_status := 'PAGA';
  ELSIF v_new_paid > 0 THEN
    v_inst_status := 'PARCIAL';
  ELSE
    v_inst_status := COALESCE(v_inst.status, 'EM_ABERTO');
  END IF;

  UPDATE public.loan_installments
  SET due_date = v_new_due_date,
      paid_amount = v_new_paid,
      fine_paid_amount = v_new_fine_paid,
      fine_paid_days = v_new_fine_days,
      interest_paid_amount = v_new_interest_paid,
      last_fine_paid_date = CASE
        WHEN v_safe_fine > 0 OR v_effective_type IN ('APENAS_MULTA', 'APENAS_JUROS', 'MULTA_E_JUROS')
        THEN CURRENT_DATE
        ELSE last_fine_paid_date
      END,
      status = v_inst_status,
      paid_at = CASE
        WHEN v_inst_status = 'PAGA' THEN NOW()
        WHEN v_inst_status = 'PARCIAL' THEN COALESCE(paid_at, NOW())
        ELSE paid_at
      END,
      payment_date = CASE WHEN v_inst_status = 'PAGA' THEN CURRENT_DATE ELSE payment_date END,
      updated_at = NOW()
  WHERE id::text = p_installment_id::text
    AND user_id::text = v_current_uid::text
    AND deleted_at IS NULL;

  SELECT (
    EXISTS (
      SELECT 1 FROM public.loan_installments
      WHERE loan_id::text = p_loan_id::text AND user_id::text = v_current_uid::text AND deleted_at IS NULL AND status = 'PAGA'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.loan_installments
      WHERE loan_id::text = p_loan_id::text AND user_id::text = v_current_uid::text AND deleted_at IS NULL AND status NOT IN ('PAGA', 'CANCELADA')
    )
  ) INTO v_all_paid;

  UPDATE public.loans
  SET status = CASE WHEN v_all_paid THEN 'QUITADO' ELSE status END,
      updated_at = NOW()
  WHERE id::text = p_loan_id::text
    AND user_id::text = v_current_uid::text
    AND deleted_at IS NULL;

  EXECUTE format(
    $ins_cash$
      INSERT INTO public.cash_transactions (
        id, type, category, amount, description, operator_email, date, client_name, payment_method, origin, loan_id, user_id
      ) VALUES (
        $1::%s, 'ENTRADA', 'PAGAMENTO_PARCELA', $2, $3, $4, NOW(), $5, $6, 'EMPRESTIMO', $7::%s, $8::%s
      )
      ON CONFLICT (id) DO NOTHING
    $ins_cash$,
    CASE WHEN v_cash_id_type = 'uuid' THEN 'uuid' ELSE 'text' END,
    CASE WHEN v_cash_loan_type = 'uuid' THEN 'uuid' ELSE 'text' END,
    CASE WHEN v_cash_uid_type = 'uuid' THEN 'uuid' ELSE 'text' END
  )
  USING
    v_eff_cash_id,
    v_safe_amount,
    'Pagamento Parcela ' || COALESCE(v_inst.installment_number, v_inst.number, 1) || ' - ' ||
      COALESCE(NULLIF(TRIM(p_client_name), ''), v_loan.client_name, 'Cliente') ||
      ' (Contrato #' || v_loan.contract_number || ')',
    COALESCE(NULLIF(TRIM(p_operator_email), ''), 'operador@alfajuros.com.br'),
    COALESCE(NULLIF(TRIM(p_client_name), ''), v_loan.client_name, 'Cliente'),
    v_valid_method,
    CASE WHEN v_cash_loan_type = 'uuid' THEN public.deterministic_uuid_from_text(p_loan_id)::text ELSE p_loan_id END,
    v_current_uid::text;

  RETURN jsonb_build_object(
    'success', true,
    'idempotent', false,
    'payment_id', v_eff_payment_id,
    'cash_transaction_id', v_eff_cash_id,
    'installment_status', v_inst_status,
    'paid_amount', v_new_paid,
    'fine_paid_amount', v_new_fine_paid,
    'interest_paid_amount', v_new_interest_paid,
    'due_date', v_new_due_date,
    'loan_status', CASE WHEN v_all_paid THEN 'QUITADO' ELSE v_loan.status END
  );
END;
$$;

-- 4. RPC Atômica de Exclusão Lógica (Soft Delete) de Empréstimo e Vínculos Financeiros
CREATE OR REPLACE FUNCTION public.delete_loan_safely(
  p_loan_id TEXT,
  p_reason TEXT DEFAULT NULL,
  p_operator_email TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_current_uid UUID;
  v_user_role TEXT;
  v_user_email TEXT;
  v_loan RECORD;
  v_now TIMESTAMPTZ := NOW();
  v_clean_reason TEXT := NULLIF(TRIM(COALESCE(p_reason, '')), '');
  v_inst_ids TEXT[] := ARRAY[]::TEXT[];
  v_payment_ids TEXT[] := ARRAY[]::TEXT[];
  v_payment_cash_ids TEXT[] := ARRAY[]::TEXT[];
  v_deleted_cash_ids TEXT[] := ARRAY[]::TEXT[];
  v_escaped_contract TEXT := '';
  v_deleted_installments INTEGER := 0;
  v_deleted_payments INTEGER := 0;
  v_deleted_collections INTEGER := 0;
  v_deleted_cash INTEGER := 0;
  v_deleted_notifications INTEGER := 0;
  v_audit_uid_type TEXT;
  v_audit_details TEXT;
BEGIN
  -- 4.1 Autenticação obrigatória
  v_current_uid := auth.uid();
  IF v_current_uid IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: operação requer usuário autenticado.' USING ERRCODE = '42501';
  END IF;

  IF p_loan_id IS NULL OR TRIM(p_loan_id) = '' THEN
    RAISE EXCEPTION 'Identificador do empréstimo é obrigatório.' USING ERRCODE = '22023';
  END IF;

  -- 4.2 Verificação de permissão de perfil (COBRADOR não pode excluir empréstimos)
  SELECT UPPER(TRIM(COALESCE(role, 'OPERADOR'))), email
  INTO v_user_role, v_user_email
  FROM public.profiles
  WHERE id = v_current_uid
  LIMIT 1;

  IF COALESCE(v_user_role, 'OPERADOR') NOT IN ('ADMIN', 'GERENTE', 'OPERADOR') THEN
    RAISE EXCEPTION 'Acesso negado: perfil % não possui permissão para excluir empréstimos.', v_user_role USING ERRCODE = '42501';
  END IF;

  -- 4.3 Bloqueio exclusivo (FOR UPDATE) e validação de propriedade (user_id)
  SELECT * INTO v_loan
  FROM public.loans
  WHERE id::text = p_loan_id::text
    AND user_id::text = v_current_uid::text
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    IF EXISTS (
      SELECT 1 FROM public.loans
      WHERE id::text = p_loan_id::text
        AND user_id::text = v_current_uid::text
        AND deleted_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Este empréstimo já foi excluído anteriormente.' USING ERRCODE = 'P0002';
    END IF;

    RAISE EXCEPTION 'Acesso negado: empréstimo % não encontrado nesta conta ou pertence a outra conta.', p_loan_id USING ERRCODE = '42501';
  END IF;

  -- 4.4 Coleta de IDs de parcelas e pagamentos vinculados antes da marcação lógica
  SELECT COALESCE(ARRAY_AGG(id::text), ARRAY[]::TEXT[])
  INTO v_inst_ids
  FROM public.loan_installments
  WHERE loan_id::text = p_loan_id::text
    AND user_id::text = v_current_uid::text
    AND deleted_at IS NULL;

  SELECT COALESCE(ARRAY_AGG(id::text), ARRAY[]::TEXT[])
  INTO v_payment_ids
  FROM public.payments
  WHERE loan_id::text = p_loan_id::text
    AND user_id::text = v_current_uid::text
    AND deleted_at IS NULL;

  IF COALESCE(array_length(v_payment_ids, 1), 0) > 0 THEN
    SELECT COALESCE(ARRAY_AGG(cand_id), ARRAY[]::TEXT[])
    INTO v_payment_cash_ids
    FROM (
      SELECT ('tx_' || pid) AS cand_id FROM unnest(v_payment_ids) AS pid
      UNION
      SELECT public.deterministic_uuid_from_text('tx_' || pid)::text AS cand_id FROM unnest(v_payment_ids) AS pid
    ) sub;
  END IF;

  v_escaped_contract := regexp_replace(
    COALESCE(TRIM(v_loan.contract_number), ''),
    '([.*+?^${}()|\[\]\\])',
    '\\\1',
    'g'
  );

  -- 4.5 Soft delete das parcelas do empréstimo
  UPDATE public.loan_installments
  SET deleted_at = v_now,
      deleted_by = v_current_uid,
      deletion_reason = v_clean_reason,
      updated_at = v_now
  WHERE loan_id::text = p_loan_id::text
    AND user_id::text = v_current_uid::text
    AND deleted_at IS NULL;
  GET DIAGNOSTICS v_deleted_installments = ROW_COUNT;

  -- 4.6 Soft delete dos pagamentos vinculados (totais, parciais, juros e multas)
  UPDATE public.payments
  SET deleted_at = v_now,
      deleted_by = v_current_uid,
      deletion_reason = v_clean_reason
  WHERE loan_id::text = p_loan_id::text
    AND user_id::text = v_current_uid::text
    AND deleted_at IS NULL;
  GET DIAGNOSTICS v_deleted_payments = ROW_COUNT;

  -- 4.7 Soft delete do histórico de cobranças do empréstimo
  UPDATE public.collections
  SET deleted_at = v_now,
      deleted_by = v_current_uid,
      deletion_reason = v_clean_reason
  WHERE loan_id::text = p_loan_id::text
    AND user_id::text = v_current_uid::text
    AND deleted_at IS NULL;
  GET DIAGNOSTICS v_deleted_collections = ROW_COUNT;

  -- 4.8 Soft delete das movimentações de caixa vinculadas exclusivamente a este empréstimo
  WITH updated_cash AS (
    UPDATE public.cash_transactions
    SET deleted_at = v_now,
        deleted_by = v_current_uid,
        deletion_reason = v_clean_reason
    WHERE user_id::text = v_current_uid::text
      AND deleted_at IS NULL
      AND (
        loan_id::text = p_loan_id::text
        OR (
          COALESCE(array_length(v_payment_cash_ids, 1), 0) > 0
          AND id::text = ANY(v_payment_cash_ids)
        )
        OR (
          loan_id IS NULL
          AND COALESCE(origin, 'EMPRESTIMO') = 'EMPRESTIMO'
          AND v_escaped_contract <> ''
          AND description ~ ('Contrato #' || v_escaped_contract || '([^0-9A-Za-z_-]|$)')
          AND (
            client_name IS NULL
            OR TRIM(client_name) = ''
            OR LOWER(TRIM(client_name)) = LOWER(TRIM(COALESCE(v_loan.client_name, '')))
          )
        )
      )
    RETURNING id::text
  )
  SELECT COALESCE(ARRAY_AGG(id), ARRAY[]::TEXT[]), COUNT(*)
  INTO v_deleted_cash_ids, v_deleted_cash
  FROM updated_cash;

  -- 4.9 Soft delete de notificações específicas do empréstimo ou suas parcelas
  UPDATE public.notifications
  SET deleted_at = v_now,
      deleted_by = v_current_uid,
      deletion_reason = v_clean_reason
  WHERE user_id::text = v_current_uid::text
    AND deleted_at IS NULL
    AND (
      entity_id::text = p_loan_id::text
      OR (
        COALESCE(array_length(v_inst_ids, 1), 0) > 0
        AND entity_id::text = ANY(v_inst_ids)
      )
      OR metadata->>'loan_id' = p_loan_id::text
    );
  GET DIAGNOSTICS v_deleted_notifications = ROW_COUNT;

  -- 4.10 Limpa ponteiros órfãos de acordos/renegociações em contratos ativos da mesma conta
  UPDATE public.loans
  SET renegotiated_to_loan_id = CASE WHEN renegotiated_to_loan_id::text = p_loan_id::text THEN NULL ELSE renegotiated_to_loan_id END,
      renegotiated_to_agreement_id = CASE WHEN renegotiated_to_agreement_id::text = p_loan_id::text THEN NULL ELSE renegotiated_to_agreement_id END,
      renegotiated_to_contract_number = CASE
        WHEN renegotiated_to_loan_id::text = p_loan_id::text OR renegotiated_to_agreement_id::text = p_loan_id::text
        THEN NULL
        ELSE renegotiated_to_contract_number
      END,
      updated_at = v_now
  WHERE user_id::text = v_current_uid::text
    AND deleted_at IS NULL
    AND (
      renegotiated_to_loan_id::text = p_loan_id::text
      OR renegotiated_to_agreement_id::text = p_loan_id::text
      OR (v_loan.is_agreement IS TRUE AND v_loan.original_loan_id IS NOT NULL AND id::text = v_loan.original_loan_id::text)
    );

  -- 4.11 Soft delete do registro principal do empréstimo
  UPDATE public.loans
  SET deleted_at = v_now,
      deleted_by = v_current_uid,
      deletion_reason = v_clean_reason,
      updated_at = v_now
  WHERE id::text = p_loan_id::text
    AND user_id::text = v_current_uid::text
    AND deleted_at IS NULL;

  -- 4.12 Registro imutável na trilha de auditoria
  v_audit_details := format(
    'Contrato #%s (%s) — Valor original: R$ %s | Parcelas excluídas: %s | Pagamentos excluídos: %s | Lançamentos de caixa estornados: %s | Usuário: %s | Data/Hora: %s%s',
    COALESCE(v_loan.contract_number, p_loan_id),
    COALESCE(v_loan.client_name, 'Cliente'),
    TO_CHAR(COALESCE(NULLIF(v_loan.released_amount, 0), v_loan.requested_amount, 0), 'FM999999990.00'),
    v_deleted_installments,
    v_deleted_payments,
    v_deleted_cash,
    COALESCE(NULLIF(TRIM(p_operator_email), ''), v_user_email, v_current_uid::text),
    TO_CHAR(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    CASE WHEN v_clean_reason IS NOT NULL THEN ' | Motivo: ' || v_clean_reason ELSE '' END
  );

  v_audit_uid_type := (
    SELECT data_type FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'audit_logs' AND column_name = 'user_id'
  );

  EXECUTE format(
    $ins_audit$
      INSERT INTO public.audit_logs (
        user_id, user_email, category, action, target_id, target_name, details, created_at
      ) VALUES (
        $1::%s, $2, 'EMPRESTIMOS', 'EXCLUSAO_EMPRESTIMO', $3, $4, $5, $6
      )
    $ins_audit$,
    CASE WHEN v_audit_uid_type = 'uuid' THEN 'uuid' ELSE 'text' END
  )
  USING
    v_current_uid::text,
    COALESCE(NULLIF(TRIM(p_operator_email), ''), v_user_email, 'operador@alfajuros.com.br'),
    p_loan_id,
    COALESCE(v_loan.client_name, 'Cliente'),
    v_audit_details,
    v_now;

  RETURN jsonb_build_object(
    'success', true,
    'soft_deleted', true,
    'loan_id', p_loan_id,
    'contract_number', v_loan.contract_number,
    'client_name', v_loan.client_name,
    'deleted_at', v_now,
    'deleted_installments', v_deleted_installments,
    'deleted_payments', v_deleted_payments,
    'deleted_collections', v_deleted_collections,
    'deleted_cash_transactions', v_deleted_cash,
    'cash_transaction_ids', to_jsonb(COALESCE(v_deleted_cash_ids, ARRAY[]::TEXT[])),
    'deleted_notifications', v_deleted_notifications
  );
END;
$$;

-- 5. Grants estritos (bloqueia PUBLIC e anon)
REVOKE ALL ON FUNCTION public.register_loan_payment(TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, DATE, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_loan_payment(TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, DATE, INTEGER, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.delete_loan_safely(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_loan_safely(TEXT, TEXT, TEXT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
