import { playOrderAlertChime } from '../../../../packages/ui/src/utils/soundAlert';
import { DriverMiniMap } from '../components/DriverMiniMap';
import { formatCoordsToAddress } from '../lib/reverseGeocode';
import { supabase } from '../lib/supabase';
import React, { useMemo, useState } from 'react';
import {
  useLivreurData,
  type LivreurOrder,
  type OrderStatus,
} from '../hooks/useLivreurData';

export interface LivreurDashboardProps {
  readonly driverId?: string;
}

interface PinModalState {
  isOpen: boolean;
  order: LivreurOrder | null;
  pin: string;
  localError: string | null;
  submitting: boolean;
}

const KNOWN_STATUS_LABELS_FR: Record<string, string> = {
  pending: 'En attente',
  accepted: 'Acceptée',
  in_preparation: 'En préparation',
  ready_for_pickup: 'Prête à récupérer',
  on_the_way: 'En livraison',
  delivered: 'Livrée',
  cancelled: 'Annulée',
};

function getStatusLabelFr(status: OrderStatus): string {
  return KNOWN_STATUS_LABELS_FR[status] ?? status;
}

function formatTnd(value: number | null | undefined): string {
  const numeric = Number(value ?? 0);
  return `${(Number.isFinite(numeric) ? numeric : 0).toFixed(3)} DT`;
}

function getNextStatusOption(status: OrderStatus): {
  label: string;
  targetStatus: OrderStatus;
  requiresPin: boolean;
} | null {
  switch (status) {
    case 'accepted':
    case 'in_preparation':
    case 'ready_for_pickup':
      return {
        label: 'Passer en livraison',
        targetStatus: 'on_the_way',
        requiresPin: false,
      };
    case 'on_the_way':
      return {
        label: 'Confirmer la livraison (PIN)',
        targetStatus: 'delivered',
        requiresPin: true,
      };
    default:
      return null;
  }
}


const HumanAddressLabel: React.FC<{ rawAddress: string; lat?: number | null; lng?: number | null }> = ({ rawAddress, lat, lng }) => {
  const [label, setLabel] = React.useState<string>(() => {
    if (!rawAddress || rawAddress.startsWith('Position GPS')) return 'Quartier client • Grand Tunis';
    return rawAddress;
  });

  React.useEffect(() => {
    const match = rawAddress?.match(/\(([0-9.-]+),\s*([0-9.-]+)\)/);
    const targetLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : match ? Number(match[1]) : null;
    const targetLng = typeof lng === 'number' && Number.isFinite(lng) ? lng : match ? Number(match[2]) : null;
    if ((!rawAddress || rawAddress.startsWith('Position GPS')) && targetLat !== null && targetLng !== null) {
      void formatCoordsToAddress(targetLat, targetLng).then(setLabel);
    }
  }, [rawAddress, lat, lng]);

  return <span>{label}</span>;
};

export const LivreurDashboard: React.FC<LivreurDashboardProps> = ({ driverId }) => {
  const {
    userId,
    driver,
    wallet,
    availableOrders,
    activeOrders,
    completedOrders,
    loading,
    mutatingOrderId,
    error,
    streamStatus,
    isCashLimitReached,
    refreshAll,
    acceptOrder,
    updateOrderStatus,
    completeDeliveryWithPin,
    declineOrder,
    clearError,
  } = useLivreurData();

  
  const seenAvailableOrderIdsRef = React.useRef<Set<string> | null>(null);

  React.useEffect(() => {
    const currentIds = new Set(
      (availableOrders ?? [])
        .map((item) => String((item as { id?: unknown }).id ?? ''))
        .filter(Boolean)
    );

    if (seenAvailableOrderIdsRef.current === null) {
      seenAvailableOrderIdsRef.current = currentIds;
      return;
    }

    const hasNewOrder = Array.from(currentIds).some(
      (id) => !seenAvailableOrderIdsRef.current!.has(id)
    );
    seenAvailableOrderIdsRef.current = currentIds;

    if (hasNewOrder) {
      playOrderAlertChime('new_order');
    }
  }, [availableOrders]);

  const [liveGps, setLiveGps] = React.useState<{ lat: number; lng: number } | null>(null);

  React.useEffect(() => {
    const activeDriverPk = driver?.id;
    if (!activeDriverPk || typeof navigator === 'undefined' || !navigator.geolocation) return;

    const pushCoords = (pos: GeolocationPosition) => {
      const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      setLiveGps(next);
      void (supabase.from('driver_locations') as any).upsert(
        { driver_id: activeDriverPk, latitude: next.lat, longitude: next.lng, updated_at: new Date().toISOString() },
        { onConflict: 'driver_id' }
      );
    };

    navigator.geolocation.getCurrentPosition(pushCoords, () => {}, { enableHighAccuracy: true });
    const watchId = navigator.geolocation.watchPosition(pushCoords, () => {}, { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 });
    return () => navigator.geolocation.clearWatch(watchId);
  }, [driver?.id]);

  const [activeTab, setActiveTab] = useState<'available' | 'active' | 'history'>('available');
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [pinModal, setPinModal] = useState<PinModalState>({
    isOpen: false,
    order: null,
    pin: '',
    localError: null,
    submitting: false,
  });

  const effectiveSessionRef = driverId ?? driver?.id ?? userId ?? null;

  const streamBadge = useMemo(() => {
    switch (streamStatus) {
      case 'connected':
        return {
          text: 'En direct',
          dotClass: 'bg-emerald-600',
          pillClass: 'bg-emerald-50 text-emerald-900 border-emerald-200',
        };
      case 'offline':
        return {
          text: 'Hors ligne',
          dotClass: 'bg-[#C1121F]',
          pillClass: 'bg-[#C1121F]/10 text-[#C1121F] border-[#C1121F]/30',
        };
      case 'reconnecting':
        return {
          text: 'Reconnexion…',
          dotClass: 'bg-amber-600',
          pillClass: 'bg-amber-50 text-amber-900 border-amber-200',
        };
      default:
        return {
          text: 'Connexion…',
          dotClass: 'bg-[#1C1917]/50',
          pillClass: 'bg-[#FAF8F5] text-[#1C1917] border-[#E6E0D6]',
        };
    }
  }, [streamStatus]);

  const handleAcceptOrder = async (order: LivreurOrder) => {
    clearError();
    setFeedbackMessage(null);

    if (isCashLimitReached) {
      setFeedbackMessage(
        `Acceptation bloquée : plafond de caisse (${formatTnd(wallet.max_cash_threshold)}) atteint.`,
      );
      return;
    }

    const result = await acceptOrder(order.id);
    if (result.ok) {
      setFeedbackMessage(`Commande #${order.order_number ?? order.id.slice(0, 8)} acceptée.`);
      setActiveTab('active');
    } else if (result.message) {
      setFeedbackMessage(result.message);
    }
  };

  const handleTriggerStatusAction = async (order: LivreurOrder, targetStatus: OrderStatus) => {
    clearError();
    setFeedbackMessage(null);

    if (targetStatus === 'delivered') {
      setPinModal({
        isOpen: true,
        order,
        pin: '',
        localError: null,
        submitting: false,
      });
      return;
    }

    const result = await updateOrderStatus(order.id, targetStatus);
    if (result.ok) {
      setFeedbackMessage(`Statut mis à jour : ${getStatusLabelFr(targetStatus)}.`);
    } else if (result.message) {
      setFeedbackMessage(result.message);
    }
  };

  const closePinModal = () => {
    if (pinModal.submitting) return;
    setPinModal({
      isOpen: false,
      order: null,
      pin: '',
      localError: null,
      submitting: false,
    });
  };

  const handlePinChange = (rawValue: string) => {
    const digitsOnly = rawValue.replace(/\D/g, '').slice(0, 4);
    setPinModal((prev) => ({
      ...prev,
      pin: digitsOnly,
      localError: null,
    }));
  };

  const handleConfirmPinDelivery = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!pinModal.order) return;

    if (!/^\d{4}$/.test(pinModal.pin)) {
      setPinModal((prev) => ({
        ...prev,
        localError: 'Le code PIN client doit contenir exactement 4 chiffres.',
      }));
      return;
    }

    setPinModal((prev) => ({ ...prev, submitting: true, localError: null }));
    const result = await completeDeliveryWithPin(pinModal.order.id, pinModal.pin);

    if (result.ok) {
      const completedRef = pinModal.order.order_number ?? pinModal.order.id.slice(0, 8);
      setPinModal({
        isOpen: false,
        order: null,
        pin: '',
        localError: null,
        submitting: false,
      });
      setFeedbackMessage(`Livraison de la commande #${completedRef} validée et réglée.`);
      setActiveTab('history');
      return;
    }

    setPinModal((prev) => ({
      ...prev,
      submitting: false,
      localError: result.message ?? 'Code PIN invalide. Veuillez réessayer.',
    }));
  };

  return (
    <div
      data-driver-session={effectiveSessionRef ?? undefined}
      className="min-h-screen bg-[#FAF8F5] text-[#1C1917] pb-24"
    >
      <header className="sticky top-0 z-20 bg-[#FAF8F5]/95 backdrop-blur border-b border-[#E6E0D6] px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C1121F]">
              Eagle TN • Espace Livreur
            </p>
            <h1 className="text-lg font-bold text-[#1C1917] leading-tight">
              {driver?.full_name ? driver.full_name : 'Tableau de bord livreur'}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border ${streamBadge.pillClass}`}
            >
              <span className={`h-2 w-2 rounded-full ${streamBadge.dotClass}`} />
              {streamBadge.text}
            </span>

            <button
              type="button"
              aria-label="Actualiser les commandes et le portefeuille"
                onClick={() => void refreshAll()}
                disabled={loading}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#C1121F] text-white hover:bg-[#A60E1A] disabled:opacity-50 transition"
            >
              Actualiser
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-4 space-y-4">
        {isCashLimitReached && (
          <section
            role="alert"
            className="rounded-2xl border-2 border-[#C1121F] bg-[#C1121F]/10 p-4 text-[#1C1917] shadow-sm"
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#C1121F] text-sm font-bold text-[#FAF8F5]">
                !
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-[#C1121F]">
                  Caisse bloquée — Plafond de {formatTnd(wallet.max_cash_threshold)} atteint
                </h2>
                <p className="text-xs leading-relaxed text-[#1C1917]/90">
                  Votre encaissement actuel ({formatTnd(wallet.current_cash_balance)}) a atteint ou
                  dépassé la limite autorisée ({formatTnd(wallet.max_cash_threshold)}). La prise de
                  nouvelles commandes est suspendue jusqu’au versement de la caisse auprès de
                  l’administration.
                </p>
              </div>
            </div>
          </section>
        )}

        {(error || feedbackMessage) && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
              error
                ? 'border-[#C1121F]/40 bg-[#C1121F]/10 text-[#C1121F]'
                : 'border-[#E6E0D6] bg-white text-[#1C1917]'
            }`}
          >
            <span>{error ?? feedbackMessage}</span>
            <button
              type="button"
              onClick={() => {
                clearError();
                setFeedbackMessage(null);
              }}
              className="text-xs font-bold underline shrink-0"
            >
              Fermer
            </button>
          </div>
        )}

        <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl bg-white border border-[#E6E0D6] p-3.5 shadow-xs">
            <p className="text-[11px] font-medium text-[#1C1917]/65">Caisse en main (COD)</p>
            <p
              className={`mt-1 text-base font-bold ${
                isCashLimitReached ? 'text-[#C1121F]' : 'text-[#1C1917]'
              }`}
            >
              {formatTnd(wallet.current_cash_balance)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#1C1917]/55">
              Plafond : {formatTnd(wallet.max_cash_threshold)}
            </p>
          </div>

          <div className="rounded-2xl bg-white border border-[#E6E0D6] p-3.5 shadow-xs">
            <p className="text-[11px] font-medium text-[#1C1917]/65">Gains cumulés</p>
            <p className="mt-1 text-base font-bold text-[#1C1917]">
              {formatTnd(wallet.total_earnings)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#1C1917]/55">
              <span className="tabular-nums">{completedOrders.length}</span> livraison(s)
            </p>
          </div>

          <div className="col-span-2 sm:col-span-1 rounded-2xl bg-white border border-[#E6E0D6] p-3.5 shadow-xs flex items-center justify-between sm:block">
            <div>
              <p className="text-[11px] font-medium text-[#1C1917]/65">État du portefeuille</p>
              <p
                className={`mt-1 text-sm font-bold ${
                  wallet.is_frozen || isCashLimitReached ? 'text-[#C1121F]' : 'text-emerald-700'
                }`}
              >
                {wallet.is_frozen || isCashLimitReached ? 'Gelé / Limite atteinte' : 'Actif'}
              </p>
            </div>
            <p className="text-[11px] text-[#1C1917]/55 sm:mt-0.5">
              Courses actives : <span className="tabular-nums">{activeOrders.length}</span>
            </p>
          </div>
        </section>

        <nav
          aria-label="Sections des commandes"
          className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#FAF8F5] p-1 border border-[#E6E0D6]"
        >
          <button
            type="button"
            onClick={() => setActiveTab('available')}
            className={`py-2 px-2 rounded-lg text-xs font-bold transition ${
              activeTab === 'available'
                ? 'bg-[#C1121F] text-white hover:bg-[#A60E1A]'
                : 'text-[#1C1917]/75 hover:text-[#1C1917]'
            }`}
          >
            Disponibles (<span className="tabular-nums">{availableOrders.length}</span>)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('active')}
            className={`py-2 px-2 rounded-lg text-xs font-bold transition ${
              activeTab === 'active'
                ? 'bg-[#C1121F] text-white hover:bg-[#A60E1A]'
                : 'text-[#1C1917]/75 hover:text-[#1C1917]'
            }`}
          >
            En cours (<span className="tabular-nums">{activeOrders.length}</span>)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`py-2 px-2 rounded-lg text-xs font-bold transition ${
              activeTab === 'history'
                ? 'bg-[#C1121F] text-white hover:bg-[#A60E1A]'
                : 'text-[#1C1917]/75 hover:text-[#1C1917]'
            }`}
          >
            Livrées (<span className="tabular-nums">{completedOrders.length}</span>)
          </button>
        </nav>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((skeleton) => (
              <div
                key={skeleton}
                className="h-32 rounded-2xl bg-white border border-[#E6E0D6] motion-safe:animate-pulse p-4"
              />
            ))}
          </div>
        ) : activeTab === 'available' ? (
          availableOrders.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#E6E0D6] p-8 text-center">
              <p className="text-sm font-semibold text-[#1C1917]">
                Aucune commande disponible pour le moment
              </p>
              <p className="mt-1 text-xs text-[#1C1917]/60">
                Les nouvelles demandes apparaîtront automatiquement dès qu’elles seront publiées.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {availableOrders.map((order) => {
                const isBusy = mutatingOrderId === order.id;
                const pickupLabel = order.pickup_name ?? order.partner_name ?? 'Partenaire EAGLE TN';
                const addressLabel =
                  order.delivery_address ?? order.address_spec ?? 'Adresse client confirmée';

                return (
                  <article
                    key={order.id}
                    className="rounded-2xl bg-white border border-[#E6E0D6] p-4 shadow-xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-block rounded-md bg-[#FAF8F5] border border-[#E6E0D6] px-2 py-0.5 text-[11px] font-bold text-[#1C1917]">
                          #{order.order_number ?? order.id.slice(0, 8)}
                        </span>
                        <h3 className="mt-1 text-sm font-bold text-[#1C1917]">{pickupLabel}</h3>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-extrabold text-[#1C1917]">
                          {formatTnd(order.total_amount)}
                        </p>
                        <p className="text-[11px] font-medium text-[#1C1917]/60">
                          {getStatusLabelFr(order.status)}
                        </p>
                      </div>
                    </div>

                    <DriverMiniMap
                        driverCoord={liveGps}
                        pickupCoord={Number.isFinite(Number((order as any).pickup_lat)) && Number.isFinite(Number((order as any).pickup_lng)) ? { lat: Number((order as any).pickup_lat), lng: Number((order as any).pickup_lng) } : { lat: 36.8188, lng: 10.1658 }}
                        dropoffCoord={typeof order.delivery_lat === 'number' && typeof order.delivery_lng === 'number' ? { lat: order.delivery_lat, lng: order.delivery_lng } : null}
                      />
                      <div className="text-xs text-[#1C1917]/80 space-y-1">
                      <p>
                        <span className="font-semibold">Livraison :</span> <HumanAddressLabel rawAddress={addressLabel} lat={(order as any).delivery_lat ?? (order as any).delivery_latitude} lng={(order as any).delivery_lng ?? (order as any).delivery_longitude} />
                      </p>
                      {order.client_name && (
                        <p>
                          <span className="font-semibold">Client :</span> {order.client_name}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isBusy || isCashLimitReached}
                        onClick={() => void handleAcceptOrder(order)}
                        className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold bg-[#C1121F] text-[#FAF8F5] hover:bg-[#a30e19] disabled:opacity-45 disabled:cursor-not-allowed transition"
                      >
                        {isCashLimitReached
                          ? 'Plafond caisse atteint'
                          : isBusy
                            ? 'Acceptation…'
                            : 'Accepter la course'}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => declineOrder(order.id)}
                        className="py-2.5 px-3.5 rounded-xl text-xs font-semibold border border-[#1C1917]/20 text-[#1C1917] hover:bg-[#FAF8F5] disabled:opacity-45 transition"
                      >
                        Ignorer
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : activeTab === 'active' ? (
          activeOrders.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#E6E0D6] p-8 text-center">
              <p className="text-sm font-semibold text-[#1C1917]">Aucune course en cours</p>
              <p className="mt-1 text-xs text-[#1C1917]/60">
                Consultez l’onglet « Disponibles » pour accepter une nouvelle commande.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {activeOrders.map((order) => {
                const isBusy = mutatingOrderId === order.id;
                const nextAction = getNextStatusOption(order.status);
                const pickupLabel = order.pickup_name ?? order.partner_name ?? 'Partenaire EAGLE TN';
                const addressLabel =
                  order.delivery_address ?? order.address_spec ?? 'Adresse client confirmée';
                const phoneValue = order.client_phone ?? order.customer_phone ?? null;

                return (
                  <article
                    key={order.id}
                    className="rounded-2xl bg-white border border-[#E6E0D6] p-4 shadow-xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-block rounded-md bg-[#C1121F]/10 text-[#C1121F] px-2 py-0.5 text-[11px] font-bold">
                          {getStatusLabelFr(order.status)}
                        </span>
                        <h3 className="mt-1 text-sm font-bold text-[#1C1917]">
                          Commande #{order.order_number ?? order.id.slice(0, 8)}
                        </h3>
                      </div>
                      <p className="text-sm font-extrabold text-[#1C1917]">
                        {formatTnd(order.total_amount)}
                      </p>
                    </div>

                    <div className="text-xs text-[#1C1917]/80 space-y-1">
                      <p>
                        <span className="font-semibold">Partenaire :</span> {pickupLabel}
                      </p>
                      <p>
                        <span className="font-semibold">Destination :</span> <HumanAddressLabel rawAddress={addressLabel} lat={(order as any).delivery_lat ?? (order as any).delivery_latitude} lng={(order as any).delivery_lng ?? (order as any).delivery_longitude} />
                      </p>
                      {phoneValue && (
                        <p>
                          <span className="font-semibold">Téléphone client :</span>{' '}
                          <a
                            href={`tel:${phoneValue}`}
                            className="font-semibold text-[#C1121F] underline"
                          >
                            {phoneValue}
                          </a>
                        </p>
                      )}
                    </div>

                    {nextAction && (
                      <div className="pt-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleTriggerStatusAction(order, nextAction.targetStatus)
                          }
                          className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition disabled:opacity-45 ${
                            nextAction.requiresPin
                              ? 'bg-gradient-to-r from-[#9A742D] via-[#B48A3C] to-[#C59B47] text-white shadow-md'
                              : 'bg-[#C1121F] text-white hover:bg-[#A60E1A]'
                          }`}
                        >
                          {isBusy ? 'Traitement en cours…' : nextAction.label}
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )
        ) : completedOrders.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E6E0D6] p-8 text-center">
            <p className="text-sm font-semibold text-[#1C1917]">Aucune livraison terminée</p>
            <p className="mt-1 text-xs text-[#1C1917]/60">
              Vos commandes livrées et réglées s’afficheront ici.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {completedOrders.map((order) => (
              <article
                key={order.id}
                className="rounded-2xl bg-white border border-[#E6E0D6] p-4 shadow-xs flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-xs font-bold text-[#1C1917]">
                    Commande #{order.order_number ?? order.id.slice(0, 8)}
                  </p>
                  <p className="text-xs text-[#1C1917]/65 mt-0.5">
                    {order.pickup_name ?? order.partner_name ?? 'Partenaire EAGLE TN'} •{' '}
                    {getStatusLabelFr(order.status)}
                  </p>
                </div>
                <p className="text-sm font-extrabold text-[#1C1917]">
                  {formatTnd(order.total_amount)}
                </p>
              </article>
            ))}
          </div>
        )}
      </main>

      {pinModal.isOpen && pinModal.order && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pin-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1C1917]/65 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#FAF8F5] border border-[#E6E0D6] p-5 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#C1121F]">
                  Validation de remise
                </p>
                <h2 id="pin-modal-title" className="text-base font-bold text-[#1C1917]">
                  Code PIN client à 4 chiffres
                </h2>
                <p className="text-xs text-[#1C1917]/70 mt-0.5">
                  Commande #{pinModal.order.order_number ?? pinModal.order.id.slice(0, 8)} • Montant :{' '}
                  <span className="font-bold text-[#1C1917]">
                    {formatTnd(pinModal.order.total_amount)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                disabled={pinModal.submitting}
                onClick={closePinModal}
                className="rounded-lg px-2 py-1 text-xs font-bold text-[#1C1917]/70 hover:bg-[#1C1917]/10"
              >
                ✕
              </button>
            </div>

            <form onSubmit={(e) => void handleConfirmPinDelivery(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="client-delivery-pin-input"
                  className="block text-xs font-semibold text-[#1C1917] mb-1.5"
                >
                  Saisissez le code à 4 chiffres communiqué par le client
                </label>
                <input
                  id="client-delivery-pin-input"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  autoFocus
                  value={pinModal.pin}
                  onChange={(e) => handlePinChange(e.target.value)}
                  placeholder="••••"
                  className="w-full rounded-xl border border-[#1C1917]/25 bg-white px-4 py-3 text-center text-2xl font-extrabold tracking-[0.5em] text-[#1C1917] focus:border-[#C1121F] focus:outline-none"
                />
              </div>

              {pinModal.localError && (
                <p
                  role="alert"
                  className="rounded-xl bg-[#C1121F]/10 border border-[#C1121F]/30 px-3 py-2 text-xs font-semibold text-[#C1121F]"
                >
                  {pinModal.localError}
                </p>
              )}

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={pinModal.submitting}
                  onClick={closePinModal}
                  className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold border border-[#1C1917]/20 text-[#1C1917] hover:bg-white disabled:opacity-50 transition"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={pinModal.submitting || pinModal.pin.length !== 4}
                  className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold bg-[#C1121F] text-[#FAF8F5] hover:bg-[#a30e19] disabled:opacity-45 disabled:cursor-not-allowed transition"
                >
                  {pinModal.submitting ? 'Vérification…' : 'Valider la livraison'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default LivreurDashboard;
