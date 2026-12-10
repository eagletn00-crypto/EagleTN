-- الخطوة 1: توحيد آلة انتقال الحالات على قيم order_status_enum الفعلية
CREATE OR REPLACE FUNCTION public.validate_order_status_transition(
  p_current_status text,
  p_new_status text
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  IF p_current_status IS NULL OR p_new_status IS NULL OR p_current_status = p_new_status THEN
    RETURN FALSE;
  END IF;

  -- السماح بالإلغاء فقط قبل خروج الطلب للتوصيل أو تسليمه
  IF p_new_status = 'cancelled' AND p_current_status IN (
    'pending',
    'accepted',
    'in_preparation',
    'ready_for_pickup'
  ) THEN
    RETURN TRUE;
  END IF;

  RETURN CASE
    WHEN p_current_status = 'pending'          AND p_new_status = 'accepted'         THEN TRUE
    WHEN p_current_status = 'accepted'         AND p_new_status = 'in_preparation'   THEN TRUE
    WHEN p_current_status = 'in_preparation'   AND p_new_status = 'ready_for_pickup' THEN TRUE
    WHEN p_current_status = 'ready_for_pickup' AND p_new_status = 'on_the_way'     THEN TRUE
    WHEN p_current_status = 'on_the_way'       AND p_new_status = 'delivered'        THEN TRUE
    ELSE FALSE
  END;
END;
$$;

-- تحديث آمن وذري لحالة الطلب وإسناد السائق وفق orders.driver_id وorder_status_enum
CREATE OR REPLACE FUNCTION public.update_order_status_safe(
  p_order_id uuid,
  p_new_status text,
  p_driver_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_current_status text;
  v_target_driver_id uuid;
  v_new_status_enum public.order_status_enum;
BEGIN
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'معرّف الطلب مطلوب';
  END IF;

  v_new_status_enum := p_new_status::public.order_status_enum;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'الطلب غير موجود: %', p_order_id;
  END IF;

  v_current_status := v_order.status::text;

  IF NOT public.validate_order_status_transition(v_current_status, p_new_status) THEN
    RAISE EXCEPTION 'انتقال حالة غير مجاز من (%) إلى (%)', v_current_status, p_new_status;
  END IF;

  -- منع إسناد سائق مختلف فوق سائق مسند مسبقاً إلا عبر مسار إداري/مخصص لاحق
  IF p_driver_id IS NOT NULL AND v_order.driver_id IS NOT NULL AND v_order.driver_id <> p_driver_id THEN
    RAISE EXCEPTION 'الطلب مسند مسبقاً إلى سائق آخر';
  END IF;

  v_target_driver_id := COALESCE(p_driver_id, v_order.driver_id);

  UPDATE public.orders
  SET
    status = v_new_status_enum,
    driver_id = v_target_driver_id,
    status_updated_at = NOW(),
    updated_at = NOW()
  WHERE id = p_order_id;

  IF to_regclass('public.order_status_history') IS NOT NULL THEN
    INSERT INTO public.order_status_history (
      id,
      order_id,
      status,
      actor_id,
      notes,
      changed_at
    )
    VALUES (
      gen_random_uuid(),
      p_order_id,
      v_new_status_enum,
      auth.uid(),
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
