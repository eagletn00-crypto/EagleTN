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
