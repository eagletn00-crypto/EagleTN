function playNewOrderAlert() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [880, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.3);
    });
  } catch {
    // Ignore audio restrictions
  }
}

import { useRef } from 'react';
import React, { useState, useEffect, useCallback } from 'react';
import {
  Clock,
  ChefHat,
  AlertCircle,
  Check,
  Play,
  PackageCheck,
  RefreshCw,
  Timer,
} from 'lucide-react';
import type { Order, Json } from '@eagle/types';
import { supabase } from '../lib/supabase';

const toRpcObj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export interface KitchenKDSProps {
  partnerId: string;
}

interface ParsedOrderLineItem {
  id?: string;
  item_id?: string;
  item_name?: string;
  name_fr?: string;
  name?: string;
  title?: string;
  menu_item_name?: string;
  quantity?: number;
  qty?: number;
  unit_price?: number;
  price?: number;
  notes?: string;
}

interface OrderUI {
  id: string;
  status: string;
  created_at?: string | null;
  total_amount?: number | null;
  grand_total?: number | null;
  payment_status?: string | null;
  customer_name?: string | null;
  client_name?: string | null;
  order_items?: ParsedOrderLineItem[] | Json;
  parsedItems: ParsedOrderLineItem[];
  [key: string]: unknown;
}

interface WindowWithAudioContext {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

const ACTIVE_KDS_STATUSES: string[] = ['pending', 'confirmed', 'new', 'created', 'accepted', 'preparing', 'in_preparation'];
const PREP_DURATIONS = [10, 15, 20, 25, 30] as const;
type PrepDuration = (typeof PREP_DURATIONS)[number];

type KitchenNextStatus = 'accepted' | 'in_preparation' | 'ready_for_pickup';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toLineItemsArray = (raw: unknown): ParsedOrderLineItem[] => {
  if (!Array.isArray(raw)) return [];
  const result: ParsedOrderLineItem[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const item: ParsedOrderLineItem = {
      id: typeof entry.id === 'string' ? entry.id : undefined,
      item_id: typeof entry.item_id === 'string' ? entry.item_id : undefined,
      item_name: typeof entry.item_name === 'string' ? entry.item_name : undefined,
      name_fr: typeof entry.name_fr === 'string' ? entry.name_fr : undefined,
      name: typeof entry.name === 'string' ? entry.name : undefined,
      title: typeof entry.title === 'string' ? entry.title : undefined,
      menu_item_name:
        typeof entry.menu_item_name === 'string' ? entry.menu_item_name : undefined,
      quantity: typeof entry.quantity === 'number' ? entry.quantity : undefined,
      qty: typeof entry.qty === 'number' ? entry.qty : undefined,
      unit_price: typeof entry.unit_price === 'number' ? entry.unit_price : undefined,
      price: typeof entry.price === 'number' ? entry.price : undefined,
      notes: typeof entry.notes === 'string' ? entry.notes : undefined,
    };
    result.push(item);
  }
  return result;
};

const normalizeOrderItems = (order: Order): ParsedOrderLineItem[] => {
  const record = order as Order & {
    order_items?: unknown;
    items?: Json;
  };

  if (Array.isArray(record.order_items) && record.order_items.length > 0) {
    return toLineItemsArray(record.order_items);
  }

  if (Array.isArray(record.items)) {
    return toLineItemsArray(record.items);
  }

  if (typeof record.items === 'string') {
    try {
      const parsed: unknown = JSON.parse(record.items);
      return toLineItemsArray(parsed);
    } catch {
      return [];
    }
  }

  return [];
};

const toOrderUI = (row: Order): OrderUI => ({
  ...row,
  parsedItems: normalizeOrderItems(row),
});


const LiveWaitTimer: React.FC<{ createdAt?: string; targetMinutes?: number }> = ({ createdAt, targetMinutes = 15 }) => {
  const [elapsedSec, setElapsedSec] = React.useState<number>(() => {
    if (!createdAt) return 0;
    return Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000));
  });

  React.useEffect(() => {
    const id = setInterval(() => {
      if (!createdAt) return;
      setElapsedSec(Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000)));
    }, 1000);
    return () => clearInterval(id);
  }, [createdAt]);

  const mins = Math.floor(elapsedSec / 60);
  const secs = elapsedSec % 60;
  const pct = Math.min(100, Math.round((elapsedSec / (targetMinutes * 60)) * 100));
  const isLate = mins >= targetMinutes;
  const isWarn = mins >= Math.floor(targetMinutes * 0.7) && !isLate;

  return (
    <div className="mt-2 mb-3 p-2.5 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6]">
      <div className="flex items-center justify-between text-[11px] font-bold mb-1.5">
        <span className={isLate ? "text-[#C1121F]" : isWarn ? "text-[#9A742D]" : "text-[#15803D]"}>
          {isLate ? "⚠️ Retard client" : "⏱️ Attente client"} : {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
        </span>
        <span className="text-[#78716C]">Objectif {targetMinutes} min</span>
      </div>
      <div className="w-full h-1.5 rounded-full bg-[#E6E0D6] overflow-hidden">
        <div
          style={{ width: `${pct}%` }}
          className={`h-full transition-all duration-500 ${isLate ? "bg-[#C1121F]" : isWarn ? "bg-[#C59B47]" : "bg-[#15803D]"}`}
        />
      </div>
    </div>
  );
};

export const KitchenKDS: React.FC<KitchenKDSProps> = ({ partnerId }) => {
  const [orders, setOrders] = useState<OrderUI[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(partnerId));
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [prepMinutesByOrder, setPrepMinutesByOrder] = useState<
    Record<string, PrepDuration>
  >({});
  const [queryError, setQueryError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    const unlock = () => {
      try {
        const win = window as unknown as WindowWithAudioContext;
        const AudioCtx = win.AudioContext || win.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        if (ctx.state === "suspended") {
          void ctx.resume();
        }
      } catch {
        // Ignore audio unlock restrictions
      }
    };
    window.addEventListener("pointerdown", unlock, { once: true, passive: true });
    window.addEventListener("keydown", unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const prevIncomingCountRef = useRef<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const getPrepMinutes = (orderId: string): PrepDuration =>
    prepMinutesByOrder[orderId] ?? 15;

  const setPrepMinutes = (orderId: string, minutes: PrepDuration): void => {
    setPrepMinutesByOrder((prev) => ({ ...prev, [orderId]: minutes }));
  };

  const playAlertSound = useCallback(() => {
    try {
      const win = window as unknown as WindowWithAudioContext;
      const AudioCtx = win.AudioContext || win.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.1);
      gainNode.gain.setValueAtTime(0.1, ctx.currentTime);
      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } catch {
      // Lecture audio bloquee ou non supportee par l'appareil
    }
  }, []);

  const fetchOrders = useCallback(async () => {
    if (!partnerId) {
      setOrders([]);
      setLoading(false);
      setQueryError(null);
      return;
    }

    setLoading(true);
    setQueryError(null);

    const { data, error } = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('partner_id', partnerId)
      .order('created_at', { ascending: true });

    if (error) {
      setQueryError(
        error.message || 'Erreur lors du chargement des commandes cuisine.'
      );
      setOrders([]);
      setLoading(false);
      return;
    }

    const allRows = data ?? [];
    const filteredRows = allRows.filter((r: any) => !r.status || ACTIVE_KDS_STATUSES.includes(String(r.status).toLowerCase()));
    setOrders(filteredRows.map(toOrderUI));
    setLoading(false);
  }, [partnerId]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    const poller = window.setInterval(() => {
      void fetchOrders();
    }, 20000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(poller);
    };
  }, [fetchOrders]);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    if (!partnerId) return;

    const channel = supabase
      .channel(`kitchen-kds-${partnerId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `partner_id=eq.${partnerId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            playAlertSound();
          }
          void fetchOrders();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [partnerId, fetchOrders, playAlertSound]);

  const updateOrderStatus = async (
    orderId: string,
    newStatus: KitchenNextStatus
  ): Promise<void> => {
    if (!orderId || updatingOrderId) return;

    setActionError(null);
    setUpdatingOrderId(orderId);

    try {
      const { data, error } = await supabase.rpc('update_order_status_safe', {
        p_order_id: orderId,
        p_new_status: newStatus,
        p_driver_id: null,
      });

      if (error) {
        throw new Error(
          error.message || `Impossible de passer au statut "${newStatus}".`
        );
      }

      const rpcPayload = toRpcObj(data);
      if (!data || !rpcPayload.success) {
        throw new Error(
          `La transition vers le statut "${newStatus}" n'a pas ete validee.`
        );
      }

      const confirmedStatus =
        typeof rpcPayload.new_status === 'string' && rpcPayload.new_status.length > 0
          ? rpcPayload.new_status
          : newStatus;

      if (confirmedStatus === 'ready_for_pickup') {
        setOrders((prev) => prev.filter((o) => o.id !== orderId));
      } else {
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, status: confirmedStatus } : o))
        );
      }

      await fetchOrders();
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : `Impossible de passer au statut "${newStatus}".`;
      setActionError(message);
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const formatElapsed = (createdAt?: string | null): string => {
    if (!createdAt) return "A l'instant";
    const parsedTime = new Date(createdAt).getTime();
    if (!Number.isFinite(parsedTime)) return "A l'instant";
    const diffMin = Math.max(1, Math.floor((Date.now() - parsedTime) / 60000));
    return diffMin < 60
      ? `Il y a ${diffMin} min`
      : `Il y a ${Math.floor(diffMin / 60)} h`;
  };

  const renderPrepSelector = (orderId: string): React.ReactNode => {
    const selected = getPrepMinutes(orderId);
    return (
      <div className="bg-[#FAF8F5] border border-[#E6E0D6] rounded-xl p-2 flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-[11px] font-bold text-[#57534E] px-1">
          <span className="inline-flex items-center gap-1">
            <Timer className="w-3.5 h-3.5 text-[#B48A3C]" />
            <span>Temps de preparation</span>
          </span>
          <span className="text-[#9A742D] font-black">{selected} min</span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {PREP_DURATIONS.map((mins) => {
            const active = selected === mins;
            return (
              <button
                key={mins}
                type="button"
                onClick={() => setPrepMinutes(orderId, mins)}
                className={`h-7 rounded-lg text-[11px] font-black transition-colors cursor-pointer ${
                  active ? 'bg-[#A37836]/15 text-[#8F672A] border border-[#A37836]' : 'bg-[#FFFFFF] text-[#57534E] border border-[#E6E0D6] hover:bg-[#FAF8F5]'
                }`}
              >
                {mins}m
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const renderOrderMetaAndItems = (order: OrderUI): React.ReactNode => {
    const items = order.parsedItems;
    const totalVal = Number(order.total_amount ?? order.grand_total ?? 0);
    const paymentLabel = order.payment_status || 'COD';
      const rec = order as Order & {
        delivery_address?: string | null;
        delivery_lat?: number | null;
        delivery_lng?: number | null;
      };
      const hasCoords =
        typeof rec.delivery_lat === 'number' &&
        Number.isFinite(rec.delivery_lat) &&
        typeof rec.delivery_lng === 'number' &&
        Number.isFinite(rec.delivery_lng);
      const mapUrl = hasCoords
        ? `https://www.google.com/maps?q=${rec.delivery_lat},${rec.delivery_lng}`
        : rec.delivery_address
          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(rec.delivery_address)}`
          : null;

    return (
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between text-xs bg-[#FAF8F5] px-2.5 py-1.5 rounded-lg border border-[#E6E0D6]">
          <span className="font-bold text-[#57534E]">{paymentLabel}</span>
          <span className="font-black text-[#1C1917]">
            {totalVal.toFixed(3)} DT
          </span>
        </div>
          {(rec.delivery_address || hasCoords) && (
            <div className="flex items-center justify-between gap-2 text-[11px] bg-[#FAF8F5] px-2.5 py-1.5 rounded-lg border border-[#E6E0D6]">
              <span className="text-[#57534E] truncate">
                📍 {rec.delivery_address || 'Point de livraison · Tunis'}
              </span>
              {mapUrl && (
                <a
                  href={mapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 font-black text-[#A37836] hover:text-[#C1121F] underline"
                >
                  Carte
                </a>
              )}
            </div>
          )}

        {items.length === 0 ? (
          <p className="text-xs text-[#57534E] italic py-1">
            Aucun article détaillé pour cette commande
          </p>
        ) : (
          <div className="space-y-1.5 py-2 border-y border-[#E6E0D6]">
            {items.map((item, idx) => {
              const qty = item.quantity ?? item.qty ?? 1;
              const label =
                item.item_name ||
                item.name_fr ||
                item.name ||
                item.title ||
                item.menu_item_name ||
                'Article EagleTN';
              const rowKey = item.id || item.item_id || `${order.id}-${idx}`;

              return (
                <div
                  key={rowKey}
                  className="flex justify-between items-center text-sm font-semibold text-[#1C1917]"
                >
                  <span className="line-clamp-2 pr-2">
                    <strong className="text-[#9A742D] mr-1.5">{qty}x</strong>
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  if (!partnerId) {
    return (
      <div className="flex h-full min-h-[240px] items-center justify-center rounded-2xl bg-[#FFFFFF] border border-[#E6E0D6] text-[#57534E] text-sm font-semibold">
        En attente de connexion...
      </div>
    );
  }

  if (queryError) {
    return (
      <div className="p-4 rounded-2xl bg-[#FFFFFF] border border-[#E6E0D6] text-[#1C1917] text-sm font-bold flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-[#9A742D] shrink-0" />
        <span>Erreur KDS ({partnerId}) : {queryError}</span>
      </div>
    );
  }

  const preparingOrders = orders.filter((o) => String(o.status || "").toLowerCase() === "in_preparation");
  const incomingOrders = orders.filter((o) => {
    const st = String(o.status || "").toLowerCase();
    return st !== "in_preparation" && st !== "delivered" && st !== "completed" && st !== "cancelled" && st !== "canceled";
  });

  useEffect(() => {
    if (prevIncomingCountRef.current !== null && incomingOrders.length > prevIncomingCountRef.current) {
      playNewOrderAlert();
    }
    prevIncomingCountRef.current = incomingOrders.length;
  }, [incomingOrders.length]);

  void nowTick;

  return (
    <div className="min-h-[100dvh] bg-[#FAF8F5] text-[#1C1917] p-4 space-y-5">
      <header className="bg-[#FFFFFF] border border-[#D4AF37]/35 rounded-3xl p-4 shadow-[0_8px_24px_rgba(154,116,45,0.07)] flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6] flex items-center justify-center text-[#9A742D]">
            <ChefHat className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-black text-[#1C1917] uppercase tracking-wide">
              Cuisine KDS — Temps Reel
            </h1>
            <p className="text-xs font-medium text-[#57534E]">
              {incomingOrders.length} en attente · {preparingOrders.length} en preparation
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchOrders()}
          disabled={loading}
          className="h-9 px-3.5 rounded-xl bg-[#FAF8F5] hover:bg-[#FFFFFF] border border-[#E6E0D6] text-xs font-black text-[#1C1917] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#B48A3C] ${loading ? 'animate-spin' : ''}`} />
          <span>Actualiser</span>
        </button>
      </header>

      {actionError && (
        <div
          role="alert"
          className="bg-[#FFFFFF] border border-[#9A742D] rounded-2xl p-3.5 flex items-center justify-between gap-2 text-xs font-bold text-[#1C1917]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#9A742D] shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-[11px] font-black text-[#9A742D] uppercase"
          >
            Fermer
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <section className="bg-[#FFFFFF] border border-[#D4AF37]/35 rounded-3xl p-4 shadow-[0_8px_24px_rgba(154,116,45,0.07)] space-y-3">
          <div className="flex items-center justify-between border-b border-[#E6E0D6] pb-2.5">
            <h2 className="text-sm font-black uppercase tracking-wider text-[#1C1917] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#B48A3C]" />
              <span>Nouvelles et acceptees ({incomingOrders.length})</span>
            </h2>
          </div>

          {incomingOrders.length === 0 ? (
            <p className="text-xs font-medium text-[#57534E] py-6 text-center">
              Aucune commande en attente ou acceptee.
            </p>
          ) : (
            <div className="space-y-3">
              {incomingOrders.map((order) => {
                const isBusy = updatingOrderId === order.id;
                const clientLabel =
                  order.customer_name || order.client_name || 'Client';

                return (
                  <article
                    key={order.id}
                    className="bg-[#FAF8F5] border border-[#E6E0D6] rounded-2xl p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-black text-[#1C1917]">
                          Commande #{order.id.slice(-6).toUpperCase()}
                        </p>
                        <p className="text-xs font-semibold text-[#57534E]">
                          {clientLabel} · {formatElapsed(String(order.created_at ?? ''))}
                        </p>
                      </div>
                      <span className="text-[11px] font-black uppercase px-2.5 py-1 rounded-full bg-[#FFFFFF] border border-[#E6E0D6] text-[#9A742D]">
                        String(order.status || '').toUpperCase() === 'PENDING'
      ? 'En attente'
      : String(order.status || '').toUpperCase() === 'ACCEPTED'
        ? 'Acceptée'
        : String(order.status || '').toUpperCase() === 'IN_PREPARATION'
          ? 'En préparation'
          : String(order.status || '').toUpperCase() === 'READY_FOR_PICKUP'
            ? 'Prête'
            : order.status
                      </span>
                    </div>

                    {renderOrderMetaAndItems(order)}
                    {renderPrepSelector(order.id)}

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isBusy || order.status === 'accepted'}
                        onClick={() => void updateOrderStatus(order.id, 'accepted')}
                        className="h-10 rounded-xl bg-[#FFFFFF] border border-[#E6E0D6] hover:border-[#B48A3C] text-xs font-black text-[#1C1917] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45"
                      >
                        <Check className="w-3.5 h-3.5 text-[#9A742D]" />
                        <span>Accepter</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void updateOrderStatus(order.id, 'in_preparation')
                        }
                        className="h-10 rounded-xl bg-[#C1121F] hover:bg-[#A60E1A] text-white text-xs font-black inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45"
                      >
                        <Play className="w-3.5 h-3.5 text-white" />
                        <span>{isBusy ? 'En cours...' : 'Preparer'}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-[#FFFFFF] border border-[#D4AF37]/35 rounded-3xl p-4 shadow-[0_8px_24px_rgba(154,116,45,0.07)] space-y-3">
          <div className="flex items-center justify-between border-b border-[#E6E0D6] pb-2.5">
            <h2 className="text-sm font-black uppercase tracking-wider text-[#1C1917] flex items-center gap-2">
              <ChefHat className="w-4 h-4 text-[#9A742D]" />
              <span>En preparation ({preparingOrders.length})</span>
            </h2>
          </div>

          {preparingOrders.length === 0 ? (
            <p className="text-xs font-medium text-[#57534E] py-6 text-center">
              Aucune commande en cours de preparation.
            </p>
          ) : (
            <div className="space-y-3">
              {preparingOrders.map((order) => {
                const isBusy = updatingOrderId === order.id;
                const clientLabel =
                  order.customer_name || order.client_name || 'Client';

                return (
                  <article
                    key={order.id}
                    className="bg-[#FAF8F5] border border-[#E6E0D6] rounded-2xl p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-black text-[#1C1917]">
                          Commande #{order.id.slice(-6).toUpperCase()}
                        </p>
                        <p className="text-xs font-semibold text-[#57534E]">
                          {clientLabel} · {formatElapsed(String(order.created_at ?? ''))} · Cible{' '}
                          {getPrepMinutes(order.id)} min
                        </p>
                      </div>
                      <span className="text-[11px] font-black uppercase px-2.5 py-1 rounded-full bg-[#FFFFFF] border border-[#E6E0D6] text-[#9A742D]">
                        {
    String(order.status ?? '').toUpperCase() === 'PENDING'
      ? 'En attente'
      : String(order.status ?? '').toUpperCase() === 'ACCEPTED'
        ? 'Acceptée'
        : String(order.status ?? '').toUpperCase() === 'IN_PREPARATION'
          ? 'En préparation'
          : String(order.status ?? '').toUpperCase() === 'READY_FOR_PICKUP'
            ? 'Prête'
            : String(order.status ?? 'Inconnu')
  }
                      </span>
                    </div>

                    {renderOrderMetaAndItems(order)}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void updateOrderStatus(order.id, 'ready_for_pickup')
                      }
                      className="w-full h-11 rounded-xl bg-[#C1121F] hover:bg-[#A60E1A] text-white text-xs font-black inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45"
                    >
                      <PackageCheck className="w-4 h-4 text-white" />
                      <span>
                        {isBusy ? 'Mise a jour...' : 'Prêt pour le livreur'}
                      </span>
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default KitchenKDS;
