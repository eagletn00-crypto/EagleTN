import React, { useState } from 'react';
import {
  Navigation,
  Phone,
  BookOpen,
  ShieldAlert,
  Check,
  X,
  Lock,
  MapPin,
  PackageCheck,
} from 'lucide-react';
import type { LivreurOrder } from '../hooks/useLivreurData';
import { OrderMap } from './OrderMap';

interface Props {
  order: LivreurOrder | null;
  driverId?: string;
  isFrozen: boolean;
  actionLoading: string | null;
  onAccept: (id: string) => void;
  onDecline: (id: string) => void;
  onAction: (
    id: string,
    status: 'accepted' | 'in_preparation' | 'ready_for_pickup' | 'on_the_way' | 'delivered' | 'cancelled'
  ) => void;
}

const ACTIVE_CALL_STATUSES = [
  'pending',
  'accepted',
  'in_preparation',
  'ready_for_pickup',
  'on_the_way',
];

export const PriorityOrderCard: React.FC<Props> = ({
  order,
  driverId,
  isFrozen,
  actionLoading,
  onAccept,
  onDecline,
  onAction,
}) => {
  const [showJournal, setShowJournal] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [sosActive, setSosActive] = useState(false);

  if (!order) {
    return (
      <div className="rounded-3xl bg-white border border-[#E6E0D6] p-8 text-center flex flex-col items-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-[#FAF8F5] border border-[#E6E0D6] flex items-center justify-center">
          <Navigation className="w-5 h-5 text-[#B48A3C]" />
        </div>
        <div>
          <p className="text-sm font-bold text-[#1C1917]">Radar actif · En attente</p>
          <p className="text-xs text-[#6E675F] mt-1">
            Aucune course active pour le moment. Les commandes prêtes apparaîtront ici.
          </p>
        </div>
      </div>
    );
  }

  const isClosed = order.status === 'delivered' || order.status === 'cancelled';
  const isAssignedToMe = Boolean(driverId && order.driver_id === driverId);
  const canCallClient = !isClosed && ACTIVE_CALL_STATUSES.includes(order.status);
  const rawPhone = order.client_phone || order.customer_phone || '';
  const totalAmount = Number(order.total_amount || 0);
  const explicitFee = Number(order.delivery_fee || 0);
  const estimatedGain = explicitFee > 0 ? explicitFee : Number(Math.max(3.5, totalAmount * 0.12).toFixed(3));
  const addressLabel = order.delivery_address || order.address_spec || 'Adresse client confirmée';
  const isBusy = actionLoading === order.id;

  const gpsUrl =
    order.delivery_lat && order.delivery_lng
      ? `https://www.google.com/maps/dir/?api=1&destination=${order.delivery_lat},${order.delivery_lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressLabel + ', Tunisie')}`;

  return (
    <div className="rounded-3xl bg-white border border-[#E6E0D6] p-4 space-y-4">
      {/* Header Commande & Gain */}
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold text-[#1C1917]">
              #{order.id.slice(0, 7).toUpperCase()}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#E6E0D6] text-[11px] font-semibold text-[#57534E]">
              Espèces
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#E6E0D6] text-[11px] font-semibold text-[#9A742D]">
              {order.status}
            </span>
          </div>
          <p className="text-xs text-[#6E675F] font-medium">
            Montant commande : <strong className="text-[#1C1917]">{totalAmount.toFixed(3)} TND</strong>
          </p>
        </div>

        <div className="px-3 py-2 rounded-2xl bg-[#FAF8F5] border border-[#E6E0D6] text-right shrink-0">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6E675F]">
            Gain estimé
          </p>
          <p className="text-sm font-bold text-[#15803D]">{estimatedGain.toFixed(3)} TND</p>
        </div>
      </div>

      {/* Trajet */}
      <div className="rounded-2xl bg-[#FAF8F5] border border-[#EFEAE0] p-3.5 space-y-2.5">
        <div className="flex items-start gap-2.5">
          <span className="w-2 h-2 rounded-full bg-[#B48A3C] mt-1.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#9A742D]">
              Enlèvement
            </p>
            <p className="text-xs font-semibold text-[#1C1917] truncate">
              {order.pickup_name || 'Partenaire EAGLE TN'}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2.5">
          <span className="w-2 h-2 rounded-full bg-[#C1121F] mt-1.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#C1121F]">
              Livraison
            </p>
            <p className="text-xs font-semibold text-[#1C1917]">{addressLabel}</p>
          </div>
        </div>
      </div>

      {/* Appel Client (INPDP) & GPS */}
      <div className="grid grid-cols-2 gap-2.5">
        {canCallClient && rawPhone ? (
          <a
            href={`tel:${rawPhone}`}
            className="h-10 rounded-xl bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E6E0D6] px-3 flex items-center justify-center gap-2 text-xs font-semibold text-[#1C1917] transition-colors truncate"
          >
            <Phone className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
            <span className="truncate">Appeler client</span>
          </a>
        ) : (
          <div
            aria-disabled="true"
            className="h-10 rounded-xl bg-[#F5F3EE] border border-[#E6E0D6] px-3 flex items-center justify-center gap-2 text-xs font-medium text-[#8C8275] truncate"
          >
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Masqué · INPDP</span>
          </div>
        )}

        <a
          href={gpsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="h-10 rounded-xl bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E6E0D6] px-3 flex items-center justify-center gap-2 text-xs font-semibold text-[#1C1917] transition-colors"
        >
          <Navigation className="w-3.5 h-3.5 text-[#1C1917] shrink-0" />
          <span>Itinéraire GPS</span>
        </a>
      </div>

      {/* Actions principales : Accepter (Vert) / Refuser */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={isBusy || isFrozen || isClosed || isAssignedToMe}
          onClick={() => onAccept(order.id)}
          className="h-11 rounded-xl bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Check className="w-4 h-4" />
          <span>{isAssignedToMe ? 'Acceptée' : isBusy ? 'Traitement...' : 'Accepter'}</span>
        </button>

        <button
          type="button"
          disabled={isBusy || isClosed}
          onClick={() => onDecline(order.id)}
          className="h-11 rounded-xl bg-white hover:bg-[#FAF8F5] disabled:opacity-50 text-[#1C1917] border border-[#D6CFC2] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4 text-[#6E675F]" />
          <span>Refuser</span>
        </button>
      </div>

      {/* Utilitaires : Journal / SOS / Carte */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setShowJournal((prev) => !prev)}
          className="h-9 rounded-xl bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E6E0D6] text-xs font-semibold text-[#1C1917] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5 text-[#9A742D]" />
          <span>Journal</span>
        </button>

        <button
          type="button"
          onClick={() => setShowMap((prev) => !prev)}
          className="h-9 rounded-xl bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E6E0D6] text-xs font-semibold text-[#1C1917] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <MapPin className="w-3.5 h-3.5 text-[#1C1917]" />
          <span>{showMap ? 'Masquer carte' : 'Carte'}</span>
        </button>

        <button
          type="button"
          onClick={() => setSosActive((prev) => !prev)}
          className="h-9 rounded-xl bg-[#FFF5F5] hover:bg-[#FDE8E8] border border-[#F3C6C9] text-xs font-bold text-[#C1121F] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>SOS</span>
        </button>
      </div>

      {showMap && (
        <div className="rounded-2xl overflow-hidden border border-[#E6E0D6]">
          <OrderMap
            pickupLat={36.8065}
            pickupLng={10.1815}
            dropoffLat={order.delivery_lat ?? 36.8188}
            dropoffLng={order.delivery_lng ?? 10.1659}
            clientAddress={addressLabel}
          />
        </div>
      )}

      {!isClosed && (
        <div className="pt-0.5">
          {order.status !== 'on_the_way' ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onAction(order.id, 'on_the_way')}
              className="w-full h-11 rounded-xl bg-[#1C1917] hover:bg-[#2E2A27] disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <PackageCheck className="w-4 h-4 text-[#D4A853]" />
              <span>Confirmer l&apos;enlèvement</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onAction(order.id, 'delivered')}
              className="w-full h-11 rounded-xl bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Confirmer la livraison</span>
            </button>
          )}
        </div>
      )}

      {(showJournal || sosActive) && (
        <div className="rounded-2xl bg-[#FAF8F5] border border-[#E6E0D6] p-3 space-y-1.5 text-xs text-[#44403C]">
          {sosActive && (
            <p className="font-bold text-[#C1121F]">
              Alerte SOS activée pour la course #{order.id.slice(0, 7).toUpperCase()}.
            </p>
          )}
          {showJournal && (
            <div className="space-y-1">
              <p className="font-bold text-[#1C1917]">Journal de mission</p>
              <p>Statut : {order.status}</p>
              <p>
                INPDP : {canCallClient ? 'Ligne active pendant la course.' : 'Numéro client masqué.'}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
