export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'in_preparation'
  | 'ready'
  | 'ready_for_pickup'
  | 'on_the_way'
  | 'delivered'
  | 'cancelled';

export interface Restaurant {
  status?: string | null;
  opening_time?: string | null;
  closing_time?: string | null;
  tva_rate?: number | null;
  matricule_fiscal?: string | null;
  id: string;
  name?: string | null;
  partner_name?: string | null;
  address?: string | null;
  phone?: string | null;
  is_open?: boolean | null;
  is_active?: boolean | null;
  rating?: number | null;
  delivery_fee?: number | null;
  commission_rate?: number | null;
  trial_ends_at?: string | null;
  [key: string]: Json | undefined;
}

export interface MenuItem {
  id: string;
  partner_id?: string | null;
  restaurant_id?: string | null;
  name?: string | null;
  name_fr?: string | null;
  name_ar?: string | null;
  description?: string | null;
  price?: number | null;
  unit_price?: number | null;
  category?: string | null;
  category_id?: string | null;
  image_url?: string | null;
  is_available?: boolean | null;
  [key: string]: Json | undefined;
}

export interface Category {
  id: string;
  name?: string | null;
  name_fr?: string | null;
  name_ar?: string | null;
  slug?: string | null;
  [key: string]: Json | undefined;
}

export interface InvoiceLineItem {
  id?: string;
  name: string;
  quantity: number;
  unit_price_ht?: number;
  unit_price?: number;
  total_ht?: number;
  total?: number;
  [key: string]: Json | undefined;
}

export interface InvoiceData {
  invoice_number?: string;
  order_id: string;
  issued_at?: string;
  partner_name?: string | null;
  matricule_fiscal?: string | null;
  subtotal_ht: number;
  tva_rate?: number;
  tva_amount: number;
  timbre_fiscal: number;
  delivery_fee?: number;
  grand_total: number;
  currency?: 'TND' | 'DT';
  items?: InvoiceLineItem[];
  [key: string]: Json | undefined;
}

export interface Order {
  id: string;
  order_number?: string | null;
  short_code?: string | null;
  status: OrderStatus | string;
  client_id?: string | null;
  customer_name?: string | null;
  client_name?: string | null;
  client_phone?: string | null;
  customer_phone?: string | null;
  partner_id?: string | null;
  partner_name?: string | null;
  driver_id?: string | null;
  courier_id?: string | null;
  delivery_address?: string | null;
  address_spec?: string | null;
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  subtotal?: number | null;
  subtotal_ht?: number | null;
  delivery_fee?: number | null;
  timbre_fiscal?: number | null;
  total_amount?: number | null;
  grand_total?: number | null;
  payment_method?: string | null;
  payment_status?: string | null;
  verification_code?: string | number | null;
  pin_code?: string | number | null;
  items?: Json | null;
  notes?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  status_updated_at?: string | null;
  [key: string]: Json | undefined;
}

export interface UpdateOrderStatusSafeArgs {
  p_order_id: string;
  p_new_status: OrderStatus | string;
  p_driver_id?: string | null;
  p_pin_code?: string | null;
}

export interface UpdateOrderStatusSafeResult {
  success: boolean;
  order_id: string;
  previous_status: string;
  new_status: string;
  driver_id?: string | null;
  trial_active?: boolean;
  commission_ht?: number;
  commission_tva_19?: number;
  commission_ttc?: number;
  partner_net?: number;
  financial_settlement?: boolean;
}

export interface AdminSettleDriverCashArgs {
  p_driver_id: string;
  p_amount_tnd: number;
  p_note?: string | null;
}

export interface AdminSettleDriverCashResult {
  success?: boolean;
  driver_id?: string;
  settled_amount?: number;
  remaining_cash_balance?: number;
  message?: string;
  error?: string;
}

export interface FinancialLedgerEntryRow {
  id: string;
  order_id: string | null;
  driver_id: string | null;
  partner_id: string | null;
  entry_type: string;
  amount_tnd: number | string;
  direction: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  [key: string]: Json | undefined;
}

export interface DriverSettlementRow {
  id: string;
  driver_id: string;
  amount_tnd: number | string;
  settled_by: string;
  reference_note: string | null;
  created_at: string;
  [key: string]: Json | undefined;
}

interface GenericTableDef {
  Row: Record<string, Json | undefined>;
  Insert: Record<string, Json | undefined>;
  Update: Record<string, Json | undefined>;
  Relationships: [];
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name?: string | null;
          phone?: string | null;
          role?: string | null;
          [key: string]: Json | undefined;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          phone?: string | null;
          role?: string | null;
          [key: string]: Json | undefined;
        };
        Update: {
          id?: string;
          full_name?: string | null;
          phone?: string | null;
          role?: string | null;
          [key: string]: Json | undefined;
        };
        Relationships: [];
      };
      drivers: {
        Row: {
          id: string;
          user_id?: string | null;
          full_name?: string | null;
          phone?: string | null;
          status?: string | null;
          current_cash_balance?: number | string | null;
          caisse_terrain_current?: number | string | null;
          total_commissions_owed?: number | string | null;
          max_cash_threshold?: number | string | null;
          is_frozen?: boolean | null;
          is_online?: boolean | null;
          is_active?: boolean | null;
          updated_at?: string | null;
          [key: string]: Json | undefined;
        };
        Insert: Record<string, Json | undefined>;
        Update: Record<string, Json | undefined>;
        Relationships: [];
      };
      orders: {
        Row: Record<string, Json | undefined>;
        Insert: Record<string, Json | undefined>;
        Update: Record<string, Json | undefined>;
        Relationships: [];
      };
      financial_ledger_entries: {
        Row: Record<string, Json | undefined>;
        Insert: Record<string, Json | undefined>;
        Update: Record<string, Json | undefined>;
        Relationships: [];
      };
      driver_settlements: {
        Row: Record<string, Json | undefined>;
        Insert: Record<string, Json | undefined>;
        Update: Record<string, Json | undefined>;
        Relationships: [];
      };
      [key: string]: GenericTableDef;
    };
    Views: Record<string, never>;
    Functions: {
      update_order_status_safe: {
        Args: Record<string, unknown>;
        Returns: UpdateOrderStatusSafeResult | Record<string, unknown> | Json;
      };
      admin_settle_driver_cash: {
        Args: Record<string, unknown>;
        Returns: AdminSettleDriverCashResult | Record<string, unknown> | Json;
      };
      [key: string]: {
        Args: Record<string, unknown>;
        Returns: unknown;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export interface DriverLocationRow {
  driver_id: string;
  latitude: number;
  longitude: number;
  updated_at: string;
}

export interface AdminSettleDriverCashArgs {
  p_driver_id: string;
  p_amount_tnd: number;
  p_notes?: string | null;
}
