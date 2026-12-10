import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createClient,
  type RealtimeChannel,
  type SupabaseClient,
} from '@supabase/supabase-js';

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'in_preparation'
  | 'ready_for_pickup'
  | 'on_the_way'
  | 'delivered'
  | 'cancelled'
  | (string & {});

export type OrderStreamStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export interface Order {
  readonly id: string;
  readonly client_id?: string | null;
  readonly partner_id?: string | null;
  readonly driver_id?: string | null;
  readonly status: OrderStatus;
  readonly total_amount?: number | null;
  readonly created_at?: string;
  readonly updated_at?: string | null;
  readonly status_updated_at?: string | null;
  readonly [key: string]: unknown;
}

export interface UseOrderStreamOptions {
  readonly userId?: string | null;
  readonly partnerId?: string | null;
  readonly driverId?: string | null;
  readonly orderId?: string | null;
  readonly enabled?: boolean;
}

interface RealtimePostgresChangesPayloadLike {
  readonly eventType?: string;
  readonly new?: Record<string, unknown> | null;
  readonly old?: Record<string, unknown> | null;
}

type ChannelOnPostgresChanges = (
  event: 'postgres_changes',
  filter: {
    readonly event: '*';
    readonly schema: 'public';
    readonly table: 'orders';
    readonly filter?: string;
  },
  callback: (payload: RealtimePostgresChangesPayloadLike) => void,
) => RealtimeChannel;

interface EnvWithVite {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly SUPABASE_URL?: string;
  readonly SUPABASE_ANON_KEY?: string;
}

function readRuntimeEnv(): EnvWithVite {
  const viteEnv = (import.meta as unknown as { readonly env?: EnvWithVite }).env;
  if (viteEnv && (viteEnv.VITE_SUPABASE_URL || viteEnv.VITE_SUPABASE_ANON_KEY)) {
    return viteEnv;
  }
  const globalObj = globalThis as unknown as {
    readonly process?: { readonly env?: EnvWithVite };
  };
  return globalObj.process?.env ?? {};
}

let cachedStreamClient: SupabaseClient | null = null;

function getStreamSupabaseClient(): SupabaseClient {
  if (cachedStreamClient) return cachedStreamClient;
  const env = readRuntimeEnv();
  const url = env.VITE_SUPABASE_URL ?? env.SUPABASE_URL ?? 'https://placeholder.supabase.co';
  const anonKey =
    env.VITE_SUPABASE_ANON_KEY ?? env.SUPABASE_ANON_KEY ?? 'placeholder-anon-key';
  cachedStreamClient = createClient(url, anonKey);
  return cachedStreamClient;
}

function getOrderTimestampMs(order: Order): number {
  const rawTs = order.status_updated_at ?? order.updated_at ?? order.created_at ?? '';
  const parsed = Date.parse(String(rawTs));
  return Number.isFinite(parsed) ? parsed : 0;
}

function upsertDeduplicated(current: ReadonlyArray<Order>, incoming: Order): Order[] {
  if (!incoming.id) return [...current];
  const existingIndex = current.findIndex((item) => item.id === incoming.id);
  if (existingIndex === -1) {
    return [incoming, ...current];
  }
  const existing = current[existingIndex];
  const nextTs = getOrderTimestampMs(incoming);
  const prevTs = getOrderTimestampMs(existing);
  const merged = nextTs >= prevTs ? { ...existing, ...incoming } : { ...incoming, ...existing };
  const copy = [...current];
  copy[existingIndex] = merged;
  return copy;
}

function createChannelId(options?: UseOrderStreamOptions): string {
  const scope =
    options?.partnerId || options?.userId || options?.driverId || options?.orderId || 'all';
  const uniqueSuffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `public:orders_stream:${scope}:${uniqueSuffix}`;
}

export function useOrderStream(options?: UseOrderStreamOptions) {
  const enabled = options?.enabled ?? true;
  const userId = options?.userId ?? null;
  const partnerId = options?.partnerId ?? null;
  const driverId = options?.driverId ?? null;
  const orderId = options?.orderId ?? null;

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<OrderStreamStatus>('connecting');

  const channelRef = useRef<RealtimeChannel | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef<boolean>(true);

  const fetchInitialOrders = useCallback(async () => {
    if (!enabled) {
      if (mountedRef.current) setLoading(false);
      return;
    }

    try {
      const client = getStreamSupabaseClient();
      let query = client
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      if (orderId) {
        query = query.eq('id', orderId);
      } else if (partnerId) {
        query = query.eq('partner_id', partnerId);
      } else if (driverId) {
        query = query.eq('driver_id', driverId);
      } else if (userId) {
        query = query.eq('client_id', userId);
      }

      const { data, error: queryError } = await query;
      if (queryError) {
        throw new Error(queryError.message);
      }

      const rows = Array.isArray(data) ? (data as Order[]) : [];
      const dedupedById = new Map<string, Order>();
      for (const row of rows) {
        if (!row.id) continue;
        const prev = dedupedById.get(row.id);
        dedupedById.set(row.id, prev ? upsertDeduplicated([prev], row)[0] : row);
      }

      if (mountedRef.current) {
        setOrders(Array.from(dedupedById.values()));
        setError(null);
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(
          err instanceof Error ? err.message : 'Erreur de synchronisation des commandes.',
        );
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [driverId, enabled, orderId, partnerId, userId]);

  const cleanupChannel = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (channelRef.current) {
      void getStreamSupabaseClient().removeChannel(channelRef.current);
      channelRef.current = null;
    }
  }, []);

  const connectStream = useCallback(() => {
    cleanupChannel();

    if (!enabled || !mountedRef.current) return;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setConnectionStatus('offline');
      return;
    }

    setConnectionStatus('connecting');

    const filterExpr = orderId
      ? `id=eq.${orderId}`
      : partnerId
        ? `partner_id=eq.${partnerId}`
        : driverId
          ? `driver_id=eq.${driverId}`
          : userId
            ? `client_id=eq.${userId}`
            : undefined;

    const pgChangesConfig = filterExpr
      ? ({ event: '*', schema: 'public', table: 'orders', filter: filterExpr } as const)
      : ({ event: '*', schema: 'public', table: 'orders' } as const);

    const client = getStreamSupabaseClient();
    const channel = client.channel(
      createChannelId({ userId, partnerId, driverId, orderId, enabled }),
    );
    const onPostgresChanges = channel.on.bind(channel) as unknown as ChannelOnPostgresChanges;

    onPostgresChanges('postgres_changes', pgChangesConfig, (payload) => {
      if (!mountedRef.current) return;

      if (payload.eventType === 'DELETE') {
        const oldRow = (payload.old ?? {}) as Partial<Order>;
        if (typeof oldRow.id === 'string') {
          setOrders((prev) => prev.filter((item) => item.id !== oldRow.id));
        }
        return;
      }

      const nextRow = (payload.new ?? null) as Order | null;
      if (!nextRow || typeof nextRow.id !== 'string') return;

      setOrders((prev) => upsertDeduplicated(prev, nextRow));
    }).subscribe((status: string) => {
      if (!mountedRef.current) return;

      if (status === 'SUBSCRIBED') {
        setConnectionStatus('connected');
        void fetchInitialOrders();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        setConnectionStatus('reconnecting');
        if (!reconnectTimerRef.current) {
          reconnectTimerRef.current = setTimeout(() => {
            reconnectTimerRef.current = null;
            if (mountedRef.current) {
              connectStream();
            }
          }, 2500);
        }
      } else if (status === 'CLOSED') {
        setConnectionStatus(
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'offline'
            : 'reconnecting',
        );
      }
    });

    channelRef.current = channel;
  }, [cleanupChannel, driverId, enabled, fetchInitialOrders, orderId, partnerId, userId]);

  useEffect(() => {
    mountedRef.current = true;
    void fetchInitialOrders();
    connectStream();

    const handleOnline = () => {
      if (!mountedRef.current) return;
      setConnectionStatus('reconnecting');
      void fetchInitialOrders();
      connectStream();
    };

    const handleOffline = () => {
      if (!mountedRef.current) return;
      setConnectionStatus('offline');
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && mountedRef.current) {
        void fetchInitialOrders();
        connectStream();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      mountedRef.current = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      cleanupChannel();
    };
  }, [cleanupChannel, connectStream, fetchInitialOrders]);

  return {
    orders,
    loading,
    error,
    connectionStatus,
    refetch: fetchInitialOrders,
  };
}
