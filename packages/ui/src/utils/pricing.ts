export const DEFAULT_TIMBRE_FISCAL = 1.0;

export interface CodOrderPricingInput {
  subtotal: number;
  deliveryFee: number;
  timbreFiscal?: number;
  discount?: number;
}

export interface CodOrderPricingResult {
  subtotal: number;
  deliveryFee: number;
  timbreFiscal: number;
  discount: number;
  grandTotal: number;
  formatted: {
    subtotal: string;
    deliveryFee: string;
    timbreFiscal: string;
    discount: string;
    grandTotal: string;
  };
}

export function roundTnd(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round((amount + Number.EPSILON) * 1000) / 1000;
}

export function formatTnd(amount: number): string {
  return `${roundTnd(amount).toFixed(3)} DT`;
}

export function calculateCodOrderPricing(
  input: CodOrderPricingInput
): CodOrderPricingResult {
  const subtotal = Math.max(0, roundTnd(input.subtotal));
  const deliveryFee = Math.max(0, roundTnd(input.deliveryFee));
  const timbreFiscal = Math.max(
    0,
    roundTnd(input.timbreFiscal ?? DEFAULT_TIMBRE_FISCAL)
  );
  const discount = Math.max(0, roundTnd(input.discount ?? 0));

  const grandTotal = Math.max(
    0,
    roundTnd(subtotal + deliveryFee + timbreFiscal - discount)
  );

  return {
    subtotal,
    deliveryFee,
    timbreFiscal,
    discount,
    grandTotal,
    formatted: {
      subtotal: formatTnd(subtotal),
      deliveryFee: formatTnd(deliveryFee),
      timbreFiscal: formatTnd(timbreFiscal),
      discount: formatTnd(discount),
      grandTotal: formatTnd(grandTotal),
    },
  };
}
