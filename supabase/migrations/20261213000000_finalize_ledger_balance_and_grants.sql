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
