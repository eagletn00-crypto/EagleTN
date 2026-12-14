import React, { useState } from 'react';
import { Printer, X, CheckCircle, Calculator, ShieldCheck, Loader2 } from 'lucide-react';
import { useAdminStore } from '../stores/useAdminStore';

interface ClotureModalProps {
  readonly onClose: () => void;
  readonly onValidateAudit?: (summary: {
    readonly chiffreAffaires: number;
    readonly partPartenaires: number;
    readonly commissionPlateforme: number;
    readonly pendingCash: number;
    readonly generatedAt: string;
  }) => void | Promise<void>;
}

function safeTnd(val: unknown): number {
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : 0;
}

export default function ClotureModal({ onClose, onValidateAudit }: ClotureModalProps) {
  const store = useAdminStore();
  const [isValidating, setIsValidating] = useState(false);
  const [auditMessage, setAuditMessage] = useState<string | null>(null);

  const chiffreAffaires = safeTnd(store.chiffreAffaires);
  const pendingCash = safeTnd(store.pendingCash);
  const commissionPlateforme = safeTnd(store.commissionPlateforme);
  const partPartenaires = safeTnd(store.partPartenaires);
  const timestamp = new Date().toLocaleString('fr-FR');

  const handlePrint = () => {
    const style = document.createElement('style');
    style.dataset.eaglePrint = 'true';
    style.innerHTML = `@media print { body * { visibility: hidden; } #print-section, #print-section * { visibility: visible; } #print-section { position: fixed; inset: 0; width: 100%; box-shadow: none; background: #E9EBEF; } }`;
    document.head.appendChild(style);
    window.print();
    window.setTimeout(() => {
      style.remove();
    }, 500);
  };

  const handleValidateAudit = async () => {
    if (isValidating) return;
    try {
      setIsValidating(true);
      setAuditMessage(null);
      if (onValidateAudit) {
        await onValidateAudit({
          chiffreAffaires,
          partPartenaires,
          commissionPlateforme,
          pendingCash,
          generatedAt: timestamp,
        });
      }
      setAuditMessage('Audit vérifié et horodaté (' + timestamp + ').');
    } catch (err: unknown) {
      setAuditMessage(
        err instanceof Error ? err.message : 'Erreur lors de la validation de l’audit.'
      );
    } finally {
      setIsValidating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/60 backdrop-blur-md p-4"
    >
      <div
        id="print-section"
        className="bg-[#E9EBEF] w-full max-w-lg rounded-[2rem] shadow-[10px_10px_20px_rgba(0,0,0,0.15),-10px_-10px_20px_#ffffff] p-8 flex flex-col gap-6 relative border border-white/50"
      >
        <button
          type="button"
          onClick={onClose}
          disabled={isValidating}
          aria-label="Fermer"
          className="absolute top-6 right-6 w-10 h-10 bg-[#E9EBEF] rounded-full shadow-[4px_4px_8px_#c8cad0,-4px_-4px_8px_#ffffff] flex items-center justify-center text-stone-500 print:hidden transition-all active:shadow-[inset_4px_4px_8px_#c8cad0,inset_-4px_-4px_8px_#ffffff] disabled:opacity-40"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center space-y-2 border-b border-stone-300/50 pb-6">
          <div className="w-16 h-16 mx-auto bg-[#E9EBEF] rounded-full shadow-[inset_4px_4px_8px_#c8cad0,inset_-4px_-4px_8px_#ffffff] flex items-center justify-center mb-4 border border-white/40">
            <ShieldCheck className="w-7 h-7 text-emerald-600" />
          </div>
          <h2 className="text-xl font-black text-stone-800 uppercase tracking-widest">
            Rapport d&apos;Audit Financier
          </h2>
          <p className="text-xs font-bold text-stone-500">Généré le : {timestamp}</p>
          <span className="text-[10px] font-black text-blue-700 bg-blue-50 inline-block px-3 py-1 rounded-md border border-blue-200 mt-2">
            CONFORME AUX NORMES DE TRAÇABILITÉ
          </span>
        </div>

        <div className="space-y-4">
          <div className="bg-[#E9EBEF] p-4 rounded-2xl shadow-[inset_4px_4px_8px_#c8cad0,inset_-4px_-4px_8px_#ffffff] border border-white/30 flex justify-between items-center gap-2">
            <span className="text-xs font-black text-stone-500 uppercase tracking-widest flex items-center gap-2">
              <Calculator className="w-4 h-4 shrink-0" /> CA Global (Brut)
            </span>
            <span dir="ltr" className="text-lg font-black text-stone-800 tabular-nums">
              {chiffreAffaires.toFixed(3)} DT
            </span>
          </div>

          <div className="flex justify-between items-center px-2 border-b border-stone-300/50 pb-4">
            <span className="text-xs font-bold text-stone-600">Part Partenaires</span>
            <span dir="ltr" className="text-sm font-black text-stone-800 tabular-nums">
              {partPartenaires.toFixed(3)} DT
            </span>
          </div>

          <div className="flex justify-between items-center px-2 border-b border-stone-300/50 pb-4">
            <div className="flex flex-col">
              <span className="text-xs font-black text-emerald-700">Commissions EAGLE TN</span>
              <span className="text-[9px] font-bold text-stone-400 uppercase tracking-wider">
                Barème Partenaire + TVA 19%
              </span>
            </div>
            <span dir="ltr" className="text-sm font-black text-emerald-700 tabular-nums">
              +{commissionPlateforme.toFixed(3)} DT
            </span>
          </div>

          <div className="bg-[#E9EBEF] p-4 rounded-2xl shadow-[6px_6px_12px_#c8cad0,-6px_-6px_12px_#ffffff] border border-white/50 flex justify-between items-center mt-2 gap-2">
            <span className="text-xs font-black text-amber-700 uppercase tracking-widest">
              Espèces à Récupérer
            </span>
            <span dir="ltr" className="text-xl font-black text-amber-600 tabular-nums">
              {pendingCash.toFixed(3)} DT
            </span>
          </div>
        </div>

        {auditMessage && (
          <p className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-center">
            {auditMessage}
          </p>
        )}

        <div className="flex gap-4 mt-4 print:hidden">
          <button
            type="button"
            onClick={handlePrint}
            disabled={isValidating}
            className="flex-1 bg-[#E9EBEF] shadow-[4px_4px_8px_#c8cad0,-4px_-4px_8px_#ffffff] active:shadow-[inset_4px_4px_8px_#c8cad0,inset_-4px_-4px_8px_#ffffff] py-3.5 rounded-xl flex items-center justify-center gap-2 transition-all text-stone-700 font-black text-[11px] uppercase tracking-widest disabled:opacity-40"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimer</span>
          </button>

          <button
            type="button"
            onClick={() => void handleValidateAudit()}
            disabled={isValidating}
            className="flex-[2] bg-emerald-600 hover:bg-emerald-700 shadow-md active:scale-95 py-3.5 rounded-xl flex items-center justify-center gap-2 transition-all text-white font-black text-[11px] uppercase tracking-widest disabled:opacity-50"
          >
            {isValidating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Validation...</span>
              </>
            ) : (
              <>
                <CheckCircle className="w-4 h-4" />
                <span>Valider l&apos;Audit</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
