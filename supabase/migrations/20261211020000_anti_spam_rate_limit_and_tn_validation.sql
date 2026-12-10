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
