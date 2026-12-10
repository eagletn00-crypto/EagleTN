import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  RotateCcw,
  ChevronRight,
  ArrowLeft,
  Receipt,
  CheckCircle2,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { supabase } from '../lib/supabase';
import { useCartStore } from '../store/useCartStore';

interface OrderItemRecord {
  id: string;
  order_id: string;
  item_id: string | null;
  item_name: string | null;
  quantity: number;
  unit_price: number | null;
  options?: unknown;
}

interface OrderRecord {
  id: string;
  partner_id: string;
  status: string;
  total_amount: number | null;
  grand_total?: number | null;
  created_at?: string | null;
  items: OrderItemRecord[];
}

const formatOrderDate = (iso?: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('fr-TN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatStatusLabel = (status?: string): string => {
  const s = String(status || 'pending').toLowerCase();
  if (s === 'delivered' || s === 'completed') return 'Livrée';
  if (s === 'cancelled' || s === 'canceled') return 'Annulée';
  if (s === 'on_way' || s === 'in_delivery' || s === 'picked_up') return 'En livraison';
  if (s === 'preparing' || s === 'in_preparation') return 'En préparation';
  return 'En cours';
};

export const OrdersScreen: React.FC = () => {
  const navigate = useNavigate();
  const { clearCart, addItem } = useCartStore();

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const triggerHaptic = async (style = ImpactStyle.Light) => {
    try {
      await Haptics.impact({ style });
    } catch {
      // تجاهل فشل الاهتزاز على الأجهزة غير الداعمة
    }
  };

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setErrorText(null);

    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const userId = authData?.user?.id;
      if (!userId) {
        setOrders([]);
        setLoading(false);
        return;
      }

      const { data: orderRows, error: ordersError } = await supabase
        .from('orders')
        .select('id, partner_id, status, total_amount, grand_total, created_at')
        .or(`client_id.eq.${userId},user_id.eq.${userId}`)
        .order('created_at', { ascending: false });

      if (ordersError) throw ordersError;

      const list = Array.isArray(orderRows) ? orderRows : [];
      if (list.length === 0) {
        setOrders([]);
        setLoading(false);
        return;
      }

      const orderIds = list.map((o: any) => o.id).filter(Boolean);
      const { data: itemRows, error: itemsError } = await supabase
        .from('order_items')
        .select('id, order_id, item_id, item_name, quantity, unit_price, options')
        .in('order_id', orderIds);

      if (itemsError) {
        console.warn('[OrdersScreen] order_items fetch warning:', itemsError.message);
      }

      const itemsByOrder = new Map<string, OrderItemRecord[]>();
      if (Array.isArray(itemRows)) {
        for (const row of itemRows as OrderItemRecord[]) {
          const arr = itemsByOrder.get(row.order_id) || [];
          arr.push(row);
          itemsByOrder.set(row.order_id, arr);
        }
      }

      const hydrated: OrderRecord[] = list.map((o: any) => ({
        id: String(o.id),
        partner_id: String(o.partner_id || ''),
        status: String(o.status || 'pending'),
        total_amount: o.total_amount ?? o.grand_total ?? 0,
        grand_total: o.grand_total ?? null,
        created_at: o.created_at ?? null,
        items: itemsByOrder.get(String(o.id)) || [],
      }));

      setOrders(hydrated);
    } catch (err: any) {
      setErrorText(err?.message || 'Impossible de charger vos commandes.');
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleGoBack = async () => {
    await triggerHaptic();
    navigate(-1);
  };

  const handleReorder = async (order: OrderRecord) => {
    if (!order.partner_id || order.items.length === 0) return;

    await triggerHaptic(ImpactStyle.Heavy);
    clearCart();

    order.items.forEach((item) => {
      addItem({
        item_id: item.item_id ?? item.id,
        merchantId: order.partner_id,
        options: Array.isArray(item.options) ? item.options : [],
        name: item.item_name || 'Plat EagleTN',
        price: Number(item.unit_price || 0),
        quantity: Number(item.quantity || 1),
        image_url: '',
      } as any);
    });

    navigate('/checkout');
  };

  return (
    <div className="w-full min-h-[100dvh] bg-[#FAF8F5] pb-24 font-sans selection:bg-[#C1121F]/20">
      {/* HEADER */}
      <header className="sticky top-0 z-40 bg-[#FAF8F5]/90 backdrop-blur-xl border-b border-gray-200/50 px-4 h-16 flex items-center justify-between">
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          onClick={handleGoBack}
          className="w-10 h-10 rounded-full bg-white shadow-sm border border-gray-100 flex items-center justify-center outline-none"
          aria-label="Retour"
        >
          <ArrowLeft className="w-5 h-5 text-[#1C1917]" strokeWidth={2.5} />
        </motion.button>
        <h1 className="text-[16px] font-black text-[#1C1917] uppercase tracking-widest">
          Mes Commandes <span className="text-[12px] text-[#C1121F] ml-1">(طلباتي)</span>
        </h1>
        <div className="w-10" />
      </header>

      <main className="p-4 space-y-4 mt-2 max-w-xl mx-auto">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <div className="w-10 h-10 border-[3px] border-[#E7E5E4] border-t-[#C1121F] rounded-full animate-spin" />
            <p className="text-[12px] font-black uppercase tracking-widest text-[#57534E]">
              Chargement des commandes...
            </p>
          </div>
        ) : errorText ? (
          <div className="bg-red-50 border border-red-200 p-4 rounded-[20px] flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-[#C1121F] shrink-0 mt-0.5" />
            <p className="text-[13px] font-bold text-red-800">{errorText}</p>
          </div>
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-20 h-20 bg-white rounded-full shadow-sm border border-gray-100 flex items-center justify-center mb-6">
              <Receipt className="w-8 h-8 text-gray-400" strokeWidth={1.5} />
            </div>
            <h2 className="text-[20px] font-black text-[#1C1917] uppercase">Aucune commande</h2>
            <p className="text-[13px] font-bold text-gray-500 mt-2">
              لا يوجد طلبات سابقة حتى الآن.
            </p>
          </div>
        ) : (
          orders.map((order, index) => {
            const statusLabel = formatStatusLabel(order.status);
            const isDelivered =
              order.status.toLowerCase() === 'delivered' ||
              order.status.toLowerCase() === 'completed';
            const displayDate = formatOrderDate(order.created_at);
            const totalVal = Number(order.total_amount ?? order.grand_total ?? 0);

            return (
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.06 }}
                key={order.id}
                className="bg-white rounded-[24px] border border-gray-100 shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-5 flex flex-col gap-4 relative overflow-hidden"
              >
                <div className="flex items-start justify-between border-b border-gray-100 pb-4">
                  <div className="flex flex-col">
                    <h3 className="text-[15px] font-black text-[#1C1917] leading-tight">
                      Commande #{order.id.slice(0, 8).toUpperCase()}
                    </h3>

                    <div className="flex items-center gap-2 mt-2">
                      {displayDate && (
                        <span className="text-[11px] font-black text-gray-500 bg-gray-50 px-2 py-0.5 rounded-md border border-gray-100">
                          {displayDate}
                        </span>
                      )}
                      <span className="text-[12px] font-black text-[#1C1917] tabular-nums">
                        {totalVal.toFixed(3)} DT
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <span
                      className={`border text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg flex items-center gap-1 ${
                        isDelivered
                          ? 'bg-emerald-50 border-emerald-100 text-emerald-700'
                          : 'bg-amber-50 border-amber-100 text-amber-800'
                      }`}
                    >
                      {isDelivered ? (
                        <CheckCircle2 className="w-3 h-3" strokeWidth={3} />
                      ) : (
                        <Clock className="w-3 h-3" strokeWidth={3} />
                      )}
                      {statusLabel}
                    </span>
                  </div>
                </div>

                {/* Order Items Preview */}
                {order.items.length > 0 && (
                  <div className="flex flex-col gap-1.5 pb-1">
                    {order.items.map((item) => (
                      <div
                        key={item.id}
                        className="text-[12px] font-bold text-gray-600 flex items-center gap-2"
                      >
                        <span className="text-[#C1121F] font-black">{item.quantity}x</span>
                        <span className="truncate">{item.item_name || 'Plat EagleTN'}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex items-center gap-3 pt-1">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => handleReorder(order)}
                    disabled={!order.partner_id || order.items.length === 0}
                    className="flex-1 bg-[#1C1917] text-white h-12 rounded-[16px] flex items-center justify-center gap-2 shadow-md outline-none border border-white/10 disabled:opacity-50"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span className="text-[12px] font-black uppercase tracking-widest">
                      Commander à nouveau
                    </span>
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    onClick={() => navigate(`/order/track/${encodeURIComponent(order.id)}`)}
                    className="w-12 h-12 flex items-center justify-center rounded-[16px] bg-gray-50 border border-gray-200 text-[#1C1917] outline-none"
                    aria-label="Suivre la commande"
                  >
                    <ChevronRight className="w-5 h-5" strokeWidth={2.5} />
                  </motion.button>
                </div>
              </motion.div>
            );
          })
        )}
      </main>
    </div>
  );
};

export default OrdersScreen;
