import { create } from 'zustand';
import { supabase } from '../lib/supabaseClient';

export interface DisputeItem {
  id: string;
  orderId?: string;
  driverId?: string;
  rawDriverId?: string;
  reason?: string;
  status?: string;
  [key: string]: unknown;
}

export interface AdminOrderRow {
  id: string;
  status: string;
  total_amount: number | null;
  created_at: string;
  driver_id: string | null;
  partner_id: string | null;
  [key: string]: unknown;
}

interface LedgerEntryRow {
  amount: number | string | null;
  type: string;
}

interface WalletCashRow {
  current_cash_balance: number | string | null;
}

export interface AdminState {
  orders: AdminOrderRow[];
  chiffreAffaires: number;
  activeDrivers: number;
  activeOrders: number;
  activePartners: number;
  pendingCash: number;
  cashInCirculation: number;
  commissionPlateforme: number;
  partPartenaires: number;
  flushFinancialBuffer: () => void;

  fetchDashboardMetrics: () => Promise<void>;
  setupRealtimeSubscription: () => () => void;

  isAutoDispatchActive: boolean;
  runDispatchCycle: () => Promise<void>;
  toggleAutoDispatch: () => void;

  disputes: DisputeItem[];
  selectedZone: string;
  manualMode: boolean;
  systemPaused: boolean;
  freezeDriverAccount: (driverId: string, disputeId: string) => void;
  reassignOrderAction: (orderId: string, newDriverId: string) => Promise<void>;
  setSelectedZone: (zone: string) => void;
  toggleManualMode: () => void;
  toggleSystemPause: () => void;

  sosAlert: boolean;
  triggerSos: (value?: boolean) => void;
}

let dispatchInterval: ReturnType<typeof setInterval> | null = null;

export const useAdminStore = create<AdminState>((set, get) => ({
  orders: [],
  chiffreAffaires: 0,
  activeDrivers: 0,
  activeOrders: 0,
  activePartners: 0,
  pendingCash: 0,
  cashInCirculation: 0,
  commissionPlateforme: 0,
  partPartenaires: 0,

  isAutoDispatchActive: false,
  disputes: [],
  selectedZone: 'GRAND_TUNIS',
  manualMode: false,
  systemPaused: false,
  sosAlert: false,

  flushFinancialBuffer: () => set({ pendingCash: 0 }),
  freezeDriverAccount: (driverId, disputeId) =>
    console.log('Driver frozen:', driverId, disputeId),

  reassignOrderAction: async (orderId, newDriverId) => {
    const { error } = await supabase.rpc('update_order_status_safe', {
      p_order_id: orderId,
      p_new_status: 'on_the_way',
      p_driver_id: newDriverId,
    });
    if (error) {
      console.error('[EAGLE TN] Erreur réassignation:', error.message);
      return;
    }
    await get().fetchDashboardMetrics();
  },

  setSelectedZone: (zone) => set({ selectedZone: zone }),
  toggleManualMode: () => set((state) => ({ manualMode: !state.manualMode })),
  toggleSystemPause: () => set((state) => ({ systemPaused: !state.systemPaused })),
  triggerSos: (value) =>
    set((state) => ({ sosAlert: typeof value === 'boolean' ? value : !state.sosAlert })),

  fetchDashboardMetrics: async () => {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayIso = today.toISOString();

      const [ordersRes, ledgerRes, walletsRes] = await Promise.all([
        supabase
          .from('orders')
          .select('id, status, total_amount, created_at, driver_id, partner_id')
          .gte('created_at', todayIso)
          .order('created_at', { ascending: false }),
        supabase
          .from('financial_ledger')
          .select('amount, type')
          .gte('created_at', todayIso),
        supabase
          .from('wallets')
          .select('current_cash_balance'),
      ]);

      if (ordersRes.error) throw ordersRes.error;
      if (ledgerRes.error) throw ledgerRes.error;

      const typedOrders = (ordersRes.data || []) as AdminOrderRow[];
      const typedLedger = (ledgerRes.data || []) as LedgerEntryRow[];
      const typedWallets = (walletsRes.data || []) as WalletCashRow[];

      let ca = 0;
      let activeCount = 0;
      const uniqueDrivers = new Set<string>();
      const uniquePartners = new Set<string>();

      typedOrders.forEach((order) => {
        if (order.status === 'delivered') {
          ca += Number(order.total_amount || 0);
        }
        if (['pending', 'accepted', 'in_preparation', 'ready', 'on_the_way'].includes(order.status)) {
          activeCount++;
        }
        if (order.driver_id) uniqueDrivers.add(order.driver_id);
        if (order.partner_id) uniquePartners.add(order.partner_id);
      });

      let partnerGrossIncome = 0;
      let eagleCommissionTtc = 0;

      typedLedger.forEach((entry) => {
        const amt = Number(entry.amount || 0);
        if (entry.type === 'ORDER_INCOME') {
          partnerGrossIncome += amt;
        } else if (entry.type === 'EAGLE_COMMISSION') {
          eagleCommissionTtc += Math.abs(amt);
        }
      });

      const netPartnerShare = Math.max(partnerGrossIncome - eagleCommissionTtc, 0);
      const totalTerrainCash = typedWallets.reduce(
        (sum, w) => sum + Number(w.current_cash_balance || 0),
        0
      );

      set({
        orders: typedOrders,
        chiffreAffaires: Number(ca.toFixed(3)),
        activeOrders: activeCount,
        activeDrivers: uniqueDrivers.size,
        activePartners: uniquePartners.size,
        cashInCirculation: Number(totalTerrainCash.toFixed(3)),
        commissionPlateforme: Number(eagleCommissionTtc.toFixed(3)),
        partPartenaires: Number(netPartnerShare.toFixed(3)),
      });
    } catch (err) {
      console.error('[EAGLE TN] Erreur Audit:', err);
    }
  },

  setupRealtimeSubscription: () => {
    get().fetchDashboardMetrics();
    const channel = supabase
      .channel('admin_audit_radar')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () =>
        get().fetchDashboardMetrics()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'financial_ledger' }, () =>
        get().fetchDashboardMetrics()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  },

  runDispatchCycle: async () => {
    if (get().systemPaused) return;
    try {
      const { data: pendingOrders } = await supabase
        .from('orders')
        .select('id')
        .is('driver_id', null)
        .eq('status', 'ready');

      if (!pendingOrders || pendingOrders.length === 0) return;

      const { data: availableDrivers } = await supabase
        .from('drivers')
        .select('id')
        .eq('status', 'available')
        .limit(pendingOrders.length).returns<Array<{ id: string }>>();

      if (!availableDrivers || availableDrivers.length === 0) return;

      for (let i = 0; i < Math.min(pendingOrders.length, availableDrivers.length); i++) {
        const order = pendingOrders[i];
        const driver = availableDrivers[i];

        const { error } = await supabase.rpc('update_order_status_safe', {
          p_order_id: order.id,
          p_new_status: 'on_the_way',
          p_driver_id: driver.id,
        });

        if (error) {
          console.warn(`[DISPATCH SKIP] Commande ${order.id}:`, error.message);
        } else {
          console.log(`[DISPATCH] Commande ${order.id} assignée au livreur ${driver.id}`);
        }
      }
    } catch (error) {
      console.error('[DISPATCH ERROR]', error);
    }
  },

  toggleAutoDispatch: () => {
    const currentState = get().isAutoDispatchActive;
    if (!currentState) {
      dispatchInterval = setInterval(() => get().runDispatchCycle(), 10000);
      set({ isAutoDispatchActive: true });
      console.log('Moteur de dispatch AUTOMATIQUE activé.');
    } else {
      if (dispatchInterval) clearInterval(dispatchInterval);
      set({ isAutoDispatchActive: false });
      console.log('Moteur de dispatch AUTOMATIQUE désactivé.');
    }
  },
}));
