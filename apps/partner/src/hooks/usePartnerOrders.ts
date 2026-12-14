import { useState, useEffect, useCallback } from 'react';
import type { Order, OrderStatus } from '@eagle/types';
import { supabase } from '../lib/supabase';


const asObj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};


export type PartnerTransitionStatus =
  | Extract<OrderStatus, 'accepted' | 'in_preparation' | 'ready_for_pickup' | 'cancelled'>;

export interface UsePartnerOrdersResult {
  orders: Order[];
  loading: boolean;
  isLoading: boolean;
  error: string | null;
  updatingOrderId: string | null;
  refetch: () => Promise<void>;
  updateOrderStatus: (
    orderId: string,
    newStatus: PartnerTransitionStatus
  ) => Promise<boolean>;
}

const FALLBACK_PARTNER_ID = 'c468b8f6-46ec-4653-8f43-7b387c719e80';

const ACTIVE_PARTNER_STATUSES: string[] = [
  'pending',
  'accepted',
  'in_preparation',
  'ready_for_pickup',
];

export function usePartnerOrders(partnerId: string | null | undefined): UsePartnerOrdersResult {
  const resolvedPartnerId = (partnerId && partnerId.trim()) || FALLBACK_PARTNER_ID;
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(resolvedPartnerId));
  const [error, setError] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  const fetchOrders = useCallback(async () => {
    if (!resolvedPartnerId) {
      setOrders([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const { data, error: fetchError } = await supabase
      .from('orders')
      .select('*')
      .eq('partner_id', resolvedPartnerId)
      .in('status', ACTIVE_PARTNER_STATUSES)
      .order('created_at', { ascending: false });

    if (fetchError) {
      setError(
        fetchError.message || 'Impossible de charger les commandes du partenaire.'
      );
      setOrders([]);
      setLoading(false);
      return;
    }

    setOrders((Array.isArray(data) ? data : []) as unknown as Order[]);
    setLoading(false);
  }, [resolvedPartnerId]);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    if (!resolvedPartnerId) return;

    const channel = supabase
      .channel(`partner-orders-${partnerId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `partner_id=eq.${resolvedPartnerId}`,
        },
        () => {
          void fetchOrders();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [resolvedPartnerId, fetchOrders]);

  const updateOrderStatus = useCallback(
    async (
      orderId: string,
      newStatus: PartnerTransitionStatus
    ): Promise<boolean> => {
      if (!orderId || updatingOrderId) return false;

      setUpdatingOrderId(orderId);
      setError(null);

      try {
        const { data, error: rpcError } = await supabase.rpc(
          'update_order_status_safe',
          {
            p_order_id: orderId,
            p_new_status: newStatus,
            p_driver_id: null,
          }
        );

        if (rpcError) {
          throw new Error(
            rpcError.message ||
              `Transition vers le statut "${newStatus}" refusee par le serveur.`
          );
        }

        const rpcRec = asObj(data);
        if (!data || !rpcRec.success) {
          throw new Error(
            `Impossible de mettre a jour la commande vers le statut "${newStatus}".`
          );
        }

        const confirmedStatus =
          typeof rpcRec.new_status === 'string' && rpcRec.new_status.length > 0
            ? rpcRec.new_status
            : newStatus;

        setOrders((prev) =>
          prev.map((item) =>
            item.id === orderId ? { ...item, status: confirmedStatus } : item
          )
        );

        await fetchOrders();
        return true;
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : 'Erreur lors de la mise a jour du statut de la commande.';
        setError(message);
        return false;
      } finally {
        setUpdatingOrderId(null);
      }
    },
    [updatingOrderId, fetchOrders]
  );

  return {
    orders,
    loading,
    isLoading: loading,
    error,
    updatingOrderId,
    refetch: fetchOrders,
    updateOrderStatus,
  };
}

export default usePartnerOrders;
