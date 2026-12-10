import { formatCoordsToAddress } from '../../lib/reverseGeocode';
import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Copy,
  CheckCircle2,
  Bike,
  UtensilsCrossed,
  Clock,
  PhoneCall,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { supabase } from '../../lib/supabase';
import type { Order } from '@eagle/types';
import LiveOrderMap from '../../components/LiveOrderMap';
import { useGeolocation } from '../../hooks/useGeolocation';

export interface OrderTrackingProps {
  orderId?: string;
  order?: Order | null;
  onBack?: () => void;
}

interface StatusHistoryRow {
  id: string;
  order_id: string;
  status: string;
  notes?: string | null;
  changed_at?: string | null;
}

const isValidNumber = (val: unknown): val is number =>
  typeof val === 'number' && Number.isFinite(val) && val !== 0;

const toValidCoord = (val: unknown): number | null => {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return isValidNumber(num) ? num : null;
};

const trStatus = (s: string) => ({ pending: 'Commande reçue', accepted: 'Commande acceptée', in_preparation: 'En préparation', ready: 'Prête pour le livreur', ready_for_pickup: 'Prête pour le livreur', on_the_way: 'Coursier en route', delivered: 'Commande livrée', cancelled: 'Annulée' }[String(s).toLowerCase()] || s);
export const OrderTracking: React.FC<OrderTrackingProps> = ({
  orderId: propOrderId,
  order: initialOrder,
  onBack,
}) => {
  const navigate = useNavigate();
  const { order_id } = useParams<{ order_id: string }>();

  const [liveOrder, setLiveOrder] = useState<any | null>(initialOrder || null);
  const [historyRows, setHistoryRows] = useState<StatusHistoryRow[]>([]);
  const [loading, setLoading] = useState<boolean>(
    !initialOrder && Boolean(propOrderId || order_id)
  );
  const [errorText, setErrorText] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const { coords: userRealCoords } = useGeolocation(true);

  const activeOrderId = useMemo(
    () => String(liveOrder?.id || propOrderId || order_id || '').trim(),
    [liveOrder?.id, propOrderId, order_id]
  );

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, [activeOrderId]);

  useEffect(() => {
    if (!activeOrderId) {
      setLoading(false);
      setErrorText('Identifiant de commande introuvable.');
      return;
    }

    let isMounted = true;

    const loadOrderAndHistory = async () => {
      if (!initialOrder) {
        setLoading(true);
      }
      setErrorText(null);

      const { data: orderData, error: orderError } = await supabase
        .from('orders')
        .select('*')
        .eq('id', activeOrderId)
        .maybeSingle();

      if (!isMounted) return;

      if (orderError) {
        setErrorText(orderError.message || 'Impossible de charger le suivi de commande.');
        setLoading(false);
        return;
      }

      if (orderData) {
        setLiveOrder((prev: any) => ({ ...(prev || {}), ...orderData }));
      } else if (!initialOrder) {
        setErrorText('Commande introuvable.');
      }

      const { data: histData, error: histError } = await supabase
        .from('order_status_history')
        .select('id, order_id, status, notes, changed_at')
        .eq('order_id', activeOrderId)
        .order('changed_at', { ascending: true });

      if (!isMounted) return;

      if (histError) {
        console.warn('[OrderTracking] Failed to load order_status_history:', histError.message);
      } else if (Array.isArray(histData)) {
        setHistoryRows(histData);
      }

      setLoading(false);
    };

    loadOrderAndHistory();

    const orderChannel = supabase
      .channel(`order-track-${activeOrderId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${activeOrderId}`,
        },
        (payload: any) => {
          if (!isMounted || !payload?.new) return;
          setLiveOrder((prev: any) => ({ ...(prev || {}), ...payload.new }));
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'order_status_history',
          filter: `order_id=eq.${activeOrderId}`,
        },
        (payload: any) => {
          if (!isMounted || !payload?.new) return;
          const incoming = payload.new as StatusHistoryRow;
          setHistoryRows((prev) =>
            prev.some((row) => row.id === incoming.id) ? prev : [...prev, incoming]
          );
        }
      )
      .subscribe();

    return () => {
      isMounted = false;
      supabase.removeChannel(orderChannel);
    };
  }, [activeOrderId, initialOrder]);

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    navigate('/', { replace: true });
  };

  const pinCode = useMemo(() => {
    const rawPin = liveOrder?.verification_code || liveOrder?.pin_code;
    if (rawPin && String(rawPin).trim().length >= 4) {
      return String(rawPin).trim();
    }
    return activeOrderId ? activeOrderId.slice(-4).toUpperCase() : '----';
  }, [liveOrder?.verification_code, liveOrder?.pin_code, activeOrderId]);

  const qrPayload = useMemo(() => {
    const effectiveOrderId = String(liveOrder?.id || activeOrderId || '').trim();
    if (!effectiveOrderId || !/^\d{4}$/.test(pinCode)) return '';
    return JSON.stringify({
      orderId: effectiveOrderId,
      pin: pinCode,
    });
  }, [liveOrder?.id, activeOrderId, pinCode]);

  const normalizedStatus = String(liveOrder?.status || 'pending').toLowerCase();
  const hasDriverAssigned = Boolean(liveOrder?.driver_id || liveOrder?.courier_id);

  // إحداثيات المندوب الفعلية فقط (دون الخلط مع إحداثيات التسليم)
  const rawDriverLat = toValidCoord(
    liveOrder?.driver_lat ?? liveOrder?.courier_lat ?? liveOrder?.driver_latitude
  );
  const rawDriverLng = toValidCoord(
    liveOrder?.driver_lng ?? liveOrder?.courier_lng ?? liveOrder?.driver_longitude
  );

  const [resolvedDriverArea, setResolvedDriverArea] = useState<string>('Localisation en direct');
  useEffect(() => {
    if (rawDriverLat !== null && rawDriverLng !== null) {
      void formatCoordsToAddress(rawDriverLat, rawDriverLng).then(setResolvedDriverArea);
    }
  }, [rawDriverLat, rawDriverLng]);
  const driverNameLabel = String((liveOrder as any)?.driver_name || (liveOrder as any)?.courier_name || 'Votre coursier');
  const driverCoordsLabel = driverNameLabel;

  const pLat = toValidCoord(liveOrder?.pickup_lat ?? liveOrder?.pickup_latitude) ?? 36.8065;
  const pLng = toValidCoord(liveOrder?.pickup_lng ?? liveOrder?.pickup_longitude) ?? 10.1815;

  const cLat =
    toValidCoord(userRealCoords?.latitude) ??
    toValidCoord(liveOrder?.delivery_latitude ?? liveOrder?.delivery_lat ?? liveOrder?.latitude) ??
    36.8188;
  const cLng =
    toValidCoord(userRealCoords?.longitude) ??
    toValidCoord(liveOrder?.delivery_longitude ?? liveOrder?.delivery_lng ?? liveOrder?.longitude) ??
    10.1658;

  const partnerLoc = useMemo(() => ({ lat: pLat, lng: pLng }), [pLat, pLng]);
  const clientLoc = useMemo(() => ({ lat: cLat, lng: cLng }), [cLat, cLng]);

  const handleCopyPin = () => {
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(30);
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(pinCode).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const currentStory = useMemo(() => {
    if (normalizedStatus === 'delivered' || normalizedStatus === 'completed') {
      return {
        title: 'Commande succès',
        subtitle: 'Commande livrée avec succès. Merci pour votre confiance.',
        badge: 'Livrée',
        step: 5,
      };
    }

    if (
      normalizedStatus === 'arrived' ||
      normalizedStatus === 'near_client' ||
      normalizedStatus === 'approaching'
    ) {
      return {
        title: 'Livreur proche de vous, gardez votre téléphone...',
        subtitle: `Votre livreur (${driverCoordsLabel}) est à proximité de votre adresse.`,
        badge: 'Proche',
        step: 4,
      };
    }

    if (
      normalizedStatus === 'on_way' ||
      normalizedStatus === 'picked_up' ||
      normalizedStatus === 'in_delivery'
    ) {
      return {
        title: `Livreur (${driverCoordsLabel}) en route`,
        subtitle: 'Votre livreur est en route vers votre destination.',
        badge: 'En livraison',
        step: 4,
      };
    }

    if (
      (normalizedStatus === 'ready_for_pickup' || normalizedStatus === 'ready') &&
      hasDriverAssigned
    ) {
      return {
        title: `Livreur (${driverCoordsLabel}) a accepté ta commande`,
        subtitle: 'Commande prête et prise en charge par le livreur.',
        badge: 'Livreur assigné',
        step: 3,
      };
    }

    if (normalizedStatus === 'ready_for_pickup' || normalizedStatus === 'ready') {
      return {
        title: 'En attente le livreur',
        subtitle: "Votre commande est prête, recherche d'un livreur disponible.",
        badge: 'En attente livreur',
        step: 3,
      };
    }

    if (normalizedStatus === 'preparing' || normalizedStatus === 'in_preparation') {
      return {
        title: 'En préparation...',
        subtitle: 'Le partenaire prépare votre commande avec soin.',
        badge: 'Préparation',
        step: 2,
      };
    }

    return {
      title: 'Commande acceptée',
      subtitle: 'Votre commande a bien été enregistrée et acceptée.',
      badge: 'Acceptée',
      step: 1,
    };
  }, [normalizedStatus, hasDriverAssigned, driverCoordsLabel]);

  const alertBannerText = useMemo(() => {
    if (normalizedStatus === 'delivered' || normalizedStatus === 'completed') {
      return 'Commande livrée — merci pour votre confiance.';
    }
    if (
      normalizedStatus === 'arrived' ||
      normalizedStatus === 'near_client' ||
      normalizedStatus === 'approaching'
    ) {
      return 'Livreur proche de vous, gardez votre téléphone...';
    }
    if (
      normalizedStatus === 'on_way' ||
      normalizedStatus === 'picked_up' ||
      normalizedStatus === 'in_delivery'
    ) {
      return 'Livreur en route vers votre adresse de livraison.';
    }
    if (hasDriverAssigned) {
      return 'Un livreur est assigné à votre commande.';
    }
    return 'Suivi de livraison activé — position GPS mise à jour en direct.';
  }, [normalizedStatus, hasDriverAssigned]);

  const milestones = useMemo(
    () => [
      { id: 1, label: 'Commande acceptée', icon: CheckCircle2 },
      { id: 2, label: 'En préparation...', icon: UtensilsCrossed },
      { id: 3, label: 'En attente le livreur', icon: Clock },
      {
        id: 4,
        label: hasDriverAssigned
          ? `Livreur (${driverCoordsLabel}) assigné`
          : 'Livraison en cours...',
        icon: Bike,
      },
      { id: 5, label: 'Commande succès', icon: ShieldCheck },
    ],
    [hasDriverAssigned, driverCoordsLabel]
  );

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#FAF8F5] flex flex-col items-center justify-center space-y-4 w-full px-6">
        <div className="w-12 h-12 border-[3px] border-[#E7E5E4] border-t-[#C1121F] rounded-full animate-spin" />
        <p className="text-[11px] font-black uppercase tracking-widest text-[#1C1917]">
          Synchronisation du suivi...
        </p>
      </div>
    );
  }

  return (
    <div className="relative min-h-[100dvh] bg-[#FAF8F5] text-[#1C1917] font-sans antialiased pb-28">
      {/* LIVE MAP HEADER */}
      <div className="relative h-[360px] min-h-[340px] w-full bg-[#F5F2EC] border-b border-[#E7E5E4]">
        <LiveOrderMap
          partnerLoc={partnerLoc}
          clientLoc={clientLoc}
          driverId={liveOrder?.driver_id || null}
            status={normalizedStatus}
        />

        <div className="absolute top-[env(safe-area-inset-top,16px)] left-4 right-4 z-10 flex items-center justify-between">
          <button
            type="button"
            onClick={handleBack}
            className="w-11 h-11 rounded-full bg-white/95 backdrop-blur-md text-[#1C1917] shadow-sm border border-[#E7E5E4] flex items-center justify-center active:scale-95 transition-transform"
            aria-label="Retour"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <span className="px-3.5 py-1.5 rounded-full bg-white/95 backdrop-blur-md border border-[#E7E5E4] text-[11px] font-black uppercase tracking-wider text-[#C1121F] shadow-sm">
            {currentStory.badge}
          </span>
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={`${currentStory.title}-${currentStory.step}`}
          initial={{ y: 14, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -10, opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="px-4 -mt-6 relative z-20 space-y-4 max-w-xl mx-auto"
        >
          {/* MAIN LIVE STATUS CARD */}
          <div className="bg-white rounded-[24px] p-5 border border-[#E7E5E4] shadow-[0_8px_28px_rgba(28,25,23,0.05)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-black uppercase tracking-widest text-[#C1121F]">
                  Suivi en direct
                </p>
                <h1 className="text-[19px] font-black text-[#1C1917] leading-snug mt-1">
                  {currentStory.title}
                </h1>
                <p className="text-[13px] font-semibold text-[#57534E] mt-1">
                  {currentStory.subtitle}
                </p>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-[#FFF5F5] border border-[#FECACA] flex items-center justify-center shrink-0 text-[#C1121F]">
                <MapPin className="w-5 h-5" />
              </div>
            </div>

            {/* PROXIMITY & PHONE ALERT BANNER */}
            <div className="mt-4 p-3.5 rounded-2xl bg-[#FAF8F5] border border-[#E7E5E4] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                  <PhoneCall className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-[12px] font-black text-[#1C1917]">
                    {alertBannerText}
                  </p>
                  <p className="text-[11px] font-semibold text-[#78716C]">
                    Secteur actuel : {resolvedDriverArea}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* PIN VERIFICATION & COD SUMMARY */}
          <div className="bg-white rounded-[24px] p-4 border border-[#E7E5E4] shadow-[0_6px_20px_rgba(28,25,23,0.04)] flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-[#78716C]">
                Code de vérification (PIN)
              </p>
              <p className="text-[26px] font-black tracking-[0.18em] text-[#C1121F] mt-0.5">
                {pinCode}
              </p>
              {liveOrder?.total_amount !== undefined && liveOrder?.total_amount !== null && (
                <p className="text-[12px] font-bold text-[#57534E] mt-1">
                  Montant COD : {Number(liveOrder.total_amount).toFixed(3)} DT
                </p>
              )}
            </div>

            <div className="flex flex-col items-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyPin}
                className="px-4 py-2.5 rounded-xl bg-[#FAF8F5] hover:bg-[#F5F2EC] border border-[#E7E5E4] text-[12px] font-black text-[#1C1917] flex items-center gap-2 transition-colors"
              >
                <Copy className="w-4 h-4 text-[#C1121F]" />
                <span>{copied ? 'Copié' : 'Copier PIN'}</span>
              </button>

              {qrPayload && (
                <div className="p-2 rounded-2xl bg-white border border-[#E7E5E4] shadow-[0_4px_12px_rgba(28,25,23,0.04)]">
                  <QRCodeSVG
                    value={qrPayload}
                    size={88}
                    level="M"
                    bgColor="#FFFFFF"
                    fgColor="#1C1917"
                  />
                </div>
              )}
            </div>
          </div>

          {/* STEP-BY-STEP TRACKING TIMELINE */}
          <div className="bg-white rounded-[24px] p-5 border border-[#E7E5E4] shadow-[0_6px_20px_rgba(28,25,23,0.04)] space-y-3.5">
            <p className="text-[11px] font-black uppercase tracking-widest text-[#78716C]">
              Étapes de la commande
            </p>

            {milestones.map((item) => {
              const IconComp = item.icon;
              const isReached = currentStory.step >= item.id;
              return (
                <div
                  key={item.id}
                  className={`flex items-center gap-3 p-2.5 rounded-2xl border transition-colors ${
                    isReached
                      ? 'bg-[#FFF9F9] border-[#FECACA] text-[#1C1917]'
                      : 'bg-[#FAF8F5] border-[#F5F2EC] text-[#A8A29E]'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isReached
                        ? 'bg-[#C1121F] text-white'
                        : 'bg-white border border-[#E7E5E4] text-[#A8A29E]'
                    }`}
                  >
                    <IconComp className="w-4 h-4" />
                  </div>
                  <span className="text-[13px] font-bold leading-snug">{item.label}</span>
                </div>
              );
            })}

            {historyRows.length > 0 && (
              <div className="pt-2 border-t border-[#F5F2EC] space-y-1.5">
                <p className="text-[10px] font-black uppercase tracking-widest text-[#78716C]">
                  Journal temps réel
                </p>
                {historyRows.map((h) => (
                  <div
                    key={h.id}
                    className="text-[11px] font-semibold text-[#57534E] flex items-center justify-between"
                  >
                    <span>{String(h.status)}</span>
                    <span>
                      {h.changed_at
                        ? new Date(h.changed_at).toLocaleTimeString('fr-TN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {errorText && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-[12px] font-bold text-[#C1121F]">
                {errorText}
              </div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

export default OrderTracking;
