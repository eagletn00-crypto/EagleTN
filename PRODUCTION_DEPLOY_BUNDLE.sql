BEGIN;
-- 1. Fix Partner Update RLS Policy (Remove invalid OLD reference; protect columns via Trigger)
DROP POLICY IF EXISTS "partner_update_store_order" ON public.orders;
CREATE POLICY "partner_update_store_order"
ON public.orders FOR UPDATE
USING (
  EXISTS (
    SELECT 1 FROM public.partners p
    WHERE p.id = orders.partner_id
      AND (p.owner_id = auth.uid() OR p.id = auth.uid())
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.partners p
    WHERE p.id = orders.partner_id
      AND (p.owner_id = auth.uid() OR p.id = auth.uid())
  )
);

-- 2. Trigger to prevent Partners from mutating financial/identity columns on orders
CREATE OR REPLACE FUNCTION public.guard_order_immutable_columns()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('role', true) <> 'service_role' AND NOT public.is_admin_user() THEN
    IF NEW.partner_id IS DISTINCT FROM OLD.partner_id
       OR NEW.client_id IS DISTINCT FROM OLD.client_id
       OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
       OR NEW.total_amount IS DISTINCT FROM OLD.total_amount THEN
      RAISE EXCEPTION 'Modification des colonnes financières ou identifiants interdite';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_order_immutable_columns ON public.orders;
CREATE TRIGGER trg_guard_order_immutable_columns
BEFORE UPDATE ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.guard_order_immutable_columns();

-- 3. Hardened Atomic RPC with Auth Check, Cash Limit Guard, and Server-Side PIN Verification
CREATE OR REPLACE FUNCTION public.update_order_status_safe(
  p_order_id uuid,
  p_new_status text,
  p_driver_id uuid DEFAULT NULL::uuid,
  p_pin_code text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_driver public.drivers%ROWTYPE;
  v_current_status text;
  v_target_driver_id uuid;
  v_new_status_enum public.order_status_enum;
  v_caller_uid uuid := auth.uid();
  v_is_admin boolean := COALESCE(public.is_admin_user(), false);
  v_is_partner boolean := false;
  v_is_driver boolean := false;
BEGIN
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'Session non authentifiée';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Identifiant de commande requis';
  END IF;

  v_new_status_enum := p_new_status::public.order_status_enum;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Commande introuvable: %', p_order_id;
  END IF;

  v_current_status := v_order.status::text;

  -- Check Caller Role Authorization
  SELECT EXISTS (
    SELECT 1 FROM public.partners p
    WHERE p.id = v_order.partner_id
      AND (p.owner_id = v_caller_uid OR p.id = v_caller_uid)
  ) INTO v_is_partner;

  SELECT * INTO v_driver
  FROM public.drivers d
  WHERE (d.user_id = v_caller_uid OR d.id = v_caller_uid)
  LIMIT 1;

  v_is_driver := (v_driver.id IS NOT NULL);

  IF NOT (v_is_admin OR v_is_partner OR v_is_driver OR (v_order.client_id = v_caller_uid AND p_new_status = 'cancelled' AND v_current_status = 'pending')) THEN
    RAISE EXCEPTION 'Accès refusé pour cette transition de commande';
  END IF;

  -- Validate State Machine Transition
  IF NOT public.validate_order_status_transition(v_current_status, p_new_status) THEN
    RAISE EXCEPTION 'Transition non autorisée de % vers %', v_current_status, p_new_status;
  END IF;

  -- Driver Assignment & Cash Limit Enforcement
  IF v_is_driver AND NOT v_is_admin THEN
    IF COALESCE(v_driver.is_frozen, false) THEN
      RAISE EXCEPTION 'Compte livreur suspendu. Veuillez contacter le support.';
    END IF;

    IF p_new_status = 'on_the_way' AND COALESCE(v_driver.current_cash_balance, 0) >= COALESCE(v_driver.max_cash_threshold, 300) THEN
      RAISE EXCEPTION 'Plafond espèces atteint (% DT). Versement requis avant toute nouvelle course.', v_driver.max_cash_threshold;
    END IF;

    IF v_order.driver_id IS NOT NULL AND v_order.driver_id <> v_driver.id AND v_order.driver_id <> v_caller_uid THEN
      RAISE EXCEPTION 'Commande déjà assignée à un autre livreur';
    END IF;

    v_target_driver_id := COALESCE(v_order.driver_id, v_driver.id);
  ELSE
    v_target_driver_id := COALESCE(p_driver_id, v_order.driver_id);
  END IF;

  -- Server-Side PIN Verification on Delivery
  IF p_new_status = 'delivered' AND NOT v_is_admin THEN
    IF v_order.pin_code IS NOT NULL AND TRIM(v_order.pin_code) <> '' THEN
      IF p_pin_code IS NULL OR TRIM(p_pin_code) <> TRIM(v_order.pin_code) THEN
        RAISE EXCEPTION 'Code PIN de livraison invalide';
      END IF;
    END IF;
  END IF;

  UPDATE public.orders
  SET
    status = v_new_status_enum,
    driver_id = v_target_driver_id,
    status_updated_at = NOW(),
    updated_at = NOW()
  WHERE id = p_order_id;

  -- Update Driver Cash Balance Atomically on COD Delivery
  IF p_new_status = 'delivered' AND v_target_driver_id IS NOT NULL THEN
    UPDATE public.drivers
    SET current_cash_balance = COALESCE(current_cash_balance, 0) + COALESCE(v_order.total_amount, 0),
        updated_at = NOW()
    WHERE id = v_target_driver_id OR user_id = v_target_driver_id;
  END IF;

  IF to_regclass('public.order_status_history') IS NOT NULL THEN
    INSERT INTO public.order_status_history (id, order_id, status, actor_id, notes, changed_at)
    VALUES (
      gen_random_uuid(),
      p_order_id,
      v_new_status_enum,
      v_caller_uid,
      'driver_id=' || COALESCE(v_target_driver_id::text, 'none'),
      NOW()
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', p_order_id,
    'previous_status', v_current_status,
    'new_status', p_new_status,
    'driver_id', v_target_driver_id
  );
END;
$$;

-- 1. Add commission_rate to partners if missing (default 15%)
ALTER TABLE public.partners
ADD COLUMN IF NOT EXISTS commission_rate NUMERIC(5, 4) NOT NULL DEFAULT 0.1500;

-- 2. Immutable Double-Entry Financial Ledger (TND 3 decimal precision)
CREATE TABLE IF NOT EXISTS public.financial_ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES public.orders(id) ON DELETE RESTRICT,
  driver_id UUID REFERENCES public.drivers(id) ON DELETE RESTRICT,
  partner_id UUID REFERENCES public.partners(id) ON DELETE RESTRICT,
  entry_type TEXT NOT NULL CHECK (entry_type IN (
    'cod_collected',
    'driver_fee_earned',
    'partner_net_payable',
    'platform_commission',
    'driver_cash_remittance',
    'partner_payout_settled'
  )),
  amount_tnd NUMERIC(12, 3) NOT NULL CHECK (amount_tnd >= 0),
  direction TEXT NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
  notes TEXT,
  created_by UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent UPDATE or DELETE on financial_ledger_entries (Append-Only Audit Trail)
CREATE OR REPLACE FUNCTION public.prevent_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Le grand livre financier est immuable (modification ou suppression interdite)';
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_ledger ON public.financial_ledger_entries;
CREATE TRIGGER trg_immutable_ledger
BEFORE UPDATE OR DELETE ON public.financial_ledger_entries
FOR EACH ROW
EXECUTE FUNCTION public.prevent_ledger_mutation();

-- Enable RLS on financial_ledger_entries
ALTER TABLE public.financial_ledger_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ledger_select_authorized" ON public.financial_ledger_entries;
CREATE POLICY "ledger_select_authorized"
ON public.financial_ledger_entries FOR SELECT
USING (
  COALESCE(public.is_admin_user(), false)
  OR EXISTS (SELECT 1 FROM public.drivers d WHERE d.id = financial_ledger_entries.driver_id AND (d.user_id = auth.uid() OR d.id = auth.uid()))
  OR EXISTS (SELECT 1 FROM public.partners p WHERE p.id = financial_ledger_entries.partner_id AND (p.owner_id = auth.uid() OR p.id = auth.uid()))
);

-- 3. Driver Cash Remittance / Settlement Table
CREATE TABLE IF NOT EXISTS public.driver_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id UUID NOT NULL REFERENCES public.drivers(id) ON DELETE RESTRICT,
  amount_tnd NUMERIC(12, 3) NOT NULL CHECK (amount_tnd > 0),
  settled_by UUID NOT NULL DEFAULT auth.uid(),
  reference_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.driver_settlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "settlements_select_authorized" ON public.driver_settlements;
CREATE POLICY "settlements_select_authorized"
ON public.driver_settlements FOR SELECT
USING (
  COALESCE(public.is_admin_user(), false)
  OR EXISTS (SELECT 1 FROM public.drivers d WHERE d.id = driver_settlements.driver_id AND (d.user_id = auth.uid() OR d.id = auth.uid()))
);

-- 4. Atomic Trigger to Post COD Ledger Entries upon Order Delivery
CREATE OR REPLACE FUNCTION public.post_cod_ledger_on_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total NUMERIC(12, 3) := COALESCE(NEW.total_amount, 0);
  v_delivery_fee NUMERIC(12, 3) := COALESCE(NEW.delivery_fee, 0);
  v_subtotal NUMERIC(12, 3) := COALESCE(NEW.subtotal, GREATEST(v_total - v_delivery_fee, 0));
  v_comm_rate NUMERIC(5, 4) := 0.1500;
  v_commission NUMERIC(12, 3);
  v_partner_net NUMERIC(12, 3);
BEGIN
  IF NEW.status::text = 'delivered' AND OLD.status::text IS DISTINCT FROM 'delivered' THEN
    -- Idempotency check: prevent duplicate ledger entries for same order
    IF EXISTS (SELECT 1 FROM public.financial_ledger_entries WHERE order_id = NEW.id AND entry_type = 'cod_collected') THEN
      RETURN NEW;
    END IF;

    SELECT COALESCE(commission_rate, 0.1500) INTO v_comm_rate
    FROM public.partners
    WHERE id = NEW.partner_id;

    v_commission := ROUND(v_subtotal * v_comm_rate, 3);
    v_partner_net := GREATEST(v_subtotal - v_commission, 0);

    -- A. Driver collected full COD cash (Liability owed to platform)
    IF NEW.driver_id IS NOT NULL AND v_total > 0 THEN
      INSERT INTO public.financial_ledger_entries (order_id, driver_id, partner_id, entry_type, amount_tnd, direction, notes)
      VALUES (NEW.id, NEW.driver_id, NEW.partner_id, 'cod_collected', v_total, 'DEBIT', 'Encaissement COD client');
    END IF;

    -- B. Driver earned delivery fee
    IF NEW.driver_id IS NOT NULL AND v_delivery_fee > 0 THEN
      INSERT INTO public.financial_ledger_entries (order_id, driver_id, partner_id, entry_type, amount_tnd, direction, notes)
      VALUES (NEW.id, NEW.driver_id, NEW.partner_id, 'driver_fee_earned', v_delivery_fee, 'CREDIT', 'Frais de livraison acquis');
    END IF;

    -- C. Partner net payable
    IF NEW.partner_id IS NOT NULL AND v_partner_net > 0 THEN
      INSERT INTO public.financial_ledger_entries (order_id, driver_id, partner_id, entry_type, amount_tnd, direction, notes)
      VALUES (NEW.id, NEW.driver_id, NEW.partner_id, 'partner_net_payable', v_partner_net, 'CREDIT', 'Part nette partenaire');
    END IF;

    -- D. Platform commission
    IF v_commission > 0 THEN
      INSERT INTO public.financial_ledger_entries (order_id, driver_id, partner_id, entry_type, amount_tnd, direction, notes)
      VALUES (NEW.id, NEW.driver_id, NEW.partner_id, 'platform_commission', v_commission, 'CREDIT', 'Commission plateforme Eagle');
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_post_cod_ledger_on_delivery ON public.orders;
CREATE TRIGGER trg_post_cod_ledger_on_delivery
AFTER UPDATE OF status ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.post_cod_ledger_on_delivery();

-- 5. Admin RPC to Settle Driver Cash Remittance
CREATE OR REPLACE FUNCTION public.admin_settle_driver_cash(
  p_driver_id UUID,
  p_amount_tnd NUMERIC,
  p_note TEXT DEFAULT 'Versement caisse agence'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_driver public.drivers%ROWTYPE;
  v_settled NUMERIC(12, 3) := ROUND(p_amount_tnd, 3);
BEGIN
  IF NOT COALESCE(public.is_admin_user(), false) THEN
    RAISE EXCEPTION 'Action réservée aux administrateurs';
  END IF;

  IF v_settled <= 0 THEN
    RAISE EXCEPTION 'Le montant du versement doit être supérieur à 0 DT';
  END IF;

  SELECT * INTO v_driver FROM public.drivers WHERE id = p_driver_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Livreur introuvable';
  END IF;

  IF v_settled > COALESCE(v_driver.current_cash_balance, 0) THEN
    RAISE EXCEPTION 'Montant supérieur au solde espèces actuel du livreur (% DT)', v_driver.current_cash_balance;
  END IF;

  INSERT INTO public.driver_settlements (driver_id, amount_tnd, settled_by, reference_note)
  VALUES (p_driver_id, v_settled, auth.uid(), p_note);

  INSERT INTO public.financial_ledger_entries (driver_id, entry_type, amount_tnd, direction, notes)
  VALUES (p_driver_id, 'driver_cash_remittance', v_settled, 'CREDIT', p_note);

  UPDATE public.drivers
  SET current_cash_balance = GREATEST(COALESCE(current_cash_balance, 0) - v_settled, 0),
      updated_at = NOW()
  WHERE id = p_driver_id;

  RETURN jsonb_build_object(
    'success', true,
    'driver_id', p_driver_id,
    'settled_amount', v_settled,
    'remaining_cash_balance', GREATEST(COALESCE(v_driver.current_cash_balance, 0) - v_settled, 0)
  );
END;
$$;

-- 1. Anti-Spam & Order Rate-Limiting Trigger on public.orders
CREATE OR REPLACE FUNCTION public.enforce_order_anti_abuse()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_active_count int := 0;
  v_recent_count int := 0;
  v_phone text := regexp_replace(COALESCE(NEW.customer_phone, NEW.client_phone, ''), '\s+', '', 'g');
BEGIN
  IF COALESCE(public.is_admin_user(), false) THEN
    RETURN NEW;
  END IF;

  -- A. Validate Tunisian Phone Format (8 digits starting with 2,3,4,5,7,9 or +216...)
  IF v_phone <> '' AND v_phone !~ '^(\+216|00216)?[234579][0-9]{7}$' THEN
    RAISE EXCEPTION 'Numéro de téléphone tunisien invalide (8 chiffres requis)';
  END IF;

  -- B. Rate Limit: Max 1 order every 60 seconds per client/phone
  SELECT COUNT(*) INTO v_recent_count
  FROM public.orders
  WHERE created_at > NOW() - INTERVAL '60 seconds'
    AND (
      (NEW.client_id IS NOT NULL AND client_id = NEW.client_id)
      OR (v_phone <> '' AND regexp_replace(COALESCE(customer_phone, client_phone, ''), '\s+', '', 'g') = v_phone)
    );

  IF v_recent_count > 0 THEN
    RAISE EXCEPTION 'Veuillez patienter 1 minute avant de passer une nouvelle commande.';
  END IF;

  -- C. Active COD Cap: Max 2 concurrent active orders per client/phone
  SELECT COUNT(*) INTO v_active_count
  FROM public.orders
  WHERE status::text IN ('pending', 'accepted', 'in_preparation', 'ready_for_pickup', 'on_the_way')
    AND (
      (NEW.client_id IS NOT NULL AND client_id = NEW.client_id)
      OR (v_phone <> '' AND regexp_replace(COALESCE(customer_phone, client_phone, ''), '\s+', '', 'g') = v_phone)
    );

  IF v_active_count >= 2 THEN
    RAISE EXCEPTION 'Limite atteinte : vous avez déjà 2 commandes en cours de traitement.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_order_anti_abuse ON public.orders;
CREATE TRIGGER trg_enforce_order_anti_abuse
BEFORE INSERT ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.enforce_order_anti_abuse();

CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_order_entry_type ON public.financial_ledger_entries (order_id, entry_type) WHERE order_id IS NOT NULL;

-- Finalize Double-Entry Ledger Balance (TVA 19%, 14-day Trial, Timbre Fiscal) & RPC Grants

-- 1. Extend entry_type check constraint
ALTER TABLE public.financial_ledger_entries
DROP CONSTRAINT IF EXISTS financial_ledger_entries_entry_type_check;

ALTER TABLE public.financial_ledger_entries
ADD CONSTRAINT financial_ledger_entries_entry_type_check
CHECK (entry_type IN (
  'cod_collected',
  'driver_fee_earned',
  'partner_net_payable',
  'platform_commission',
  'fiscal_stamp_collected',
  'driver_cash_remittance',
  'partner_payout_settled'
));

-- 2. Atomic ledger trigger aligned with TVA 19%, 14-day trial, and timbre_fiscal
CREATE OR REPLACE FUNCTION public.post_cod_ledger_on_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_driver_id UUID := COALESCE(NEW.driver_id, NEW.courier_id);
  v_partner RECORD;
  v_total NUMERIC(12, 3) := ROUND(COALESCE(NULLIF(NEW.total_amount, 0), NEW.grand_total, 0)::numeric, 3);
  v_delivery_fee NUMERIC(12, 3) := ROUND(COALESCE(NEW.delivery_fee, 0)::numeric, 3);
  v_timbre NUMERIC(12, 3) := 0;
  v_partner_gross NUMERIC(12, 3);
  v_comm_base NUMERIC(12, 3);
  v_raw_rate NUMERIC(10, 4) := 10.0;
  v_comm_rate NUMERIC(6, 4) := 0.1000;
  v_is_trial_active BOOLEAN := false;
  v_comm_ht NUMERIC(12, 3) := 0;
  v_comm_tva NUMERIC(12, 3) := 0;
  v_commission_ttc NUMERIC(12, 3) := 0;
  v_partner_net NUMERIC(12, 3) := 0;
  v_driver_fee NUMERIC(12, 3) := 0;
  v_credits_sum NUMERIC(12, 3) := 0;
  v_residual NUMERIC(12, 3) := 0;
BEGIN
  IF NEW.status::text = 'delivered' AND OLD.status::text IS DISTINCT FROM 'delivered' THEN
    IF EXISTS (
      SELECT 1 FROM public.financial_ledger_entries
      WHERE order_id = NEW.id AND entry_type = 'cod_collected'
    ) THEN
      RETURN NEW;
    END IF;

    BEGIN
      EXECUTE 'SELECT COALESCE(($1).timbre_fiscal, 0)::numeric' INTO v_timbre USING NEW;
      v_timbre := ROUND(COALESCE(v_timbre, 0), 3);
    EXCEPTION WHEN undefined_column THEN
      v_timbre := 0;
    END;

    SELECT * INTO v_partner
    FROM public.partners
    WHERE id = NEW.partner_id;

    v_partner_gross := ROUND(GREATEST(v_total - v_delivery_fee - v_timbre, 0)::numeric, 3);
    v_comm_base := ROUND(COALESCE(NULLIF(NEW.subtotal_ht, 0), v_partner_gross)::numeric, 3);

    IF FOUND THEN
      v_is_trial_active := (
        (v_partner.trial_ends_at IS NOT NULL AND NOW() < v_partner.trial_ends_at)
        OR (v_partner.trial_ends_at IS NULL AND v_partner.created_at IS NOT NULL AND NOW() < v_partner.created_at + INTERVAL '14 days')
      );
      v_raw_rate := COALESCE(v_partner.commission_rate, 10.0);
    END IF;

    IF NOT v_is_trial_active THEN
      v_comm_rate := CASE WHEN v_raw_rate > 1 THEN (v_raw_rate / 100.0) ELSE v_raw_rate END;
      v_comm_ht := ROUND((v_comm_base * v_comm_rate)::numeric, 3);
      v_comm_tva := ROUND((v_comm_ht * 0.19)::numeric, 3);
      v_commission_ttc := ROUND(
        COALESCE(NULLIF(NEW.platform_fee, 0), v_comm_ht + v_comm_tva)::numeric,
        3
      );
    ELSE
      v_commission_ttc := 0.000;
    END IF;

    v_partner_net := ROUND(
      COALESCE(NULLIF(NEW.partner_payout, 0), GREATEST(v_partner_gross - v_commission_ttc, 0))::numeric,
      3
    );

    v_driver_fee := ROUND(
      COALESCE(NULLIF(NEW.driver_earning, 0), v_delivery_fee)::numeric,
      3
    );

    -- A. DEBIT: Full COD cash collected by driver
    IF v_driver_id IS NOT NULL AND v_total > 0 THEN
      INSERT INTO public.financial_ledger_entries (
        order_id, driver_id, partner_id, entry_type, amount_tnd, direction, notes
      )
      VALUES (
        NEW.id, v_driver_id, NEW.partner_id, 'cod_collected', v_total, 'DEBIT',
        'Encaissement COD client'
      )
      ON CONFLICT (order_id, entry_type) WHERE order_id IS NOT NULL DO NOTHING;
    END IF;

    -- B. CREDIT: Driver delivery fee
    IF v_driver_id IS NOT NULL AND v_driver_fee > 0 THEN
      INSERT INTO public.financial_ledger_entries (
        order_id, driver_id, partner_id, entry_type, amount_tnd, direction, notes
      )
      VALUES (
        NEW.id, v_driver_id, NEW.partner_id, 'driver_fee_earned', v_driver_fee, 'CREDIT',
        'Frais de livraison acquis'
      )
      ON CONFLICT (order_id, entry_type) WHERE order_id IS NOT NULL DO NOTHING;
    END IF;

    -- C. CREDIT: Partner net payable
    IF NEW.partner_id IS NOT NULL AND v_partner_net > 0 THEN
      INSERT INTO public.financial_ledger_entries (
        order_id, driver_id, partner_id, entry_type, amount_tnd, direction, notes
      )
      VALUES (
        NEW.id, v_driver_id, NEW.partner_id, 'partner_net_payable', v_partner_net, 'CREDIT',
        'Part nette partenaire'
      )
      ON CONFLICT (order_id, entry_type) WHERE order_id IS NOT NULL DO NOTHING;
    END IF;

    -- D. CREDIT: Platform commission (TTC)
    IF v_commission_ttc > 0 THEN
      INSERT INTO public.financial_ledger_entries (
        order_id, driver_id, partner_id, entry_type, amount_tnd, direction, notes
      )
      VALUES (
        NEW.id, v_driver_id, NEW.partner_id, 'platform_commission', v_commission_ttc, 'CREDIT',
        format('Commission plateforme TTC (HT: %s + TVA 19%%: %s)', v_comm_ht, v_comm_tva)
      )
      ON CONFLICT (order_id, entry_type) WHERE order_id IS NOT NULL DO NOTHING;
    END IF;

    -- E. CREDIT: Timbre fiscal / rounding balancing entry
    v_credits_sum := ROUND((v_driver_fee + v_partner_net + v_commission_ttc)::numeric, 3);
    v_residual := ROUND((v_total - v_credits_sum)::numeric, 3);
    IF v_residual > 0 THEN
      INSERT INTO public.financial_ledger_entries (
        order_id, driver_id, partner_id, entry_type, amount_tnd, direction, notes
      )
      VALUES (
        NEW.id, v_driver_id, NEW.partner_id, 'fiscal_stamp_collected', v_residual, 'CREDIT',
        'Timbre fiscal / Taxes'
      )
      ON CONFLICT (order_id, entry_type) WHERE order_id IS NOT NULL DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 3. Explicit Execution Privileges
REVOKE ALL ON FUNCTION public.update_order_status_safe(uuid, text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_order_status_safe(uuid, text, uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_settle_driver_cash(uuid, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_settle_driver_cash(uuid, numeric, text) TO authenticated;
COMMIT;
