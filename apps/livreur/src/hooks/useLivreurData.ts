import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export type CanonicalOrderStatus =
  | 'pending'
  | 'accepted'
  | 'in_preparation'
  | 'ready_for_pickup'
  | 'on_the_way'
  | 'delivered'
  | 'cancelled';

export type OrderStatus = CanonicalOrderStatus;

export interface LivreurOrderItem {
  readonly id?: string;
  readonly name: string;
  readonly quantity: number;
  readonly price: number;
  readonly notes?: string | null;
}

export interface LivreurOrder {
  readonly id: string;
  readonly order_number?: string | null;
  readonly status: OrderStatus;
  readonly driver_id: string | null;
  readonly partner_id?: string | null;
  readonly partner_name?: string | null;
  readonly partner_address?: string | null;
  readonly pickup_name?: string | null;
  readonly client_id?: string | null;
  readonly client_name?: string | null;
  readonly client_phone?: string | null;
  readonly customer_phone?: string | null;
  readonly delivery_address?: string | null;
  readonly address_spec?: string | null;
  readonly delivery_lat?: number | null;
  readonly delivery_lng?: number | null;
  readonly subtotal?: number | null;
  readonly delivery_fee?: number | null;
  readonly total_amount: number;
  readonly payment_method?: string | null;
  readonly is_priority?: boolean | null;
  readonly items?: readonly LivreurOrderItem[] | null;
  readonly created_at: string;
  readonly updated_at?: string | null;
  readonly status_updated_at?: string | null;
}

export interface DriverWallet {
  readonly id?: string | null;
  readonly profile_id?: string | null;
  readonly current_cash_balance: number;
  readonly total_earnings: number;
  readonly max_cash_threshold: number;
  readonly is_frozen: boolean;
}

export type DriverWalletState = DriverWallet;

export interface DriverProfile {
  readonly id: string;
  readonly user_id?: string | null;
  readonly profile_id?: string | null;
  readonly full_name?: string | null;
  readonly phone?: string | null;
  readonly is_online: boolean;
  readonly is_active: boolean;
  readonly caisse_terrain_current: number;
  readonly cash_limit: number;
}

export type DriverProfileState = DriverProfile;

export type StreamConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export interface RpcMutationResult {
  readonly ok: boolean;
  readonly message?: string;
  readonly data?: unknown;
}

interface RpcErrorLike {
  message?: string;
  error?: string;
}

type UntypedRpcInvoker = (
  fn: string,
  args?: Record<string, unknown>,
) => Promise<{ data: unknown; error: RpcErrorLike | null }>;

const DEFAULT_MAX_CASH_THRESHOLD = 300;
const AVAILABLE_STATUSES: ReadonlyArray<CanonicalOrderStatus> = [
  'accepted',
  'in_preparation',
  'ready_for_pickup',
];
const ACTIVE_DRIVER_STATUSES: ReadonlyArray<CanonicalOrderStatus> = [
  'accepted',
  'in_preparation',
  'ready_for_pickup',
  'on_the_way',
];

async function callRpc<TResult = Record<string, unknown>>(
  fnName: string,
  params: Record<string, unknown>,
): Promise<{ data: TResult | null; error: RpcErrorLike | null }> {
  const invoke = (supabase.rpc as unknown as UntypedRpcInvoker).bind(supabase);
  const response = await invoke(fnName, params);
  return {
    data: (response.data as TResult | null) ?? null,
    error: response.error,
  };
}

function normalizeOrderStatus(raw: unknown): OrderStatus {
  const value = String(raw ?? '').trim().toLowerCase();
  switch (value) {
    case 'pending':
    case 'accepted':
    case 'in_preparation':
    case 'ready':
      return 'ready_for_pickup';
    case 'ready_for_pickup':
    case 'on_the_way':
    case 'delivered':
    case 'cancelled':
    case 'picked_up':
      return 'on_the_way';
    case 'in_transit':
      return 'on_the_way';
    default:
      return 'pending';
  }
}

function parseOrderItems(raw: unknown): LivreurOrderItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
    .map((entry) => ({
      id: typeof entry.id === 'string' ? entry.id : undefined,
      name:
        typeof entry.name === 'string'
          ? entry.name
          : typeof entry.title === 'string'
            ? entry.title
            : 'Article',
      quantity: Number(entry.quantity ?? 1) || 1,
      price: Number(entry.price ?? entry.unit_price ?? 0) || 0,
      notes: typeof entry.notes === 'string' ? entry.notes : null,
    }));
}

function mapOrderRow(row: Record<string, unknown>): LivreurOrder {
  const subtotal = row.subtotal !== undefined && row.subtotal !== null ? Number(row.subtotal) : null;
  const deliveryFee =
    row.delivery_fee !== undefined && row.delivery_fee !== null ? Number(row.delivery_fee) : null;
  const rawTotal =
    row.total_amount !== undefined && row.total_amount !== null
      ? Number(row.total_amount)
      : row.total !== undefined && row.total !== null
        ? Number(row.total)
        : (subtotal ?? 0) + (deliveryFee ?? 0);

  const clientPhone = typeof row.client_phone === 'string' ? row.client_phone : null;
  const customerPhone =
    typeof row.customer_phone === 'string' ? row.customer_phone : clientPhone;
  const deliveryAddress =
    typeof row.delivery_address === 'string' ? row.delivery_address : null;
  const addressSpec =
    typeof row.address_spec === 'string' ? row.address_spec : deliveryAddress;
  const partnerObj = (row.partners && typeof row.partners === 'object') ? (row.partners as Record<string, unknown>) : null;
  const partnerName = typeof partnerObj?.name === 'string' ? partnerObj.name : typeof row.partner_name === 'string' ? row.partner_name : null;
  const pickupName = typeof row.pickup_name === 'string' ? row.pickup_name : partnerName;

  return {
    id: String(row.id ?? ''),
    order_number: typeof row.order_number === 'string' ? row.order_number : null,
    status: normalizeOrderStatus(row.status),
    driver_id: typeof row.driver_id === 'string' ? row.driver_id : null,
    partner_id: typeof row.partner_id === 'string' ? row.partner_id : null,
    partner_name: partnerName,
    partner_address: typeof row.partner_address === 'string' ? row.partner_address : null,
    pickup_name: pickupName,
    client_id: typeof row.client_id === 'string' ? row.client_id : null,
    client_name: typeof row.client_name === 'string' ? row.client_name : null,
    client_phone: clientPhone,
    customer_phone: customerPhone,
    delivery_address: deliveryAddress,
    address_spec: addressSpec,
    delivery_lat:
      (row.delivery_lat ?? row.delivery_latitude) != null ? Number(row.delivery_lat ?? row.delivery_latitude) : null,
    delivery_lng:
      (row.delivery_lng ?? row.delivery_longitude) != null ? Number(row.delivery_lng ?? row.delivery_longitude) : null,
    subtotal,
    delivery_fee: deliveryFee,
    total_amount: Number.isFinite(rawTotal) ? rawTotal : 0,
    payment_method: typeof row.payment_method === 'string' ? row.payment_method : 'cash',
    is_priority: Boolean(row.is_priority),
    items: parseOrderItems(row.items),
    created_at: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : null,
    status_updated_at: typeof row.status_updated_at === 'string' ? row.status_updated_at : null,
  };
}

function extractRpcErrorMessage(err: unknown, fallback: string): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  if (typeof err === 'object') {
    const record = err as Record<string, unknown>;
    if (typeof record.message === 'string' && record.message.trim().length > 0) {
      return record.message;
    }
    if (typeof record.error === 'string' && record.error.trim().length > 0) {
      return record.error;
    }
  }
  return fallback;
}

export function useLivreurData() {
  const [userId, setUserId] = useState<string | null>(null);
  const [driver, setDriver] = useState<DriverProfile | null>(null);
  const [wallet, setWallet] = useState<DriverWallet>({
    id: null,
    profile_id: null,
    current_cash_balance: 0,
    total_earnings: 0,
    max_cash_threshold: DEFAULT_MAX_CASH_THRESHOLD,
    is_frozen: false,
  });
  const [orders, setOrders] = useState<LivreurOrder[]>([]);
  const [dismissedOrderIds, setDismissedOrderIds] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [mutatingOrderId, setMutatingOrderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [streamStatus, setStreamStatus] = useState<StreamConnectionStatus>('connecting');

  const channelRef = useRef<RealtimeChannel | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const driverIdRef = useRef<string | null>(null);
  const userIdRef = useRef<string | null>(null);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    driverIdRef.current = driver?.id ?? null;
  }, [driver?.id]);

  useEffect(() => {
    userIdRef.current = userId;
  }, [userId]);

  const resolveDriverAndWallet = useCallback(async (authUserId: string) => {
    const { data: driverRow, error: driverError } = await supabase
      .from('drivers')
      .select('*')
      .or(`id.eq.${authUserId},user_id.eq.${authUserId}`)
      .limit(1)
      .maybeSingle();

    if (driverError) {
      throw new Error(extractRpcErrorMessage(driverError, 'Impossible de charger le profil livreur.'));
    }

    const driverRecord = driverRow as Record<string, unknown> | null;
    const resolvedDriverId =
      driverRecord && typeof driverRecord.id === 'string' ? driverRecord.id : null;

    const caisseTerrain =
      driverRecord &&
      driverRecord.caisse_terrain_current !== undefined &&
      driverRecord.caisse_terrain_current !== null
        ? Number(driverRecord.caisse_terrain_current)
        : 0;

    const driverCashLimit =
      driverRecord && driverRecord.cash_limit !== undefined && driverRecord.cash_limit !== null
        ? Number(driverRecord.cash_limit)
        : DEFAULT_MAX_CASH_THRESHOLD;

    const mappedDriver: DriverProfile | null = resolvedDriverId
      ? {
          id: resolvedDriverId,
          user_id:
            typeof driverRecord?.user_id === 'string'
              ? driverRecord.user_id
              : typeof driverRecord?.profile_id === 'string'
                ? driverRecord.profile_id
                : authUserId,
          profile_id:
            typeof driverRecord?.profile_id === 'string'
              ? driverRecord.profile_id
              : typeof driverRecord?.user_id === 'string'
                ? driverRecord.user_id
                : authUserId,
          full_name:
            typeof driverRecord?.full_name === 'string' ? driverRecord.full_name : null,
          phone: typeof driverRecord?.phone === 'string' ? driverRecord.phone : null,
          is_online:
            driverRecord?.is_online !== undefined ? Boolean(driverRecord.is_online) : true,
          is_active:
            driverRecord?.is_active !== undefined ? Boolean(driverRecord.is_active) : true,
          caisse_terrain_current: Number.isFinite(caisseTerrain) ? caisseTerrain : 0,
          cash_limit:
            Number.isFinite(driverCashLimit) && driverCashLimit > 0
              ? driverCashLimit
              : DEFAULT_MAX_CASH_THRESHOLD,
        }
      : null;

      const driverRecordMap = (driverRow || {}) as Record<string, unknown>;

      let walletRecord: Record<string, unknown> | null = null;
      const { data: walletRow, error: walletError } = await supabase
        .from('wallets')
        .select('*')
        .eq('profile_id', authUserId)
        .limit(1)
        .maybeSingle();

      if (walletError) {
        console.warn(
          '[EAGLE TN] Fallback portefeuille indisponible, utilisation de drivers:',
          extractRpcErrorMessage(walletError, 'Impossible de charger le portefeuille livreur.'),
        );
      } else {
        walletRecord = (walletRow as Record<string, unknown> | null) ?? null;
      }

      const rawThreshold =
        mappedDriver?.cash_limit !== undefined && mappedDriver?.cash_limit !== null
          ? Number(mappedDriver.cash_limit)
          : driverRecordMap.max_cash_threshold !== undefined && driverRecordMap.max_cash_threshold !== null
            ? Number(driverRecordMap.max_cash_threshold)
            : walletRecord?.max_cash_threshold !== undefined && walletRecord?.max_cash_threshold !== null
              ? Number(walletRecord.max_cash_threshold)
              : DEFAULT_MAX_CASH_THRESHOLD;

      const effectiveThreshold =
        Number.isFinite(rawThreshold) && rawThreshold > 0
          ? rawThreshold
          : DEFAULT_MAX_CASH_THRESHOLD;

      const rawCashBalance =
        mappedDriver?.caisse_terrain_current !== undefined && mappedDriver?.caisse_terrain_current !== null
          ? Number(mappedDriver.caisse_terrain_current)
          : driverRecordMap.current_cash_balance !== undefined && driverRecordMap.current_cash_balance !== null
            ? Number(driverRecordMap.current_cash_balance)
            : walletRecord?.current_cash_balance !== undefined && walletRecord?.current_cash_balance !== null
              ? Number(walletRecord.current_cash_balance)
              : 0;
      const cashBalance = Number.isFinite(rawCashBalance) ? rawCashBalance : 0;

      const rawTotalEarnings =
        driverRecordMap.total_earnings !== undefined && driverRecordMap.total_earnings !== null
          ? Number(driverRecordMap.total_earnings)
          : walletRecord?.total_earnings !== undefined && walletRecord?.total_earnings !== null
            ? Number(walletRecord.total_earnings)
            : 0;
      const totalEarnings = Number.isFinite(rawTotalEarnings) ? rawTotalEarnings : 0;

      const driverFrozenFlag =
        driverRecordMap.is_frozen !== undefined && driverRecordMap.is_frozen !== null
          ? Boolean(driverRecordMap.is_frozen)
          : mappedDriver?.is_active === false
            ? true
            : Boolean(walletRecord?.is_frozen);

      const isFrozen = driverFrozenFlag || cashBalance >= effectiveThreshold;

    if (!isMountedRef.current) return { mappedDriver };

    setDriver(mappedDriver);
    setWallet({
      id: typeof walletRecord?.id === 'string' ? walletRecord.id : null,
      profile_id: authUserId,
      current_cash_balance: cashBalance,
      total_earnings: totalEarnings,
      max_cash_threshold: effectiveThreshold,
      is_frozen: isFrozen,
    });

    return { mappedDriver };
  }, []);

  const refreshOrders = useCallback(async (explicitDriverId?: string | null) => {
    const activeDriverId = explicitDriverId ?? driverIdRef.current;

    const { data, error: ordersError } = await supabase
      .from('orders')
      .select('*, partners(name, address, latitude, longitude)')
      .order('created_at', { ascending: false })
      .limit(100);

    if (ordersError) {
      throw new Error(extractRpcErrorMessage(ordersError, 'Impossible de charger les commandes.'));
    }

    const rows = Array.isArray(data)
      ? data.map((row) => mapOrderRow(row as Record<string, unknown>))
      : [];

    const filteredRows = activeDriverId
      ? rows.filter(
          (row) =>
            row.driver_id === activeDriverId ||
            (row.driver_id === null &&
              (row.status === 'pending' || AVAILABLE_STATUSES.includes(String(row.status ?? '').trim().toLowerCase() as any))),
        )
      : rows.filter(
          (row) => row.status === 'pending' || AVAILABLE_STATUSES.includes(String(row.status ?? '').trim().toLowerCase() as any),
        );

    if (!isMountedRef.current) return;
    setOrders(filteredRows);
  }, []);

  const refreshAll = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent && isMountedRef.current) {
        setLoading(true);
      }

      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) {
          throw new Error(extractRpcErrorMessage(sessionError, 'Erreur de session utilisateur.'));
        }

        const currentUserId = session?.user?.id ?? null;
        if (isMountedRef.current) {
          setUserId(currentUserId);
          setError(null);
        }

        if (!currentUserId) {
          if (isMountedRef.current) {
            setDriver(null);
            setOrders([]);
            setLoading(false);
          }
          return;
        }

        const { mappedDriver } = await resolveDriverAndWallet(currentUserId);
        await refreshOrders(mappedDriver?.id ?? null);
      } catch (err) {
        if (isMountedRef.current) {
          setError(extractRpcErrorMessage(err, 'Erreur lors de la synchronisation des données.'));
        }
      } finally {
        if (!options?.silent && isMountedRef.current) {
          setLoading(false);
        }
      }
    },
    [refreshOrders, resolveDriverAndWallet],
  );

  const teardownChannel = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (channelRef.current) {
      void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
  }, []);

  const setupRealtimeStream = useCallback(() => {
    teardownChannel();

    if (!isMountedRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setStreamStatus('offline');
      return;
    }

    setStreamStatus('connecting');

    const channelName = `eagle-livreur-stream-${Date.now()}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => {
          void refreshAll({ silent: true });
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'wallets' },
        () => {
          void refreshAll({ silent: true });
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'drivers' },
        () => {
          void refreshAll({ silent: true });
        },
      )
      .subscribe((status) => {
        if (!isMountedRef.current) return;

        if (status === 'SUBSCRIBED') {
          setStreamStatus('connected');
          void refreshAll({ silent: true });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setStreamStatus('reconnecting');
          if (!reconnectTimerRef.current) {
            reconnectTimerRef.current = setTimeout(() => {
              reconnectTimerRef.current = null;
              if (isMountedRef.current) {
                setupRealtimeStream();
              }
            }, 3000);
          }
        } else if (status === 'CLOSED') {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            setStreamStatus('offline');
          } else {
            setStreamStatus('reconnecting');
          }
        }
      });

    channelRef.current = channel;
  }, [refreshAll, teardownChannel]);

  useEffect(() => {
    isMountedRef.current = true;
    void refreshAll();
    setupRealtimeStream();

    const {
      data: { subscription: authSubscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMountedRef.current) return;
      setUserId(session?.user?.id ?? null);
      void refreshAll({ silent: true });
      setupRealtimeStream();
    });

    const handleOnline = () => {
      if (!isMountedRef.current) return;
      setStreamStatus('reconnecting');
      void refreshAll({ silent: true });
      setupRealtimeStream();
    };

    const handleOffline = () => {
      if (!isMountedRef.current) return;
      setStreamStatus('offline');
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && isMountedRef.current) {
        void refreshAll({ silent: true });
        if (!channelRef.current) {
          setupRealtimeStream();
        }
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isMountedRef.current = false;
      authSubscription.unsubscribe();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      teardownChannel();
    };
  }, [refreshAll, setupRealtimeStream, teardownChannel]);

  const isCashLimitReached =
    wallet.is_frozen || wallet.current_cash_balance >= wallet.max_cash_threshold;

  const acceptOrder = useCallback(
    async (orderId: string): Promise<RpcMutationResult> => {
      if (isCashLimitReached) {
        const msg = `Plafond de caisse atteint (${wallet.max_cash_threshold.toFixed(3)} DT). Régularisation requise par l'administration.`;
        setError(msg);
        return { ok: false, message: msg };
      }

      setMutatingOrderId(orderId);
      setError(null);

      try {
        const { data, error: rpcError } = await callRpc<Record<string, unknown>>('update_order_status_safe', { p_order_id: orderId, p_new_status: 'on_the_way', p_driver_id: driver?.id ?? userIdRef.current ?? null,
        });

        if (rpcError) {
          const msg = extractRpcErrorMessage(rpcError, 'Impossible d’accepter la commande.');
          setError(msg);
          return { ok: false, message: msg };
        }

        if (data && 'success' in data && data.success === false) {
          const msg =
            typeof data.message === 'string' && data.message.trim().length > 0
              ? data.message
              : 'La commande n’est plus disponible.';
          setError(msg);
          await refreshAll({ silent: true });
          return { ok: false, message: msg, data };
        }

        setDismissedOrderIds((prev) => prev.filter((id) => id !== orderId));
        await refreshAll({ silent: true });
        return { ok: true, data };
      } catch (err) {
        const msg = extractRpcErrorMessage(err, 'Erreur réseau lors de l’acceptation.');
        setError(msg);
        return { ok: false, message: msg };
      } finally {
        if (isMountedRef.current) {
          setMutatingOrderId(null);
        }
      }
    },
    [isCashLimitReached, refreshAll, wallet.max_cash_threshold],
  );

  const updateOrderStatus = useCallback(
    async (orderId: string, nextStatus: OrderStatus): Promise<RpcMutationResult> => {
      if (nextStatus === 'delivered') {
        return {
          ok: false,
          message: 'La livraison exige la validation du code PIN client à 4 chiffres.',
        };
      }

      setMutatingOrderId(orderId);
      setError(null);

      try {
        const { data, error: rpcError } = await callRpc<Record<string, unknown>>('update_order_status_safe', { p_order_id: orderId, p_new_status: nextStatus, p_driver_id: driver?.id ?? userIdRef.current ?? null });

        if (rpcError) {
          const msg = extractRpcErrorMessage(rpcError, 'Impossible de mettre à jour le statut.');
          setError(msg);
          return { ok: false, message: msg };
        }

        if (data && 'success' in data && data.success === false) {
          const msg =
            typeof data.message === 'string' && data.message.trim().length > 0
              ? data.message
              : 'Transition de statut refusée.';
          setError(msg);
          await refreshAll({ silent: true });
          return { ok: false, message: msg, data };
        }

        await refreshAll({ silent: true });
        return { ok: true, data };
      } catch (err) {
        const msg = extractRpcErrorMessage(err, 'Erreur lors de la mise à jour du statut.');
        setError(msg);
        return { ok: false, message: msg };
      } finally {
        if (isMountedRef.current) {
          setMutatingOrderId(null);
        }
      }
    },
    [refreshAll],
  );

  const completeDeliveryWithPin = useCallback(
    async (orderId: string, pinCode: string): Promise<RpcMutationResult> => {
      const cleanedPin = pinCode.trim();
      if (!/^\d{4}$/.test(cleanedPin)) {
        const msg = 'Veuillez saisir un code PIN client valide à 4 chiffres.';
        setError(msg);
        return { ok: false, message: msg };
      }

      setMutatingOrderId(orderId);
      setError(null);

      try {
        const { data, error: rpcError } = await callRpc<Record<string, unknown>>('update_order_status_safe', {
          p_order_id: orderId,
          p_new_status: 'delivered',
          p_driver_id: driver?.id ?? userIdRef.current ?? null,
          p_pin_code: cleanedPin,
        });

        if (rpcError) {
          const msg = extractRpcErrorMessage(rpcError, 'Code PIN invalide ou livraison refusée.');
          setError(msg);
          return { ok: false, message: msg };
        }

        if (data && 'success' in data && data.success === false) {
          const msg =
            typeof data.message === 'string' && data.message.trim().length > 0
              ? data.message
              : 'Échec de la confirmation de livraison.';
          setError(msg);
          await refreshAll({ silent: true });
          return { ok: false, message: msg, data };
        }

        await refreshAll({ silent: true });
        return { ok: true, data };
      } catch (err) {
        const msg = extractRpcErrorMessage(err, 'Erreur lors de la finalisation de la livraison.');
        setError(msg);
        return { ok: false, message: msg };
      } finally {
        if (isMountedRef.current) {
          setMutatingOrderId(null);
        }
      }
    },
    [callRpc, driver?.id, refreshAll],
  );

  const declineOrder = useCallback(
    (orderId: string) => {
      const targetOrder = orders.find((item) => item.id === orderId);
      const currentDriverId = driver?.id ?? driverIdRef.current;

      if (targetOrder && targetOrder.driver_id && targetOrder.driver_id !== currentDriverId) {
        setDismissedOrderIds((prev) => (prev.includes(orderId) ? prev : [...prev, orderId]));
        return;
      }

      setDismissedOrderIds((prev) => (prev.includes(orderId) ? prev : [...prev, orderId]));
    },
    [driver?.id, orders],
  );

  const availableOrders = useMemo(() => {
    const dismissedSet = new Set(dismissedOrderIds);
    return orders.filter(
      (item) =>
        !dismissedSet.has(item.id) &&
        item.driver_id === null &&
        (() => { const st = String(item.status ?? '').toLowerCase(); return st === 'pending' || (AVAILABLE_STATUSES as readonly string[]).includes(st); })(),
    );
  }, [dismissedOrderIds, orders]);

  const activeOrders = useMemo(() => {
    const currentDriverId = driver?.id ?? driverIdRef.current;
    return orders.filter(
      (item) =>
        Boolean(currentDriverId) &&
        item.driver_id === currentDriverId &&
        ACTIVE_DRIVER_STATUSES.includes(String(item.status) as any),
    );
  }, [driver?.id, orders]);

  const completedOrders = useMemo(() => {
    const currentDriverId = driver?.id ?? driverIdRef.current;
    return orders.filter(
      (item) =>
        Boolean(currentDriverId) &&
        item.driver_id === currentDriverId &&
        item.status === 'delivered',
    );
  }, [driver?.id, orders]);

  return {
    userId: userIdRef.current ?? userId,
    driver,
    wallet,
    orders,
    availableOrders,
    activeOrders,
    completedOrders,
    loading,
    mutatingOrderId,
    error,
    streamStatus,
    isCashLimitReached,
    refreshAll,
    acceptOrder,
    updateOrderStatus,
    completeDeliveryWithPin,
    declineOrder,
    clearError: () => setError(null),
  };
}
