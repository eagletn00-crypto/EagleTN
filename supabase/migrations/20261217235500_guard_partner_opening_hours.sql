CREATE OR REPLACE FUNCTION public.enforce_partner_open_on_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_partner public.partners%ROWTYPE;
  v_now_tunis time := (NOW() AT TIME ZONE 'Africa/Tunis')::time;
BEGIN
  IF NEW.partner_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_partner FROM public.partners WHERE id = NEW.partner_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Partenaire introuvable';
  END IF;

  IF COALESCE(LOWER(v_partner.status), 'open') IN ('closed', 'inactive', 'suspended', 'ferme', 'fermé') THEN
    RAISE EXCEPTION 'Ce restaurant est actuellement fermé.';
  END IF;

  IF v_partner.opening_time IS NOT NULL AND v_partner.closing_time IS NOT NULL THEN
    IF v_partner.opening_time <= v_partner.closing_time THEN
      IF NOT (v_now_tunis >= v_partner.opening_time AND v_now_tunis <= v_partner.closing_time) THEN
        RAISE EXCEPTION 'Restaurant fermé (Horaires : % - %)', to_char(v_partner.opening_time, 'HH24:MI'), to_char(v_partner.closing_time, 'HH24:MI');
      END IF;
    ELSE
      IF NOT (v_now_tunis >= v_partner.opening_time OR v_now_tunis <= v_partner.closing_time) THEN
        RAISE EXCEPTION 'Restaurant fermé (Horaires : % - %)', to_char(v_partner.opening_time, 'HH24:MI'), to_char(v_partner.closing_time, 'HH24:MI');
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_partner_open_on_order ON public.orders;
CREATE TRIGGER trg_enforce_partner_open_on_order
BEFORE INSERT ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.enforce_partner_open_on_order();
