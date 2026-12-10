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
  | 'ready_for_pickup'
  | 'on_the_way'
  | 'delivered'
  | 'cancelled';

export type Database = {
  public: {
    Tables: {
      orders: {
        Row: {
          id: string;
          client_id?: string | null;
          partner_id: string;
          driver_id?: string | null;
          status: string;
          items?: Json;
          created_at?: string;
          updated_at?: string;
          status_updated_at?: string | null;
          order_code?: string | null;
          short_code?: string | null;
          restaurant_name?: string | null;
          restaurant_phone?: string | null;
          customer_name?: string | null;
          client_name?: string | null;
          customer_phone?: string | null;
          client_phone?: string | null;
          customer_address?: string | null;
          delivery_address?: string | null;
          delivery_fee?: number | null;
          order_value?: number | null;
          subtotal_ht?: number | null;
          tva_amount?: number | null;
          timbre_fiscal?: number | null;
          total_amount?: number | null;
          grand_total?: number | null;
          platform_fee?: number | null;
          driver_earning?: number | null;
          partner_payout?: number | null;
          lat?: number | null;
          lng?: number | null;
          delivery_lat?: number | null;
          delivery_lng?: number | null;
          driver_lat?: number | null;
          driver_lng?: number | null;
          pickup_lat?: number | null;
          pickup_lng?: number | null;
          pin_code?: string | null;
          verification_code?: string | null;
          payment_status?: string | null;
        };
        Insert: {
          id?: string;
          client_id?: string | null;
          partner_id: string;
          driver_id?: string | null;
          status?: string;
          items?: Json;
          created_at?: string;
          updated_at?: string;
          status_updated_at?: string | null;
          order_code?: string | null;
          short_code?: string | null;
          restaurant_name?: string | null;
          restaurant_phone?: string | null;
          customer_name?: string | null;
          client_name?: string | null;
          customer_phone?: string | null;
          client_phone?: string | null;
          customer_address?: string | null;
          delivery_address?: string | null;
          delivery_fee?: number | null;
          order_value?: number | null;
          subtotal_ht?: number | null;
          tva_amount?: number | null;
          timbre_fiscal?: number | null;
          total_amount?: number | null;
          grand_total?: number | null;
          platform_fee?: number | null;
          driver_earning?: number | null;
          partner_payout?: number | null;
          lat?: number | null;
          lng?: number | null;
          delivery_lat?: number | null;
          delivery_lng?: number | null;
          driver_lat?: number | null;
          driver_lng?: number | null;
          pickup_lat?: number | null;
          pickup_lng?: number | null;
          pin_code?: string | null;
          verification_code?: string | null;
          payment_status?: string | null;
        };
        Update: {
          id?: string;
          client_id?: string | null;
          partner_id?: string;
          driver_id?: string | null;
          status?: string;
          items?: Json;
          created_at?: string;
          updated_at?: string;
          status_updated_at?: string | null;
          order_code?: string | null;
          short_code?: string | null;
          restaurant_name?: string | null;
          restaurant_phone?: string | null;
          customer_name?: string | null;
          client_name?: string | null;
          customer_phone?: string | null;
          client_phone?: string | null;
          customer_address?: string | null;
          delivery_address?: string | null;
          delivery_fee?: number | null;
          order_value?: number | null;
          subtotal_ht?: number | null;
          tva_amount?: number | null;
          timbre_fiscal?: number | null;
          total_amount?: number | null;
          grand_total?: number | null;
          platform_fee?: number | null;
          driver_earning?: number | null;
          partner_payout?: number | null;
          lat?: number | null;
          lng?: number | null;
          delivery_lat?: number | null;
          delivery_lng?: number | null;
          driver_lat?: number | null;
          driver_lng?: number | null;
          pickup_lat?: number | null;
          pickup_lng?: number | null;
          pin_code?: string | null;
          verification_code?: string | null;
          payment_status?: string | null;
        };
        Relationships: [];
      };
      order_items: {
        Row: any;
        Insert: any;
        Update: any;
        Relationships: [];
      };
      profiles: {
        Row: any;
        Insert: any;
        Update: any;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      update_order_status_safe: {
        Args: {
          p_order_id: string;
          p_new_status: string;
          p_driver_id?: string | null;
        };
        Returns: {
          success: boolean;
          order_id: string;
          previous_status: string;
          new_status: string;
          driver_id: string | null;
        };
      };
      admin_settle_driver_cash_v2: {
        Args: {
          p_driver_profile_id: string;
          p_settled_amount: number | null;
        };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export interface MenuItem {
  id: string;
  partner_id: string;
  name_fr: string;
  name_ar?: string;
  description?: string;
  price: number;
  image_url?: string;
  is_popular?: boolean;
  is_spicy?: boolean;
  category?: string;
}

export interface Restaurant {
  id: string;
  slug?: string;
  name: string;
  name_fr?: string;
  name_ar?: string;
  category: string;
  cover_image_url?: string;
  cover_url?: string;
  image_url?: string;
  rating?: number;
  delivery_time?: string;
  is_open?: boolean;
  delivery_fee?: number;
  is_featured?: boolean;
}

export interface Category {
  id: string;
  name: string;
  localLabel?: string;
  coverImageUrl?: string;
  merchantCount?: number;
}

export interface InvoiceLineItem {
  id: string;
  designation: string;
  quantity: number;
  unitPriceHT: number;
  tvaRate?: number;
  totalHT: number;
}

export interface InvoiceData {
  invoiceNumber: string;
  orderReference: string;
  issuedDate: string;
  dueDate?: string;
  paymentStatus: string;
  paymentMethod: string;
  deliveryMode: string;
  issuer: any;
  client: any;
  items: InvoiceLineItem[];
  subtotalHT: number;
  tvaAmount: number;
  deliveryFeeTTC: number;
  driverCommissionShare?: number;
  grandTotalTTC: number;
}

export interface CartItemPayload {
  id?: string;
  partner_id: string;
  name: string;
  price: number;
  quantity: number;
  image_url?: string;
}

export type Order = Database['public']['Tables']['orders']['Row'];
export type OrderInsert = Database['public']['Tables']['orders']['Insert'];
