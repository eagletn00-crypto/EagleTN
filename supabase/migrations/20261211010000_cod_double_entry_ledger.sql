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
