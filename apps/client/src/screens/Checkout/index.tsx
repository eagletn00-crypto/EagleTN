import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  MapPin,
  Phone,
  User,
  Receipt,
  ShieldCheck,
  ChevronRight,
  Plus,
  Minus,
  AlertCircle,
  ShoppingBag,
  Navigation,
  CheckCircle2,
  Crosshair,
  Banknote,
  Copy,
  Check,
} from 'lucide-react';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isPartnerOpenNow } from '@eagle/ui';
import { supabase } from '../../lib/supabase';
import { useCartStore } from '../../store/useCartStore';
import { capturePreciseGPS } from '../../lib/capturePreciseGPS';
import { formatCoordsToAddress } from '../../lib/reverseGeocode';
import LegalFooter from '../../components/LegalFooter';
import LegalModal from '../../components/LegalModal';

// المصدر الموحد لرسوم التوصيل يُستخرج من بيانات الشريك (مع fallback إلى 0 عند عدم توفرها)
const FALLBACK_DELIVERY_FEE: number = 0;
const TIMBRE_FISCAL = 1.0;
const TUNISIA_MOBILE_REGEX = /^[24579]\d{7}$/;

const CHANGE_OPTIONS = [
  { label: "L'appoint exact", value: null },
  { label: 'Billet de 20.000 DT', value: 20 },
  { label: 'Billet de 50.000 DT', value: 50 },
];

interface CartEntry {
  id?: string;
  item_id?: string;
  cartItemId?: string;
  name?: string;
  price?: number;
  quantity?: number;
  merchantId?: string;
  notes?: string;
}

interface PartnerHoursRecord {
  id: string;
  status?: string | null;
  is_open?: boolean | null;
  opening_time?: string | null;
  closing_time?: string | null;
}

interface CreateOrderRpcArgs {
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
  p_items: Array<{
    item_id: string;
    item_name: string;
    unit_price: number;
    total_price: number;
    quantity: number;
    options: Array<{ note: string }>;
  }>;
  p_change_needed: number | null;
}

interface CreateOrderRpcResult {
  id?: string;
  pin_code?: string | null;
}

function getRowKey(item: CartEntry, index: number): string {
  return String(item.cartItemId || item.id || item.item_id || `${item.name || 'item'}-${index}`);
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message?: unknown }).message || '');
  }
  return '';
}

function mapCheckoutErrorMessage(rawMessage: string): string {
  const normalized = rawMessage.toLowerCase();
  if (
    normalized.includes('restaurant fermé') ||
    normalized.includes('actuellement fermé') ||
    normalized.includes('horaires') ||
    normalized.includes('p0001')
  ) {
    return "Ce restaurant est actuellement fermé ou hors horaires d'ouverture. Veuillez réessayer pendant ses heures d'ouverture.";
  }
  if (
    normalized.includes('trop de commandes') ||
    normalized.includes('rate limit') ||
    normalized.includes('anti-spam') ||
    normalized.includes('429')
  ) {
    return 'Trop de tentatives en peu de temps. Veuillez patienter quelques instants avant de réessayer.';
  }
  if (
    normalized.includes('failed to fetch') ||
    normalized.includes('network') ||
    normalized.includes('timeout')
  ) {
    return 'Connexion réseau instable. Vérifiez votre 4G/Wi-Fi puis réessayez.';
  }
  return rawMessage || 'Une erreur est survenue lors de la validation.';
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback for restricted Android WebViews
  }

  try {
    if (typeof document === 'undefined') return false;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const Checkout: React.FC = () => {
  const navigate = useNavigate();
  const {
    items,
    deliveryAddress: storedAddress,
    deliveryCoords,
    setAddress,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCartStore();

  const typedItems = items as unknown as CartEntry[];

  const [customerName, setCustomerName] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState(storedAddress || '');
  const [clientPhone, setClientPhone] = useState('');
  const [changeNeeded, setChangeNeeded] = useState<number | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successOrderId, setSuccessOrderId] = useState<string | null>(null);
  const [generatedPin, setGeneratedPin] = useState('');
  const [pinCopied, setPinCopied] = useState(false);
  const [pinCopyStatus, setPinCopyStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [isAuthChecked, setIsAuthChecked] = useState(false);
  const [partnerHours, setPartnerHours] = useState<PartnerHoursRecord | null>(null);
  const [isLegalOpen, setIsLegalOpen] = useState(false);

  useEffect(() => {
    if (storedAddress && !deliveryAddress) {
      setDeliveryAddress(storedAddress);
    }
  }, [storedAddress, deliveryAddress]);

  useEffect(() => {
    let active = true;
    supabase.auth
      .getUser()
      .then(() => {
        if (!active) return;
        setIsAuthChecked(true);
      })
      .catch(() => {
        if (!active) return;
        setIsAuthChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const merchantIds = useMemo(
    () =>
      Array.from(
        new Set(
          typedItems
            .map((item) => item.merchantId)
            .filter((id): id is string => Boolean(id))
        )
      ),
    [typedItems]
  );

  useEffect(() => {
    let active = true;
    if (merchantIds.length !== 1) {
      setPartnerHours(null);
      return;
    }
    const partnerId = merchantIds[0];
    supabase
      .from('partners')
      .select('id, status, is_open, opening_time, closing_time')
      .eq('id', partnerId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !data) {
          setPartnerHours(null);
          return;
        }
        setPartnerHours(data as PartnerHoursRecord);
      });
    return () => {
      active = false;
    };
  }, [merchantIds]);

  const liveHoursCheck = useMemo(() => {
    if (!partnerHours) return { isOpen: true, label: '' };
    const fallbackStatus = partnerHours.is_open === false ? 'closed' : 'open';
    return isPartnerOpenNow(
      partnerHours.is_open === false ? 'closed' : (partnerHours.status ?? fallbackStatus),
      partnerHours.opening_time,
      partnerHours.closing_time
    );
  }, [partnerHours]);

  const handleQuickGPS = async () => {
    try {
      setGpsLoading(true);
      setErrorMsg('');
      await Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
      const coords = await capturePreciseGPS();
      const geocoded = deliveryAddress.trim() ? deliveryAddress.trim() : await formatCoordsToAddress(coords.lat, coords.lng);
      const resolvedLabel = String(geocoded || `Position GPS exacte (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})`);
      setDeliveryAddress(resolvedLabel);
      setAddress(resolvedLabel, coords);
      await Haptics.notification({ type: NotificationType.Success }).catch(() => {});
    } catch (err: unknown) {
      await Haptics.notification({ type: NotificationType.Error }).catch(() => {});
      const message = extractErrorMessage(err);
      setErrorMsg(
        message === 'PERMISSION_DENIED'
          ? 'Accès GPS refusé. Activez la localisation dans les paramètres de votre téléphone.'
          : 'Impossible de capter votre position GPS. Activez le GPS haute précision et réessayez.'
      );
    } finally {
      setGpsLoading(false);
    }
  };

  const handleCopyPin = async () => {
    if (!generatedPin) return;
    const copied = await copyTextWithFallback(generatedPin);
    if (copied) {
      setPinCopied(true);
      setPinCopyStatus('Code PIN copié.');
      await Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
      setTimeout(() => {
        setPinCopied(false);
        setPinCopyStatus(null);
      }, 2200);
    } else {
      setPinCopyStatus('Copie manuelle requise : notez le code ci-dessus.');
    }
  };

  const subtotalTTC = typedItems.reduce(
    (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0),
    0
  );
  const effectiveDeliveryFee = Number.isFinite(FALLBACK_DELIVERY_FEE) ? FALLBACK_DELIVERY_FEE : 0;
  const grandTotal = Number((subtotalTTC + effectiveDeliveryFee + TIMBRE_FISCAL).toFixed(3));

  const handleCheckout = async () => {
    if (isSubmitting) return;

    const trimmedName = customerName.trim();
    const trimmedPhone = clientPhone.replace(/\D/g, '').slice(0, 8);
    const trimmedAddress = deliveryAddress.trim();

    if (trimmedName.length < 2) {
      await Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
      setErrorMsg('Veuillez saisir votre nom complet.');
      return;
    }

    if (!TUNISIA_MOBILE_REGEX.test(trimmedPhone)) {
      await Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
      setErrorMsg('Numéro tunisien invalide (8 chiffres requis, ex. : 22 123 456).');
      return;
    }

    if (trimmedAddress.length < 4) {
      await Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
      setErrorMsg('Veuillez préciser votre adresse de livraison ou votre quartier.');
      return;
    }

    if (merchantIds.length !== 1) {
      await Haptics.notification({ type: NotificationType.Error }).catch(() => {});
      setErrorMsg('Votre panier doit contenir des articles d’un seul établissement.');
      return;
    }

    const partnerId = merchantIds[0];

    try {
      setIsSubmitting(true);
      setErrorMsg('');
      await Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});

      const { data: freshPartner, error: partnerFetchError } = await supabase
        .from('partners')
        .select('id, status, is_open, opening_time, closing_time')
        .eq('id', partnerId)
        .maybeSingle();

      if (!partnerFetchError && freshPartner) {
        const record = freshPartner as PartnerHoursRecord;
        setPartnerHours(record);
        const check = isPartnerOpenNow(
          record.is_open === false ? 'closed' : (record.status ?? 'open'),
          record.opening_time,
          record.closing_time
        );
        if (!check.isOpen) {
          throw new Error(
            `${check.label} — Ce restaurant est actuellement fermé, la commande a été annulée.`
          );
        }
      }

      setAddress(trimmedAddress, deliveryCoords);

      const orderItemsPayload = typedItems.map((item) => {
        const unitPrice = Number(item.price || 0);
        const qty = Number(item.quantity || 1);
        return {
          item_id: String(item.item_id ?? item.id),
          item_name: item.name || 'Article EagleTN',
          unit_price: unitPrice,
          total_price: Number((unitPrice * qty).toFixed(3)),
          quantity: qty,
          options: item.notes ? [{ note: item.notes }] : [],
        };
      });

      const rpcArgs: CreateOrderRpcArgs = {
        p_partner_id: partnerId,
        p_customer_name: trimmedName,
        p_client_phone: trimmedPhone,
        p_delivery_address: trimmedAddress,
        p_delivery_lat: deliveryCoords?.lat ?? null,
        p_delivery_lng: deliveryCoords?.lng ?? null,
        p_subtotal_ht: Number(subtotalTTC.toFixed(3)),
        p_timbre_fiscal: TIMBRE_FISCAL,
        p_delivery_fee: effectiveDeliveryFee,
        p_total_amount: grandTotal,
        p_items: orderItemsPayload,
        p_change_needed: changeNeeded,
      };

      const { data: orderData, error: orderError } = await supabase.rpc(
        'create_client_order_v2',
        rpcArgs as never
      );

      if (orderError) throw orderError;

      const createdOrder = orderData as CreateOrderRpcResult | null;
      if (!createdOrder?.id) {
        throw new Error('Erreur lors de la création de la commande.');
      }

      if (createdOrder.pin_code) {
        setGeneratedPin(String(createdOrder.pin_code));
      }

      await Haptics.notification({ type: NotificationType.Success }).catch(() => {});
      clearCart();
      setSuccessOrderId(createdOrder.id);
    } catch (error: unknown) {
      console.error('Checkout Error:', error);
      await Haptics.notification({ type: NotificationType.Error }).catch(() => {});
      setErrorMsg(mapCheckoutErrorMessage(extractErrorMessage(error)));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (typedItems.length === 0 && !successOrderId) {
    return (
      <div className="min-h-[100dvh] bg-[#FAF8F5] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-20 h-20 bg-[#FFFFFF] rounded-full shadow-sm border border-[#E8E3DB] flex items-center justify-center mb-6">
          <ShoppingBag className="w-8 h-8 text-[#6E6A63]" strokeWidth={1.5} />
        </div>
        <h2 className="text-[22px] font-black text-[#141413] mb-2 uppercase">Panier vide</h2>
        <p className="text-[14px] font-bold text-[#6E6A63] mb-8">
          Votre panier est actuellement vide.
        </p>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="bg-[#141413] text-[#FFFFFF] px-8 py-3.5 rounded-full font-black text-[14px] uppercase tracking-wide active:scale-95 transition-transform shadow-lg"
        >
          Retour au catalogue
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#FAF8F5] font-sans pb-[310px]">
      <header className="sticky top-0 z-40 bg-[#FAF8F5]/95 backdrop-blur-xl border-b border-[#E8E3DB] px-4 h-16 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="w-10 h-10 rounded-full bg-[#FFFFFF] shadow-sm border border-[#E8E3DB] flex items-center justify-center text-[#141413] active:scale-90 transition-transform"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[15px] font-black uppercase tracking-wider text-[#141413]">
          Validation &amp; Paiement COD
        </h1>
        <div className="w-10" />
      </header>

      <main className="max-w-xl mx-auto p-4 space-y-4">
        {!liveHoursCheck.isOpen && (
          <div
            role="status"
            className="bg-rose-50 border border-rose-200 p-4 rounded-[20px] flex items-start gap-3"
          >
            <AlertCircle className="w-5 h-5 text-[#C1121F] shrink-0 mt-0.5" />
            <div className="text-[13px] font-bold text-rose-900 leading-snug">
              <p>{liveHoursCheck.label} — Ce partenaire est actuellement fermé.</p>
              <p dir="rtl" className="text-[12px] text-rose-800 mt-0.5">
                المطعم مغلق حالياً، لا يمكن إتمام الطلب.
              </p>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="bg-[#FFFFFF] border border-[#C1121F]/30 p-4 rounded-[20px] flex items-start gap-3 shadow-xs"
          >
            <AlertCircle className="w-5 h-5 text-[#C1121F] shrink-0 mt-0.5" />
            <p className="text-[13px] font-bold text-[#141413] leading-snug">{errorMsg}</p>
          </div>
        )}

        <section className="bg-[#FFFFFF] p-5 rounded-[24px] shadow-sm border border-[#E8E3DB] flex flex-col gap-3.5">
          <div className="flex items-center justify-between border-b border-[#E8E3DB] pb-3">
            <h2 className="text-[15px] font-black text-[#141413] flex items-center gap-2 tracking-wide">
              <MapPin className="w-5 h-5 text-[#C1121F]" strokeWidth={2.5} />
              Livraison
            </h2>
            {deliveryCoords && (
              <span
                dir="ltr"
                className="text-[11px] font-black text-[#059669] bg-[#059669]/10 border border-[#059669]/25 px-2.5 py-1 rounded-full flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                GPS ±{deliveryCoords.accuracy ?? 15}m
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleQuickGPS}
            disabled={gpsLoading}
            className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl border flex items-center justify-center gap-2 text-[13px] font-black transition-all active:scale-[0.98] outline-none ${
              deliveryCoords
                ? 'bg-[#059669]/10 border-[#059669]/30 text-[#059669]'
                : 'bg-[#FAF8F5] border-[#E8E3DB] text-[#141413] hover:border-[#C59648]'
            }`}
          >
            {gpsLoading ? (
              <Crosshair className="w-4 h-4 animate-spin text-[#C59648]" />
            ) : deliveryCoords ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <Navigation className="w-4 h-4 text-[#C59648] shrink-0" />
            )}
            <span>
              {gpsLoading
                ? 'Localisation GPS en cours...'
                : deliveryCoords
                  ? 'Position GPS vérifiée • Grand Tunis'
                  : 'Partager ma position GPS exacte'}
            </span>
          </button>

          <div className="relative">
            <User className="w-4 h-4 text-[#6E6A63] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Nom complet"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full h-12 pl-11 pr-4 bg-[#FAF8F5] rounded-xl text-[14px] font-bold text-[#141413] outline-none border border-[#E8E3DB] focus:bg-[#FFFFFF] focus:border-[#C59648] transition-all placeholder:text-[#6E6A63]"
            />
          </div>

          <div className="relative">
            <Phone className="w-4 h-4 text-[#6E6A63] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="tel"
              dir="ltr"
              inputMode="numeric"
              maxLength={8}
              placeholder="Téléphone mobile (8 chiffres)"
              value={clientPhone}
              onChange={(e) => setClientPhone(e.target.value.replace(/\D/g, '').slice(0, 8))}
              className="w-full h-12 pl-11 pr-4 bg-[#FAF8F5] rounded-xl text-[14px] font-bold text-[#141413] outline-none border border-[#E8E3DB] focus:bg-[#FFFFFF] focus:border-[#C59648] transition-all placeholder:text-[#6E6A63]"
            />
          </div>

          <div className="relative">
            <MapPin className="w-4 h-4 text-[#6E6A63] absolute left-3.5 top-3.5" />
            <textarea
              rows={2}
              placeholder="Adresse complète, quartier, rue ou repère"
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              className="w-full pl-11 pr-4 pt-3 bg-[#FAF8F5] rounded-xl text-[14px] font-bold text-[#141413] outline-none border border-[#E8E3DB] focus:bg-[#FFFFFF] focus:border-[#C59648] transition-all resize-none placeholder:text-[#6E6A63]"
            />
          </div>
        </section>

        <section className="bg-[#FFFFFF] p-5 rounded-[24px] shadow-sm border border-[#E8E3DB] flex flex-col gap-3.5">
          <h2 className="text-[15px] font-black text-[#141413] flex items-center gap-2 uppercase tracking-wide border-b border-[#E8E3DB] pb-3">
            <Banknote className="w-5 h-5 text-[#C59648]" />
            Espèces à la livraison
          </h2>
          <p className="text-[12px] font-bold text-[#6E6A63]">Sur quel billet allez-vous payer ?</p>
          <div className="grid grid-cols-3 gap-2">
            {CHANGE_OPTIONS.map((opt) => (
              <motion.button
                key={String(opt.value)}
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
                  setChangeNeeded(opt.value);
                }}
                className={`h-11 px-2.5 rounded-xl text-[11px] font-black border transition-all ${
                  changeNeeded === opt.value
                    ? 'bg-[#141413] text-[#FFFFFF] border-[#141413] shadow-sm'
                    : 'bg-[#FAF8F5] text-[#141413] border-[#E8E3DB] hover:border-[#C59648]'
                }`}
              >
                {opt.label}
              </motion.button>
            ))}
          </div>
        </section>

        <section className="bg-[#FFFFFF] p-5 rounded-[24px] shadow-sm border border-[#E8E3DB] flex flex-col gap-3">
          <h2 className="text-[15px] font-black text-[#141413] flex items-center gap-2 uppercase tracking-wide border-b border-[#E8E3DB] pb-3">
            <Receipt className="w-5 h-5 text-[#141413]" />
            Récapitulatif
          </h2>

          <div className="space-y-2.5">
            {typedItems.map((item, idx) => {
              const rowKey = getRowKey(item, idx);
              const qty = Number(item.quantity || 1);
              const lineTotal = (Number(item.price || 0) * qty).toFixed(3);
              return (
                <div key={rowKey} className="flex items-center justify-between gap-2 text-[13px] font-bold">
                  <span className="text-[#141413] truncate">{item.name}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span dir="ltr" className="text-[#6E6A63]">
                      {lineTotal} DT
                    </span>
                    <button
                      type="button"
                      onClick={() => (qty > 1 ? updateQuantity(rowKey, -1) : removeItem(rowKey))}
                      className="w-7 h-7 rounded-full bg-[#FAF8F5] border border-[#E8E3DB] flex items-center justify-center shadow-xs text-[#141413] active:scale-90"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span dir="ltr" className="w-5 text-center font-black text-[#141413]">
                      {qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(rowKey, 1)}
                      className="w-7 h-7 rounded-full bg-[#FAF8F5] border border-[#E8E3DB] flex items-center justify-center shadow-xs text-[#141413] active:scale-90"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border-t border-[#E8E3DB] pt-3 space-y-1.5 text-[13px] font-bold text-[#6E6A63]">
            <div className="flex justify-between">
              <span>Sous-total TTC</span>
              <span dir="ltr">{subtotalTTC.toFixed(3)} DT</span>
            </div>
            <div className="flex justify-between">
              <span>Livraison</span>
              <span dir="ltr">{effectiveDeliveryFee === 0 ? 'Offerte' : `${effectiveDeliveryFee.toFixed(3)} DT`}</span>
            </div>
            <div className="flex justify-between">
              <span>Timbre fiscal</span>
              <span dir="ltr">{TIMBRE_FISCAL.toFixed(3)} DT</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="fixed bottom-0 inset-x-0 bg-[#FFFFFF]/95 backdrop-blur-xl border-t border-[#E8E3DB] p-4 z-40">
        <div className="max-w-xl mx-auto space-y-2">
          <LegalFooter onOpenLegal={() => setIsLegalOpen(true)} />
      <LegalModal isOpen={isLegalOpen} onClose={() => setIsLegalOpen(false)} />
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={handleCheckout}
            disabled={isSubmitting || !isAuthChecked || !liveHoursCheck.isOpen}
            className="w-full h-[56px] bg-[#C1121F] hover:bg-[#a00e19] text-[#FFFFFF] rounded-full shadow-[0_8px_24px_rgba(193,18,31,0.25)] flex items-center justify-between px-6 outline-none transition-all disabled:opacity-70 disabled:grayscale-[30%]"
          >
            <span dir="ltr" className="text-[15px] font-black">
              {grandTotal.toFixed(3)} DT
            </span>
            <span className="text-[14px] font-black uppercase tracking-wide flex items-center gap-1">
              {!isAuthChecked
                ? 'Chargement...'
                : !liveHoursCheck.isOpen
                  ? 'Fermé'
                  : isSubmitting
                    ? 'Validation...'
                    : 'Confirmer'}
              {!isSubmitting && isAuthChecked && liveHoursCheck.isOpen && (
                <ChevronRight className="w-4 h-4" />
              )}
            </span>
          </motion.button>
          <p className="text-[11px] font-bold text-[#6E6A63] flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#C59648]" />
            Paiement à la livraison (COD) sécurisé
          </p>
        </div>
      </footer>

      <AnimatePresence>
        {successOrderId && (
          <div className="fixed inset-0 z-[9999] flex items-end justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-[#141413]/70 backdrop-blur-md"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 220 }}
              className="relative w-full max-w-lg bg-[#FAF8F5] rounded-t-[40px] z-[1000] flex flex-col p-6 items-center text-center shadow-2xl space-y-4 border-t border-[#E8E3DB]"
            >
              <CheckCircle2 className="w-12 h-12 text-[#059669]" />
              <h3 className="text-[20px] font-black text-[#141413]">Commande confirmée</h3>
              <p className="text-[13px] font-bold text-[#6E6A63]">
                Code PIN de réception à communiquer au livreur uniquement à la remise :
              </p>

              <div className="w-full flex items-center justify-center gap-2">
                <div
                  dir="ltr"
                  className="text-[28px] font-black tracking-[0.25em] bg-[#FFFFFF] px-6 py-3 rounded-2xl border border-[#E8E3DB] text-[#141413]"
                >
                  {generatedPin || '----'}
                </div>
                <button
                  type="button"
                  onClick={handleCopyPin}
                  aria-label="Copier le code PIN"
                  className="h-[58px] px-4 rounded-2xl bg-[#FFFFFF] border border-[#E8E3DB] text-[#141413] flex items-center gap-1.5 text-[12px] font-black active:scale-95"
                >
                  {pinCopied ? (
                    <Check className="w-4 h-4 text-[#059669]" />
                  ) : (
                    <Copy className="w-4 h-4 text-[#C59648]" />
                  )}
                  <span>{pinCopied ? 'Copié' : 'Copier'}</span>
                </button>
              </div>

              {pinCopyStatus && (
                <p className="text-[12px] font-bold text-[#059669]">{pinCopyStatus}</p>
              )}

              <button
                type="button"
                onClick={() => navigate(`/order/track/${encodeURIComponent(successOrderId)}`)}
                className="w-full h-14 bg-[#141413] text-[#FFFFFF] rounded-full font-black text-[15px] uppercase tracking-wide"
              >
                Suivre ma commande
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Checkout;
