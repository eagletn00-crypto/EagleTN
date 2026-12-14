import React, { useState, useRef, useEffect } from 'react';
import { CheckCircle2, Lock, ShieldAlert, Loader2, X } from 'lucide-react';

export interface DeliveryConfirmationOrder {
  readonly id?: string;
  readonly short_code?: string;
  readonly order_code?: string;
  readonly total_amount?: number | string | null;
  readonly totalAmount?: number | string | null;
  readonly order_value?: number | string | null;
  readonly verification_code?: string | number | null;
  readonly verificationCode?: string | number | null;
  readonly pin_code?: string | number | null;
}

interface Props {
  readonly order: DeliveryConfirmationOrder;
  readonly onConfirm: (pin: string) => void | Promise<void>;
  readonly onClose: () => void;
}

function parseSafeAmount(value: number | string | null | undefined): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export const ConfirmDeliveryModal: React.FC<Props> = ({ order, onConfirm, onClose }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 100);
    return () => window.clearTimeout(timer);
  }, []);

  const codAmount = parseSafeAmount(
    order.total_amount ?? order.totalAmount ?? order.order_value ?? 0
  );

  const handleConfirm = async () => {
    if (isSubmitting) return;

    if (!/^\d{4}$/.test(pin)) {
      setError('Le code PIN doit contenir exactement 4 chiffres.');
      inputRef.current?.focus();
      return;
    }

    const rawPin =
      order.verification_code ?? order.verificationCode ?? order.pin_code;
    const expectedPin =
      rawPin !== undefined && rawPin !== null ? String(rawPin).trim() : '';

    if (!expectedPin) {
      setError('Code PIN introuvable sur cette commande. Vérifiez avec le client.');
      return;
    }

    if (pin !== expectedPin) {
      setError('Code PIN incorrect. Veuillez vérifier avec le client.');
      setPin('');
      inputRef.current?.focus();
      return;
    }

    try {
      setError('');
      setIsSubmitting(true);
      await onConfirm(pin);
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Échec de validation. Vérifiez votre connexion et réessayez.';
      setError(message);
      setIsSubmitting(false);
      inputRef.current?.focus();
    }
  };

  const orderCode =
    order.short_code ||
    order.order_code ||
    (order.id ? order.id.slice(0, 8) : 'COMMANDE');
  const isPinComplete = pin.length === 4;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delivery-title"
      className="fixed inset-0 bg-eagle-pearl/90 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4"
    >
      <div className="bg-white border border-eagle-stone-border text-eagle-warm-ink rounded-[2rem] p-6 max-w-sm w-full space-y-5 text-center shadow-2xl relative">
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          aria-label="Fermer"
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors disabled:opacity-40"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
          <Lock className="w-8 h-8" />
        </div>

        <div className="space-y-1">
          <h3
            id="confirm-delivery-title"
            className="font-black text-slate-950 text-xl uppercase tracking-wide"
          >
            Validation Sécurisée
          </h3>
          <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">
            CMD-{orderCode}
          </p>
        </div>

        <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 text-left space-y-1 shadow-sm">
          <span className="text-[10px] font-black text-slate-400 block uppercase tracking-wider">
            Montant à collecter (COD)
          </span>
          <div className="flex justify-between items-center gap-2">
            <span className="font-black text-slate-900 text-sm">Espèces :</span>
            <span
              dir="ltr"
              className="font-black text-emerald-600 text-2xl tabular-nums"
            >
              {codAmount.toFixed(3)} DT
            </span>
          </div>
        </div>

        <div className="space-y-3">
          <label
            htmlFor="delivery-pin-input"
            className="text-[10px] font-black text-slate-500 uppercase tracking-widest block text-left"
          >
            Code PIN du Client
          </label>
          <input
            ref={inputRef}
            id="delivery-pin-input"
            type="text"
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            disabled={isSubmitting}
            value={pin}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/\D/g, '').slice(0, 4);
              setPin(cleaned);
              if (error) setError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && isPinComplete && !isSubmitting) {
                void handleConfirm();
              }
            }}
            placeholder="••••"
            dir="ltr"
            className="w-full text-center text-3xl font-black tracking-[0.5em] bg-slate-100 border-2 border-slate-200 text-slate-950 rounded-2xl py-4 outline-none focus:border-emerald-500 focus:bg-white transition-all disabled:opacity-50"
          />
          {error && (
            <p
              role="alert"
              className="text-[11px] font-bold text-rose-600 flex items-center justify-center gap-1.5 text-left"
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </p>
          )}
        </div>

        <div className="space-y-2 pt-2">
          <button
            type="button"
            disabled={isSubmitting || !isPinComplete}
            onClick={() => void handleConfirm()}
            className={`w-full py-4 font-black rounded-2xl text-xs transition-all flex items-center justify-center gap-2 uppercase tracking-wider ${
              isPinComplete && !isSubmitting
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-200 active:scale-[0.98]'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Validation en cours...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-5 h-5" />
                <span>Valider la livraison</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs transition-all uppercase tracking-wider disabled:opacity-40"
          >
            Annuler
          </button>
        </div>
      </div>
    </div>
  );
};
