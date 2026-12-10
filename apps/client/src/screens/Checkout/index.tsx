import { formatCoordsToAddress } from '../../lib/reverseGeocode';
import React, { useState, useEffect } from 'react';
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
} from 'lucide-react';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { supabase } from '../../lib/supabase';
import { useCartStore } from '../../store/useCartStore';
import { capturePreciseGPS } from '../../lib/capturePreciseGPS';

const DELIVERY_FEE: number = 0; // Livraison offerte
const TIMBRE_FISCAL = 1.0;

const CHANGE_OPTIONS = [
  { label: "L'Appoint exact", value: null },
  { label: 'Billet de 20.000 DT', value: 20 },
  { label: 'Billet de 50.000 DT', value: 50 },
];

export const Checkout: React.FC = () => {
  const navigate = useNavigate();
  const {
    items,
    deliveryAddress: storedAddress,
    deliveryCoords,
    setAddress,
    setDeliveryCoords,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCartStore();

  const [customerName, setCustomerName] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState(storedAddress || '');
  const [clientPhone, setClientPhone] = useState('');
  const [changeNeeded, setChangeNeeded] = useState<number | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successOrderId, setSuccessOrderId] = useState<string | null>(null);
  const [generatedPin, setGeneratedPin] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isAuthChecked, setIsAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<{ id: string } | null>(null);

  useEffect(() => {
    if (storedAddress && !deliveryAddress) {
      setDeliveryAddress(storedAddress);
    }
  }, [storedAddress, deliveryAddress]);

  useEffect(() => {
    let active = true;
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (!active) return;
        setCurrentUser(data.user ? { id: data.user.id } : null);
        setIsAuthChecked(true);
      })
      .catch(() => {
        if (!active) return;
        setCurrentUser(null);
        setIsAuthChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const handleQuickGPS = async () => {
    try {
      setGpsLoading(true);
      setErrorMsg('');
      await Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
      const coords = await capturePreciseGPS();
      setDeliveryCoords(coords);
      if (!deliveryAddress.trim()) {
        const autoLabel = `Position GPS exacte (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})`;
        setDeliveryAddress(autoLabel);
        setAddress(autoLabel, coords);
      } else {
        setAddress(deliveryAddress.trim(), coords);
      }
      await Haptics.notification({ type: NotificationType.Success }).catch(() => {});
    } catch (err: any) {
      await Haptics.notification({ type: NotificationType.Error }).catch(() => {});
      setErrorMsg(
        err?.message === 'PERMISSION_DENIED'
          ? 'Acces GPS refuse. Activez la localisation dans les parametres de votre telephone.'
          : 'Impossible de capter votre position GPS. Activez le GPS haute precision et reessayez.'
      );
    } finally {
      setGpsLoading(false);
    }
  };

  const subtotalTTC = items.reduce(
    (sum: number, item: any) => sum + Number(item.price || 0) * Number(item.quantity || 0),
    0
  );
  const grandTotal = Number((subtotalTTC + DELIVERY_FEE + TIMBRE_FISCAL).toFixed(3));

  const handleCheckout = async () => {
    const trimmedName = customerName.trim();
    const trimmedPhone = clientPhone.trim();
    const trimmedAddress = deliveryAddress.trim();

    if (!trimmedName || !trimmedPhone || !trimmedAddress) {
      await Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
      setErrorMsg('Veuillez remplir tous les champs de livraison.');
      return;
    }

    const merchantIds = Array.from(
      new Set(items.map((item: any) => item.merchantId).filter(Boolean))
    );
    if (merchantIds.length !== 1) {
      await Haptics.notification({ type: NotificationType.Error }).catch(() => {});
      setErrorMsg(
        merchantIds.length === 0
          ? 'Identifiant du partenaire manquant. Veuillez vider le panier et reessayer.'
          : 'Votre panier contient des articles de plusieurs etablissements.'
      );
      return;
    }

    const partnerId = merchantIds[0];

    try {
      setIsSubmitting(true);
      setErrorMsg('');
      await Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});

      setAddress(trimmedAddress, deliveryCoords);

      const orderItemsPayload = items.map((item: any) => {
        const unitPrice = Number(item.price || 0);
        const qty = Number(item.quantity || 1);
        return {
          item_id: item.item_id ?? item.id,
          item_name: item.name || 'Article EagleTN',
          unit_price: unitPrice,
          total_price: Number((unitPrice * qty).toFixed(3)),
          quantity: qty,
          options: item.notes ? [{ note: item.notes }] : [],
        };
      });

      const { data: orderData, error: orderError } = await supabase.rpc(
        'create_client_order_v2',
        {
          p_partner_id: partnerId,
          p_customer_name: trimmedName,
          p_client_phone: trimmedPhone,
          p_delivery_address: trimmedAddress,
          p_delivery_lat: deliveryCoords?.lat ?? null,
          p_delivery_lng: deliveryCoords?.lng ?? null,
          p_subtotal_ht: Number(subtotalTTC.toFixed(3)),
          p_timbre_fiscal: TIMBRE_FISCAL,
          p_delivery_fee: DELIVERY_FEE,
          p_total_amount: grandTotal,
          p_items: orderItemsPayload,
        }
      );

      if (orderError) throw orderError;
      const createdOrder = orderData as { id?: string; pin_code?: string } | null;
      if (!createdOrder?.id) {
        throw new Error('Erreur lors de la creation de la commande.');
      }
      if (createdOrder.pin_code) {
        setGeneratedPin(createdOrder.pin_code);
      }

      await Haptics.notification({ type: NotificationType.Success }).catch(() => {});
      clearCart();
      setSuccessOrderId(createdOrder.id);
    } catch (error: any) {
      console.error('Checkout Error:', error);
      await Haptics.notification({ type: NotificationType.Error }).catch(() => {});
      setErrorMsg(error?.message || 'Une erreur est survenue lors de la validation.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (items.length === 0 && !successOrderId) {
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
    <div className="min-h-[100dvh] bg-[#FAF8F5] font-sans pb-[260px]">
      <header className="sticky top-0 z-40 bg-[#FAF8F5]/95 backdrop-blur-xl border-b border-[#E8E3DB] px-4 h-16 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="w-10 h-10 rounded-full bg-[#FFFFFF] shadow-sm border border-[#E8E3DB] flex items-center justify-center active:scale-95 transition-transform outline-none"
          aria-label="Retour"
        >
          <ArrowLeft className="w-5 h-5 text-[#141413]" />
        </button>
        <h1 className="text-[16px] font-black text-[#141413] uppercase tracking-widest">
          Finaliser
        </h1>
        <div className="w-10" />
      </header>

      <main className="p-4 space-y-4 max-w-xl mx-auto">
        {errorMsg && (
          <div
            role="alert"
            className="bg-[#FFFFFF] border border-[#C1121F]/30 p-4 rounded-[20px] flex items-start gap-3 shadow-xs"
          >
            <AlertCircle className="w-5 h-5 text-[#C1121F] shrink-0 mt-0.5" />
            <p className="text-[13px] font-bold text-[#C1121F] leading-snug">{errorMsg}</p>
          </div>
        )}

        <section className="bg-[#FFFFFF] p-5 rounded-[24px] shadow-sm border border-[#E8E3DB] flex flex-col gap-3.5">
          <div className="flex items-center justify-between border-b border-[#E8E3DB] pb-3">
            <h2 className="text-[15px] font-black text-[#141413] flex items-center gap-2 uppercase tracking-wide">
              <MapPin className="w-5 h-5 text-[#C1121F]" strokeWidth={2.5} />
              Livraison
            </h2>
            {deliveryCoords && (
              <span className="text-[11px] font-black text-[#059669] bg-[#059669]/10 border border-[#059669]/25 px-2.5 py-1 rounded-full flex items-center gap-1">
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
              inputMode="numeric"
              maxLength={8}
              placeholder="Telephone mobile (8 chiffres)"
              value={clientPhone}
              onChange={(e) => setClientPhone(e.target.value.replace(/\D/g, ''))}
              className="w-full h-12 pl-11 pr-4 bg-[#FAF8F5] rounded-xl text-[14px] font-bold text-[#141413] outline-none border border-[#E8E3DB] focus:bg-[#FFFFFF] focus:border-[#C59648] transition-all placeholder:text-[#6E6A63]"
            />
          </div>

          <div className="relative">
            <MapPin className="w-4 h-4 text-[#6E6A63] absolute left-3.5 top-3.5" />
            <textarea
              rows={2}
              placeholder="Adresse complete, quartier, rue ou repere"
              value={deliveryAddress}
              onChange={(e) => {
                setDeliveryAddress(e.target.value);
                setAddress(e.target.value);
              }}
              className="w-full pl-11 pr-4 pt-3 bg-[#FAF8F5] rounded-xl text-[14px] font-bold text-[#141413] outline-none border border-[#E8E3DB] focus:bg-[#FFFFFF] focus:border-[#C59648] transition-all resize-none placeholder:text-[#6E6A63]"
            />
          </div>
        </section>

        <section className="bg-[#FFFFFF] p-5 rounded-[24px] shadow-sm border border-[#E8E3DB] flex flex-col gap-3.5">
          <h2 className="text-[15px] font-black text-[#141413] flex items-center gap-2 uppercase tracking-wide border-b border-[#E8E3DB] pb-3">
            <Banknote className="w-5 h-5 text-[#C59648]" />
            Especes a la livraison
          </h2>
          <p className="text-[12px] font-bold text-[#6E6A63]">
            Sur quel billet allez-vous payer ?
          </p>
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
                className={`h-11 px-3 rounded-xl text-[12px] font-black border transition-all ${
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
            Recapitulatif
          </h2>

          <div className="space-y-2.5">
            {items.map((item: any) => {
              const rowKey = item.cartItemId ?? item.item_id ?? item.id;
              return (
                <div
                  key={rowKey}
                  className="flex items-center justify-between gap-2 text-[13px] font-bold"
                >
                  <span className="text-[#141413] truncate">{item.name}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[#6E6A63]">
                      {(Number(item.price || 0) * Number(item.quantity || 1)).toFixed(3)} DT
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        item.quantity > 1
                          ? updateQuantity(rowKey, -1)
                          : removeItem(rowKey)
                      }
                      className="w-7 h-7 rounded-full bg-[#FAF8F5] border border-[#E8E3DB] flex items-center justify-center shadow-xs text-[#141413]"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-5 text-center font-black text-[#141413]">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(rowKey, 1)}
                      className="w-7 h-7 rounded-full bg-[#FAF8F5] border border-[#E8E3DB] flex items-center justify-center shadow-xs text-[#141413]"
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
              <span>Sous-total</span>
              <span>{subtotalTTC.toFixed(3)} DT</span>
            </div>
            <div className="flex justify-between">
              <span>Livraison</span>
              <span>{DELIVERY_FEE === 0 ? 'Offerte' : `${DELIVERY_FEE.toFixed(3)} DT`}</span>
            </div>
            <div className="flex justify-between">
              <span>Timbre fiscal</span>
              <span>{TIMBRE_FISCAL.toFixed(3)} DT</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="fixed bottom-0 inset-x-0 bg-[#FFFFFF]/95 backdrop-blur-xl border-t border-[#E8E3DB] p-4 z-40">
        <div className="max-w-xl mx-auto space-y-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={handleCheckout}
            disabled={isSubmitting || !isAuthChecked}
            className="w-full h-[56px] bg-[#C1121F] hover:bg-[#a00e19] text-[#FFFFFF] rounded-full shadow-[0_8px_24px_rgba(193,18,31,0.25)] flex items-center justify-between px-6 outline-none transition-all disabled:opacity-70 disabled:grayscale-[30%]"
          >
            <span className="text-[15px] font-black">{grandTotal.toFixed(3)} DT</span>
            <span className="text-[14px] font-black uppercase tracking-wide flex items-center gap-1">
              {!isAuthChecked
                ? 'Chargement...'
                : isSubmitting
                ? 'Validation...'
                : 'Confirmer'}
              {!isSubmitting && isAuthChecked && <ChevronRight className="w-4 h-4" />}
            </span>
          </motion.button>
          <p className="text-[11px] font-bold text-[#6E6A63] flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#C59648]" />
            Paiement a la livraison (COD) securise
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
              <h3 className="text-[20px] font-black text-[#141413]">Commande confirmee</h3>
              <p className="text-[13px] font-bold text-[#6E6A63]">
                Code PIN de reception a communiquer au livreur :
              </p>
              <div className="text-[28px] font-black tracking-[0.25em] bg-[#FFFFFF] px-6 py-3 rounded-2xl border border-[#E8E3DB] text-[#141413]">
                {generatedPin}
              </div>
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
