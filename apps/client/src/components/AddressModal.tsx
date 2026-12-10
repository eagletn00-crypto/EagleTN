import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  MapPin,
  Navigation,
  X,
  CheckCircle2,
  AlertCircle,
  Crosshair,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { useCartStore, DeliveryCoords } from '../store/useCartStore';
import { capturePreciseGPS } from '../lib/capturePreciseGPS';

export interface AddressModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AddressModal: React.FC<AddressModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { deliveryAddress, deliveryCoords, setAddress } = useCartStore();
  const [quartier, setQuartier] = useState('');
  const [rue, setRue] = useState('');
  const [immeuble, setImmeuble] = useState('');
  const [capturedCoords, setCapturedCoords] = useState<DeliveryCoords | null>(
    deliveryCoords
  );
  const [gpsStatus, setGpsStatus] = useState<
    'idle' | 'locating' | 'success' | 'error'
  >(deliveryCoords ? 'success' : 'idle');
  const [gpsErrorMsg, setGpsErrorMsg] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      setCapturedCoords(deliveryCoords);
      setGpsStatus(deliveryCoords ? 'success' : 'idle');
      setGpsErrorMsg('');
    }
  }, [isOpen, deliveryCoords]);

  const handleCaptureGPS = async () => {
    try {
      setGpsStatus('locating');
      setGpsErrorMsg('');
      await Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
      const coords = await capturePreciseGPS();
      setCapturedCoords(coords);
      setGpsStatus('success');
      if (!quartier.trim()) {
        setQuartier('Position GPS exacte');
      }
      await Haptics.notification({ type: NotificationType.Success }).catch(
        () => {}
      );
    } catch (error: any) {
      console.warn('GPS Capture failed', error);
      setGpsStatus('error');
      setGpsErrorMsg(
        error?.message === 'PERMISSION_DENIED'
          ? 'Autorisation GPS refusée. Activez la localisation dans les paramètres.'
          : 'Signal GPS faible. Activez la localisation haute précision et réessayez.'
      );
      await Haptics.notification({ type: NotificationType.Error }).catch(
        () => {}
      );
    }
  };

  const canConfirm = Boolean(
    capturedCoords || (quartier.trim() && rue.trim())
  );

  const handleSave = async () => {
    if (!canConfirm) return;
    await Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
    const parts = [quartier.trim(), rue.trim(), immeuble.trim()].filter(
      Boolean
    );
    const formattedAddress =
      parts.length > 0
        ? parts.join(', ')
        : capturedCoords
        ? `GPS (${capturedCoords.lat.toFixed(5)}, ${capturedCoords.lng.toFixed(5)})`
        : deliveryAddress || '';
    setAddress(formattedAddress, capturedCoords);
    onClose();
  };

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-end justify-center">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-[#1C1917]/60 backdrop-blur-sm"
      />
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 25, stiffness: 200 }}
        className="relative w-full max-w-lg bg-[#FAF8F5] rounded-t-[2rem] z-[99990] flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="p-5 border-b border-[#1C1917]/10 flex items-center justify-between bg-[#FFFFFF]">
          <h3 className="text-[17px] font-black text-[#1C1917] flex items-center gap-2">
            <MapPin className="w-5 h-5 text-[#C59648]" />
            Adresse de Livraison
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#FAF8F5] flex items-center justify-center border border-[#1C1917]/10 outline-none"
          >
            <X className="w-4 h-4 text-[#1C1917]" />
          </button>
        </div>

        <div className="p-5 bg-[#FFFFFF] flex flex-col gap-4">
          <button
            type="button"
            onClick={handleCaptureGPS}
            disabled={gpsStatus === 'locating'}
            className={`w-full min-h-[52px] px-4 py-2.5 rounded-xl border flex items-center justify-center gap-2.5 text-[13px] font-bold transition-all active:scale-[0.98] outline-none ${
              gpsStatus === 'success'
                ? 'bg-[#059669]/10 border-[#059669]/30 text-[#059669]'
                : gpsStatus === 'error'
                ? 'bg-[#FFF1F2] border-[#E70013]/30 text-[#E70013]'
                : 'bg-[#FAF8F5] border-[#1C1917]/15 text-[#1C1917] hover:border-[#C59648]'
            }`}
          >
            {gpsStatus === 'locating' ? (
              <Crosshair className="w-4 h-4 animate-spin text-[#C59648]" />
            ) : gpsStatus === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : gpsStatus === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <Navigation className="w-4 h-4 text-[#C59648] shrink-0" />
            )}
            <div className="flex flex-col items-start text-left">
              <span>
                {gpsStatus === 'locating'
                  ? 'Recherche du signal GPS précis...'
                  : gpsStatus === 'success' && capturedCoords
                  ? `Position GPS exacte capturée (±${capturedCoords.accuracy ?? 15}m)`
                  : gpsStatus === 'error'
                  ? 'Réessayer la localisation GPS'
                  : 'Utiliser ma position GPS exacte'}
              </span>
              {gpsStatus === 'success' && capturedCoords && (
                <span className="text-[11px] font-mono opacity-80">
                  {capturedCoords.lat.toFixed(5)}, {capturedCoords.lng.toFixed(5)}
                </span>
              )}
            </div>
          </button>

          {gpsErrorMsg && (
            <p className="text-[12px] font-semibold text-[#E70013] bg-[#FFF1F2] px-3 py-2 rounded-lg">
              {gpsErrorMsg}
            </p>
          )}

          <div className="flex flex-col gap-3">
            <input
              type="text"
              placeholder="Cité / Quartier (ex: Cité Ibn Khaldoun)"
              value={quartier}
              onChange={(e) => setQuartier(e.target.value)}
              className="w-full h-12 px-4 bg-[#FAF8F5] rounded-xl text-[14px] font-bold text-[#1C1917] outline-none border border-[#1C1917]/10 focus:border-[#C59648] placeholder:text-[#A8A29E]"
            />
            <input
              type="text"
              placeholder="Rue / Avenue (Optionnel si GPS activé)"
              value={rue}
              onChange={(e) => setRue(e.target.value)}
              className="w-full h-12 px-4 bg-[#FAF8F5] rounded-xl text-[14px] font-bold text-[#1C1917] outline-none border border-[#1C1917]/10 focus:border-[#C59648] placeholder:text-[#A8A29E]"
            />
            <input
              type="text"
              placeholder="Repère, Immeuble, Étage (ex: Près du café...)"
              value={immeuble}
              onChange={(e) => setImmeuble(e.target.value)}
              className="w-full h-12 px-4 bg-[#FAF8F5] rounded-xl text-[14px] font-bold text-[#1C1917] outline-none border border-[#1C1917]/10 focus:border-[#C59648] placeholder:text-[#A8A29E]"
            />
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={!canConfirm}
            className="w-full h-14 bg-[#1C1917] text-[#FFFFFF] rounded-xl font-bold text-[15px] mt-2 flex items-center justify-center shadow-lg disabled:opacity-40 outline-none transition-opacity"
          >
            Confirmer l&apos;adresse
          </button>
        </div>
      </motion.div>
    </div>,
    document.body
  );
};

export default AddressModal;
