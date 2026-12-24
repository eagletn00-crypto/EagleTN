import { useRef } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface CheckoutItemInput {
  item_id: string;
  item_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  options?: unknown[];
}

export interface CreateOrderRpcParams {
  p_partner_id: string;
  p_customer_name: string;
  p_client_phone: string;
  p_delivery_address: string;
  p_delivery_lat: number | null;
  p_delivery_lng: number | null;
  p_subtotal_ht: number;
  p_timbre_fiscal: number;
  p_delivery_fee: number;
  p_total_amount: number;
  p_items: CheckoutItemInput[];
  p_idempotency_key: string;
  p_change_needed: number | null;
}

export interface CreateOrderRpcResult {
  id: string;
  pin_code: string | null;
  idempotent_replay?: boolean;
}

function createUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const rand = (Math.random() * 16) | 0;
    const val = ch === 'x' ? rand : (rand & 0x3) | 0x8;
    return val.toString(16);
  });
}

function buildCartFingerprint(
  partnerId: string,
  items: CheckoutItemInput[],
  subtotalHt: number,
  timbreFiscal: number,
  deliveryFee: number,
  totalAmount: number,
  changeNeeded: number | null
): string {
  const normalizedItems = [...items]
    .map((i) => ({
      id: i.item_id,
      q: i.quantity,
      u: Number(i.unit_price.toFixed(3)),
      t: Number(i.total_price.toFixed(3)),
      opts: i.options ?? [],
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  return JSON.stringify({
    partnerId,
    subtotalHt: Number(subtotalHt.toFixed(3)),
    timbreFiscal: Number(timbreFiscal.toFixed(3)),
    deliveryFee: Number(deliveryFee.toFixed(3)),
    totalAmount: Number(totalAmount.toFixed(3)),
    changeNeeded: changeNeeded === null ? null : Number(changeNeeded.toFixed(3)),
    items: normalizedItems,
  });
}

export function useIdempotentOrderSubmit(supabase: SupabaseClient) {
  const attemptRef = useRef<{ key: string; fingerprint: string } | null>(null);
  const inFlightRef = useRef<Promise<CreateOrderRpcResult> | null>(null);

  async function submitOrder(input: {
    partnerId: string;
    customerName: string;
    clientPhone: string;
    deliveryAddress: string;
    deliveryLat: number | null;
    deliveryLng: number | null;
    subtotalHt: number;
    timbreFiscal: number;
    deliveryFee: number;
    totalAmount: number;
    items: CheckoutItemInput[];
    changeNeeded: number | null;
  }): Promise<CreateOrderRpcResult> {
    if (inFlightRef.current) {
      return inFlightRef.current;
    }

    const fingerprint = buildCartFingerprint(
      input.partnerId,
      input.items,
      input.subtotalHt,
      input.timbreFiscal,
      input.deliveryFee,
      input.totalAmount,
      input.changeNeeded
    );

    if (!attemptRef.current || attemptRef.current.fingerprint !== fingerprint) {
      attemptRef.current = {
        key: createUuidV4(),
        fingerprint,
      };
    }

    const args: CreateOrderRpcParams = {
      p_partner_id: input.partnerId,
      p_customer_name: input.customerName.trim(),
      p_client_phone: input.clientPhone.trim(),
      p_delivery_address: input.deliveryAddress.trim(),
      p_delivery_lat: input.deliveryLat,
      p_delivery_lng: input.deliveryLng,
      p_subtotal_ht: Number(input.subtotalHt.toFixed(3)),
      p_timbre_fiscal: Number(input.timbreFiscal.toFixed(3)),
      p_delivery_fee: Number(input.deliveryFee.toFixed(3)),
      p_total_amount: Number(input.totalAmount.toFixed(3)),
      p_items: input.items,
      p_idempotency_key: attemptRef.current.key,
      p_change_needed:
        input.changeNeeded === null ? null : Number(input.changeNeeded.toFixed(3)),
    };

    const run = async (): Promise<CreateOrderRpcResult> => {
      const { data, error } = await supabase.rpc(
        'create_client_order_v2',
        args as never
      );
      if (error) {
        throw error;
      }

      attemptRef.current = null;
      return data as CreateOrderRpcResult;
    };

    inFlightRef.current = run().finally(() => {
      inFlightRef.current = null;
    });

    return inFlightRef.current;
  }

  function resetAttemptKey() {
    attemptRef.current = null;
  }

  return { submitOrder, resetAttemptKey };
}
