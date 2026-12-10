-- ============================================================================
-- MIGRATION: Partner Orders RLS Alignment & Audit-Safe Access
-- Ensures authenticated partner accounts whose session uid matches either
-- partners.owner_id or partners.id can view and manage their store orders
-- without exposing cross-store or unauthorized client/driver records.
-- ============================================================================

DROP POLICY IF EXISTS "partner_view_store_orders" ON public.orders;
CREATE POLICY "partner_view_store_orders"
  ON public.orders FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.partners p
      WHERE p.id = orders.partner_id
        AND (p.owner_id = auth.uid() OR p.id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "partner_update_store_order" ON public.orders;
CREATE POLICY "partner_update_store_order"
  ON public.orders FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM public.partners p
      WHERE p.id = orders.partner_id
        AND (p.owner_id = auth.uid() OR p.id = auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.partners p
      WHERE p.id = orders.partner_id
        AND (p.owner_id = auth.uid() OR p.id = auth.uid())
    )
    AND partner_id = OLD.partner_id
    AND client_id = OLD.client_id
    AND subtotal = OLD.subtotal
  );

-- Ensure partner can read order_items belonging to their store orders
DO $$
BEGIN
  IF to_regclass('public.order_items') IS NOT NULL THEN
    ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "partner_view_store_order_items" ON public.order_items;
    CREATE POLICY "partner_view_store_order_items"
      ON public.order_items FOR SELECT
      USING (
        EXISTS (
          SELECT 1
          FROM public.orders o
          JOIN public.partners p ON p.id = o.partner_id
          WHERE o.id = order_items.order_id
            AND (p.owner_id = auth.uid() OR p.id = auth.uid())
        )
      );
  END IF;
END $$;
