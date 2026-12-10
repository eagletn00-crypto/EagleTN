import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  MapPin,
  Phone,
  MessageSquare,
  Navigation,
  CheckCircle2,
  Package,
  Clock,
  AlertTriangle,
  X,
  Lock,
  ShieldCheck,
  Store,
  User,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { supabase } from '../lib/supabase';

export interface ActiveDeliveryOrder {
  id: string;
  status: string;
  driver_id?: string | null;
  pin_code?: string | null;
  verification_code?: string | null;
  client_name?: string | null;
  customer_name?: string | null;
  client_phone?: string | null;
  delivery_address?: string | null;
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  pickup_lat?: number | null;
  pickup_lng?: number | null;
  partner_name?: string | null;
  total_amount?: number | null;
  grand_total?: number | null;
}

export interface DriverTrackingProps {
  order: ActiveDeliveryOrder;
  driverId: string;
  driverCoords?: { lat: number; lng: number } | null;
  onOrderUpdated?: (nextOrder: ActiveDeliveryOrder) => void;
}

type LocalArrivalStage = 'default' | 'arrived';

const TUNIS_DEFAULT = { lat: 36.8065, lng: 10.1815 };

const isValidNum = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

export const DriverTracking: React.FC<DriverTrackingProps> = ({
  order,
  driverId,
  driverCoords,
  onOrderUpdated,
}) => {
  const [activeOrder, setActiveOrder] = useState<ActiveDeliveryOrder>(order);
  const [arrivalStage, setArrivalStage] = useState<LocalArrivalStage>('default');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);

  useEffect(() => {
    setActiveOrder(order);
    const nextStatus = String(order.status || '').toLowerCase();
    if (nextStatus === 'delivered' || nextStatus === 'cancelled') {
      setArrivalStage('default');
    }
  }, [order]);

  const normalizedStatus = String(activeOrder.status || 'on_the_way').toLowerCase();

  
  useEffect(() => {
    if (!driverId || !driverCoords || !isValidNum(driverCoords.lat) || !isValidNum(driverCoords.lng)) return;
    if (normalizedStatus === 'delivered' || normalizedStatus === 'cancelled') return;

    (supabase.from('driver_locations') as any)
      .upsert(
        {
          driver_id: driverId,
          latitude: driverCoords.lat,
          longitude: driverCoords.lng,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'driver_id' }
      )
      .then(({ error }: any) => {
        if (error) console.warn('[DriverTracking] GPS sync warning:', error.message);
      });
  }, [driverId, driverCoords?.lat, driverCoords?.lng, normalizedStatus]);

  const expectedPin = useMemo(() => {
    const raw = activeOrder.pin_code ?? activeOrder.verification_code ?? '';
    return String(raw).trim();
  }, [activeOrder.pin_code, activeOrder.verification_code]);

  const clientDisplayName =
    activeOrder.client_name || activeOrder.customer_name || 'Client';
  const clientPhone = (activeOrder.client_phone || '').replace(/\s+/g, '');
  const totalAmount = Number(
    activeOrder.grand_total ?? activeOrder.total_amount ?? 0
  );

  const clientLat = isValidNum(activeOrder.delivery_lat)
    ? activeOrder.delivery_lat
    : null;
  const clientLng = isValidNum(activeOrder.delivery_lng)
    ? activeOrder.delivery_lng
    : null;

  const pickupLat = isValidNum(activeOrder.pickup_lat)
    ? activeOrder.pickup_lat
    : TUNIS_DEFAULT.lat;
  const pickupLng = isValidNum(activeOrder.pickup_lng)
    ? activeOrder.pickup_lng
    : TUNIS_DEFAULT.lng;

  const currentDriverLat = isValidNum(driverCoords?.lat)
    ? driverCoords!.lat
    : pickupLat;
  const currentDriverLng = isValidNum(driverCoords?.lng)
    ? driverCoords!.lng
    : pickupLng;

  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const initialLat = clientLat ?? currentDriverLat;
      const initialLng = clientLng ?? currentDriverLng;
      mapInstanceRef.current = L.map(mapContainerRef.current, {
        center: [initialLat, initialLng],
        zoom: 14,
        zoomControl: false,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
      }).addTo(mapInstanceRef.current);
    }

    const map = mapInstanceRef.current;
    map.eachLayer((layer) => {
      if (layer instanceof L.CircleMarker || layer instanceof L.Polyline) {
        map.removeLayer(layer);
      }
    });

    const points: [number, number][] = [];

    L.circleMarker([currentDriverLat, currentDriverLng], {
      radius: 8,
      color: '#FFFFFF',
      weight: 2,
      fillColor: '#A37836',
      fillOpacity: 1,
    })
      .bindPopup('Position actuelle du livreur')
      .addTo(map);
    points.push([currentDriverLat, currentDriverLng]);

    L.circleMarker([pickupLat, pickupLng], {
      radius: 7,
      color: '#FFFFFF',
      weight: 2,
      fillColor: '#141413',
      fillOpacity: 0.9,
    })
      .bindPopup(activeOrder.partner_name || 'Point de retrait')
      .addTo(map);
    points.push([pickupLat, pickupLng]);

    if (clientLat !== null && clientLng !== null) {
      L.circleMarker([clientLat, clientLng], {
        radius: 9,
        color: '#FFFFFF',
        weight: 2,
        fillColor: '#059669',
        fillOpacity: 1,
      })
        .bindPopup(`Destination client : ${clientDisplayName}`)
        .addTo(map);
      points.push([clientLat, clientLng]);

      L.polyline(
        [
          [currentDriverLat, currentDriverLng],
          [clientLat, clientLng],
        ],
        {
          color: '#A37836',
          weight: 4,
          dashArray: '6, 6',
        }
      ).addTo(map);
    }

    if (points.length > 1) {
      const bounds = L.latLngBounds(points);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    } else if (points.length === 1) {
      map.setView(points[0], 15);
    }
  }, [
    clientLat,
    clientLng,
    pickupLat,
    pickupLng,
    currentDriverLat,
    currentDriverLng,
    clientDisplayName,
    activeOrder.partner_name,
  ]);

  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  const handleMarkArrivalAtDoor = async () => {
    setStatusError(null);
    await Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
    setArrivalStage('arrived');
    await Haptics.notification({ type: NotificationType.Success }).catch(() => {});
  };

  const handleOpenDeliveryPinModal = async () => {
    await Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
    setEnteredPin('');
    setPinError(null);
    setIsPinModalOpen(true);
  };

  const handleConfirmDelivered = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedPin = enteredPin.replace(/\D/g, '').trim();

    if (cleanedPin.length !== 4) {
      setPinError('Veuillez saisir le code PIN a 4 chiffres du client.');
      await Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
      return;
    }

    if (expectedPin && cleanedPin !== expectedPin) {
      setPinError(
        'Code PIN incorrect. Vérifiez le code à 4 chiffres communiqué par le client.'
      );
      await Haptics.notification({ type: NotificationType.Error }).catch(() => {});
      return;
    }

    const effectiveDriverId = activeOrder.driver_id ?? (driverId || null);

    try {
      setIsUpdatingStatus(true);
      setPinError(null);
      setStatusError(null);
      await Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});

      const { data, error } = await supabase.rpc('update_order_status_safe', {
        p_order_id: activeOrder.id,
        p_new_status: 'delivered',
        p_driver_id: effectiveDriverId,
        p_pin_code: cleanedPin,
      });

      if (error) {
        throw error;
      }

      const rpcPayload =
        typeof data === 'object' && data !== null
          ? (data as { success?: boolean; new_status?: string; driver_id?: string; message?: string })
          : null;

      if (!rpcPayload || rpcPayload.success === false) {
        throw new Error(
          typeof rpcPayload?.message === 'string' && rpcPayload.message.trim().length > 0
            ? rpcPayload.message
            : 'Transition vers le statut livré refusée par la base de données.'
        );
      }

      const confirmedStatus =
        typeof rpcPayload.new_status === 'string' && rpcPayload.new_status.length > 0
          ? rpcPayload.new_status
          : 'delivered';

      const updatedOrder: ActiveDeliveryOrder = {
        ...activeOrder,
        status: confirmedStatus,
        driver_id: rpcPayload.driver_id ?? effectiveDriverId,
      };

      setActiveOrder(updatedOrder);
      setArrivalStage('default');
      setIsPinModalOpen(false);
      onOrderUpdated?.(updatedOrder);
      await Haptics.notification({ type: NotificationType.Success }).catch(() => {});
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Impossible de valider la livraison de la commande.';
      await Haptics.notification({ type: NotificationType.Error }).catch(() => {});
      setPinError(message);
      setStatusError(message);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleCallClient = () => {
    if (!clientPhone) return;
    window.location.href = `tel:${clientPhone}`;
  };

  const handleSmsClient = () => {
    if (!clientPhone) return;
    window.location.href = `sms:${clientPhone}`;
  };

  const handleOpenExternalNavigation = () => {
    const targetLat = clientLat ?? pickupLat;
    const targetLng = clientLng ?? pickupLng;
    window.open(
      `https://www.google.com/maps/dir/?api=1&destination=${targetLat},${targetLng}&travelmode=driving`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const isDelivered = normalizedStatus === 'delivered';
  const isAtClientDoor =
    !isDelivered &&
    (arrivalStage === 'arrived' ||
      normalizedStatus === 'arrived' ||
      normalizedStatus === 'near_client');

  const statusBadgeLabel = isDelivered
    ? 'Livree'
    : isAtClientDoor
    ? 'Arrive chez le client'
    : normalizedStatus;

  const primaryActionConfig = useMemo(() => {
    if (isDelivered) {
      return {
        label: 'Commande livree',
        disabled: true,
        onClick: () => {},
      };
    }

    if (isAtClientDoor) {
      return {
        label: 'Confirmer la remise (Code PIN)',
        disabled: isUpdatingStatus,
        onClick: handleOpenDeliveryPinModal,
      };
    }

    return {
      label: 'Signaler arrivee chez le client',
      disabled: isUpdatingStatus,
      onClick: handleMarkArrivalAtDoor,
    };
  }, [isDelivered, isAtClientDoor, isUpdatingStatus]);

  return (
    <div className="min-h-[100dvh] bg-[#FAF8F5] text-[#141413] font-sans pb-28">
      <div className="relative h-[38dvh] w-full bg-[#FAF9F6] border-b border-[#E8E3DB]">
        <div ref={mapContainerRef} className="w-full h-full z-0" />

        <div className="absolute top-4 inset-x-4 z-10 flex items-center justify-between pointer-events-none">
          <span className="px-3.5 py-1.5 rounded-full bg-[#FFFFFF]/95 backdrop-blur-md border border-[#E8E3DB] text-[11px] font-black uppercase tracking-wider text-[#A37836] shadow-sm">
            Statut : {statusBadgeLabel}
          </span>
          <button
            type="button"
            onClick={handleOpenExternalNavigation}
            className="pointer-events-auto px-3.5 py-1.5 rounded-full bg-[#141413] text-[#FFFFFF] text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md active:scale-95 transition-transform"
          >
            <Navigation className="w-3.5 h-3.5 text-[#C59648]" />
            <span>Itineraire GPS</span>
          </button>
        </div>
      </div>

      <main className="p-4 -mt-5 relative z-20 max-w-xl mx-auto space-y-4">
        {statusError && (
          <div
            role="alert"
            className="bg-[#FFFFFF] border border-[#C1121F]/35 rounded-2xl p-4 flex items-start gap-3 shadow-sm"
          >
            <AlertTriangle className="w-5 h-5 text-[#C1121F] shrink-0 mt-0.5" />
            <p className="text-[13px] font-bold text-[#C1121F]">{statusError}</p>
          </div>
        )}

        <section className="bg-[#FFFFFF] border border-[#E8E3DB] rounded-[24px] p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-[11px] font-black uppercase tracking-widest text-[#A37836]">
                Mission en cours
              </p>
              <h1 className="text-[18px] font-black text-[#141413] flex items-center gap-2">
                <User className="w-4 h-4 text-[#C59648]" />
                <span>{clientDisplayName}</span>
              </h1>
              {activeOrder.partner_name && (
                <p className="text-[12px] font-bold text-[#6E6A63] flex items-center gap-1.5">
                  <Store className="w-3.5 h-3.5 text-[#A37836]" />
                  <span>{activeOrder.partner_name}</span>
                </p>
              )}
            </div>

            <div className="text-right bg-[#FAF8F5] border border-[#E8E3DB] px-3.5 py-2 rounded-2xl">
              <p className="text-[10px] font-black uppercase tracking-wider text-[#6E6A63]">
                A encaisser (COD)
              </p>
              <p className="text-[16px] font-black text-[#141413]">
                {totalAmount.toFixed(3)} DT
              </p>
            </div>
          </div>

          <div className="bg-[#FAF8F5] border border-[#E8E3DB] rounded-2xl p-3.5 flex items-start gap-3">
            <MapPin className="w-4 h-4 text-[#C59648] shrink-0 mt-0.5" />
            <div className="space-y-1 text-[12px]">
              <p className="font-black text-[#141413]">
                {activeOrder.delivery_address || 'Adresse de livraison non specifiee'}
              </p>
              <p className="font-mono text-[11px] text-[#6E6A63]">
                {clientLat !== null && clientLng !== null
                  ? `GPS client : ${clientLat.toFixed(5)}, ${clientLng.toFixed(5)}`
                  : 'Coordonnees GPS client non renseignees'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleCallClient}
              disabled={!clientPhone}
              className="h-11 rounded-xl bg-[#FAF8F5] hover:bg-[#FAF9F6] border border-[#E8E3DB] text-[#141413] text-[12px] font-black flex items-center justify-center gap-2 disabled:opacity-45 transition-colors"
            >
              <Phone className="w-4 h-4 text-[#059669]" />
              <span>Appeler client</span>
            </button>

            <button
              type="button"
              onClick={handleSmsClient}
              disabled={!clientPhone}
              className="h-11 rounded-xl bg-[#FAF8F5] hover:bg-[#FAF9F6] border border-[#E8E3DB] text-[#141413] text-[12px] font-black flex items-center justify-center gap-2 disabled:opacity-45 transition-colors"
            >
              <MessageSquare className="w-4 h-4 text-[#A37836]" />
              <span>Envoyer SMS</span>
            </button>
          </div>
        </section>

        <section className="bg-[#FFFFFF] border border-[#E8E3DB] rounded-[24px] p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FAF8F5] border border-[#E8E3DB] flex items-center justify-center text-[#A37836]">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[12px] font-black text-[#141413]">
                Controle PIN a la livraison
              </p>
              <p className="text-[11px] font-medium text-[#6E6A63]">
                Code PIN a 4 chiffres exige pour valider la remise
              </p>
            </div>
          </div>

          {!isDelivered && (
            <button
              type="button"
              onClick={handleOpenDeliveryPinModal}
              disabled={isUpdatingStatus}
              className="px-3.5 py-2 rounded-xl bg-[#FAF8F5] hover:border-[#C59648] border border-[#E8E3DB] text-[11px] font-black text-[#141413] shrink-0 transition-colors"
            >
              Saisir PIN
            </button>
          )}
        </section>
      </main>

      <footer className="fixed bottom-0 inset-x-0 bg-[#FFFFFF]/95 backdrop-blur-xl border-t border-[#E8E3DB] p-4 z-40">
        <div className="max-w-xl mx-auto flex items-center gap-2.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={primaryActionConfig.onClick}
            disabled={primaryActionConfig.disabled}
            className="flex-1 h-14 rounded-full bg-[#141413] hover:bg-[#262624] text-[#FFFFFF] font-black text-[14px] flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 transition-all"
          >
            {isDelivered ? (
              <CheckCircle2 className="w-5 h-5 text-[#059669]" />
            ) : isAtClientDoor ? (
              <ShieldCheck className="w-5 h-5 text-[#C59648]" />
            ) : (
              <Package className="w-5 h-5 text-[#C59648]" />
            )}
            <span>
              {isUpdatingStatus ? 'Validation en cours...' : primaryActionConfig.label}
            </span>
          </motion.button>

          {!isDelivered && !isAtClientDoor && (
            <button
              type="button"
              onClick={handleOpenDeliveryPinModal}
              disabled={isUpdatingStatus}
              aria-label="Valider avec code PIN"
              className="h-14 px-4 rounded-full bg-[#FAF8F5] border border-[#E8E3DB] hover:border-[#C59648] text-[#141413] font-black text-[12px] flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <Clock className="w-4 h-4 text-[#A37836]" />
              <span>PIN</span>
            </button>
          )}
        </div>
      </footer>

      <AnimatePresence>
        {isPinModalOpen && (
          <div className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!isUpdatingStatus) setIsPinModalOpen(false);
              }}
              className="absolute inset-0 bg-[#141413]/65 backdrop-blur-sm"
            />

            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 26, stiffness: 220 }}
              className="relative w-full max-w-md bg-[#FAF8F5] border border-[#E8E3DB] rounded-t-[32px] sm:rounded-[32px] p-6 z-[10000] shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#E8E3DB] pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#059669]" />
                  <h2 className="text-[16px] font-black text-[#141413]">
                    Verification du code PIN client
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!isUpdatingStatus) setIsPinModalOpen(false);
                  }}
                  aria-label="Fermer"
                  className="w-8 h-8 rounded-full bg-[#FFFFFF] border border-[#E8E3DB] flex items-center justify-center text-[#141413]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-[12px] font-medium text-[#6E6A63] leading-relaxed">
                Demandez au client son code PIN a 4 chiffres avant de confirmer la remise.
                Montant COD :{' '}
                <span className="font-black text-[#141413]">
                  {totalAmount.toFixed(3)} DT
                </span>
                .
              </p>

              <form onSubmit={handleConfirmDelivered} className="space-y-3.5">
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={4}
                  autoFocus
                  placeholder="0000"
                  value={enteredPin}
                  onChange={(e) => {
                    setEnteredPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                    if (pinError) setPinError(null);
                  }}
                  className="w-full h-14 bg-[#FFFFFF] border border-[#E8E3DB] focus:border-[#C59648] rounded-2xl text-center text-[24px] font-black tracking-[0.45em] text-[#141413] outline-none transition-colors"
                />

                {pinError && (
                  <div
                    role="alert"
                    className="bg-[#FFFFFF] border border-[#C1121F]/35 rounded-xl p-3 flex items-start gap-2 text-[12px] font-bold text-[#C1121F]"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{pinError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isUpdatingStatus || enteredPin.length !== 4}
                  className="w-full h-13 rounded-full bg-[#059669] hover:bg-[#047857] text-[#FFFFFF] font-black text-[14px] flex items-center justify-center gap-2 shadow-md disabled:opacity-45 transition-all"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isUpdatingStatus
                      ? 'Validation en cours...'
                      : 'Valider la livraison'}
                  </span>
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default DriverTracking;
