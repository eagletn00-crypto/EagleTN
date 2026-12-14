import React, { useRef, useState } from 'react';
import {
  Printer, Download, Share2, CreditCard, Banknote, Bike,
  CheckCircle2, Clock, Building2, UserCheck, MapPin, Phone,
  FileText, ShieldCheck, Sparkles, X, Receipt, AlertCircle
} from 'lucide-react';
import { InvoiceData, InvoiceLineItem } from '@eagle/types';

const asRecord = (val: unknown): Record<string, unknown> =>
  val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};

const readField = (rec: Record<string, unknown>, key: string): string => {
  const v = rec[key];
  if (v === null || v === undefined) return "";
  return typeof v === "string" || typeof v === "number" || typeof v === "boolean"
    ? String(v)
    : "";
};

const readNumber = (val: unknown): number => {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (typeof val === "string") {
    const n = Number(val);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
};


export interface InvoiceModalProps {
  invoice: InvoiceData;
  onClose?: () => void;
  onInitiateOnlinePayment?: (invoiceNumber: string, amount: number) => Promise<void>;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  invoice,
  onClose,
  onInitiateOnlinePayment,
}) => {
  const printRef = useRef<HTMLDivElement>(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);

  const formatDT = (amount: number) => {
    return new Intl.NumberFormat('fr-TN', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3,
    }).format(amount) + ' DT';
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPDF = () => {
    // في بيئة الويب/الهاتف، خيار الطباعة يتيح حفظ الملف كـ PDF محلياً بفضل الـ CSS
    window.print();
  };

  const handleShare = async () => {
    const shareData = {
      title: `Facture ${String(invoice.invoiceNumber ?? '')} - EAGLE TN`,
      text: `Facture officielle (فاتورة رسمية) EAGLE TN N° ${String(invoice.invoiceNumber ?? '')} pour la commande ${String(invoice.orderReference ?? '')}. Total: ${formatDT(Number(invoice.grandTotalTTC ?? 0))}`,
      url: window.location.href,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err) {
        console.info('Partage annulé:', err);
      }
    } else {
      navigator.clipboard.writeText(window.location.href);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 3000);
    }
  };

  const handleEPayment = async () => {
    if (!onInitiateOnlinePayment) return;
    setIsProcessingPayment(true);
    try {
      await onInitiateOnlinePayment(String(invoice.invoiceNumber ?? ''), Number(invoice.grandTotalTTC ?? 0));
    } catch (error) {
      console.error('Erreur paiement:', error);
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const issuerRec = asRecord(invoice.issuer);
  const clientRec = asRecord(invoice.client);
  const clientPin = readField(clientRec, "customPinCode");
  const clientGov = readField(clientRec, "governorate");
  const clientNotes = readField(clientRec, "notes");
  const invoiceItems = Array.isArray(invoice.items) ? invoice.items : [];
  const driverCommissionVal = readNumber(invoice.driverCommissionShare);
  const tvaVal = readNumber(invoice.tvaAmount);
  const deliveryFeeTtcVal = readNumber(invoice.deliveryFeeTTC);
  const deliveryFeeHtVal = readNumber(invoice.deliveryFeeHT);

  return (
    <>
      <div ref={printRef} className="bg-[#FAF8F5] text-[#1C1917] p-6 md:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 pb-4">
          <div>
            <p className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">
              {readField(issuerRec, "companyName")}
            </p>
            <h1 className="text-[26px] font-black tracking-tight font-mono leading-none">
              {String(invoice.invoiceNumber ?? "")}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl border border-gray-200 bg-white text-[#1C1917]"
                aria-label="Fermer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-[24px] border border-gray-200 shadow-sm space-y-2 print-card">
            <h3 className="text-[15px] font-black text-[#1C1917]">{readField(issuerRec, "tradeName")}</h3>
            <p className="text-[12px] text-gray-600">MF: <strong className="font-mono">{readField(issuerRec, "taxId")}</strong></p>
            <p className="text-[12px] text-gray-600">{readField(issuerRec, "address")}</p>
            <p className="text-[12px] text-gray-600">{readField(issuerRec, "phone")}</p>
          </div>

          <div className="bg-white p-6 rounded-[24px] border border-gray-200 shadow-sm space-y-2 print-card">
            {Boolean(clientPin) && (
              <span className="inline-block text-[11px] font-black text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200 font-mono">
                PIN: {clientPin}
              </span>
            )}
            <h3 className="text-[15px] font-black text-[#1C1917]">{readField(clientRec, "fullName")}</h3>
            <p className="text-[12px] font-bold text-gray-600">
              <span dir="ltr">+216 {readField(clientRec, "phone")}</span>
            </p>
            <p className="text-[12px] text-gray-600">
              <span>{readField(clientRec, "address")}, {readField(clientRec, "city")} {clientGov ? `(${clientGov})` : ""}</span>
            </p>
            {Boolean(clientNotes) && (
              <p className="text-[12px] text-gray-500"><span>{clientNotes}</span></p>
            )}
          </div>
        </div>

        <div className="bg-white rounded-[24px] border border-gray-200 shadow-sm overflow-hidden print-card">
          <div className="px-6 py-3 border-b border-gray-100 text-[12px] font-black text-gray-600">
            {invoiceItems.length} Article{invoiceItems.length > 1 ? "s" : ""}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <tbody>
                {invoiceItems.map((rawItem: unknown, idx: number) => {
                  const row = asRecord(rawItem);
                  const rowKey = readField(row, "id") || String(idx);
                  const rowDesignation =
                    readField(row, "designation") ||
                    readField(row, "name") ||
                    readField(row, "name_fr");
                  const rowQty = readNumber(row.quantity) || readNumber(row.qty) || 1;
                  const rowUnitHt =
                    readNumber(row.unitPriceHT) ||
                    readNumber(row.unit_price_ht) ||
                    readNumber(row.unit_price) ||
                    readNumber(row.price);
                  const rowTotalHt =
                    readNumber(row.totalHT) ||
                    readNumber(row.total_ht) ||
                    rowUnitHt * rowQty;
                  return (
                    <tr key={rowKey} className="hover:bg-gray-50 transition-colors">
                      <td className="py-4 px-6 font-black text-[#1C1917]">{rowDesignation}</td>
                      <td className="py-4 px-4 text-center font-black font-mono text-gray-600 bg-gray-50/50">{rowQty}</td>
                      <td className="py-4 px-4 text-right font-black font-mono text-gray-500">{formatDT(rowUnitHt)}</td>
                      <td className="py-4 px-6 text-right font-black font-mono text-[#C1121F] bg-gray-50/50">{formatDT(rowTotalHt)}</td>
                    </tr>
                  );
                })}

                <tr className="bg-gray-50 font-bold text-[#1C1917]">
                  <td className="py-4 px-6 flex items-center gap-3">
                    <span className="font-black">Frais de Livraison</span>
                    <span className="text-[10px] bg-[#C1121F]/10 text-[#C1121F] px-2.5 py-1 rounded-full font-black uppercase tracking-wider flex items-center gap-1 border border-[#C1121F]/20">
                      <Bike className="w-3 h-3" /> Express
                    </span>
                  </td>
                  <td className="py-4 px-4 text-center font-black font-mono text-gray-500">1</td>
                  <td className="py-4 px-4 text-right font-black font-mono text-gray-500">{formatDT(deliveryFeeTtcVal)}</td>
                  <td className="py-4 px-6 text-right font-black font-mono text-[#C1121F]">{formatDT(deliveryFeeTtcVal)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-col md:flex-row items-stretch justify-between gap-6 pb-6">
          <div className="flex-1 bg-white p-6 rounded-[24px] border border-gray-200 shadow-sm flex flex-col justify-between space-y-4 print-card">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-[#C1121F]">
                <ShieldCheck className="w-5 h-5 shrink-0 stroke-[2.5]" />
                <span className="text-[12px] font-black uppercase tracking-widest">Mention Légale (إشعار قانوني)</span>
              </div>
              <p className="text-[12px] text-gray-500 leading-relaxed font-bold">
                Conformément à la réglementation tunisienne, <strong className="text-[#1C1917]">EAGLE TN</strong> agit en qualité de plateforme numérique d’intermédiation. La responsabilité de la conformité des biens livrés incombe exclusivement au partenaire marchand <strong className="text-[#1C1917]">{readField(issuerRec, "tradeName")}</strong>.
              </p>
            </div>
            {driverCommissionVal > 0 && (
              <div className="pt-4 border-t border-gray-100 flex items-center justify-between text-[11px] font-black text-gray-400 uppercase tracking-wider">
                <span>Part coursier (نصيب المندوب):</span>
                <span className="font-mono text-[#1C1917] bg-gray-100 px-2 py-1 rounded-md">{formatDT(driverCommissionVal)}</span>
              </div>
            )}
          </div>

          <div className="w-full md:w-80 bg-[#1C1917] text-white p-6 rounded-[24px] shadow-xl space-y-4 print-card relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full blur-3xl" />
            <h4 className="text-[13px] font-black uppercase tracking-widest text-gray-400 border-b border-white/10 pb-3 flex items-center justify-between">
              <span>Total (الإجمالي)</span>
              <Receipt className="w-4 h-4 text-white/50" />
            </h4>
            <div className="space-y-3 text-[13px]">
              <div className="flex justify-between font-bold text-gray-300">
                <span>Sous-total articles</span>
                <span className="font-mono font-black text-white">{formatDT(Number(invoice.subtotalHT ?? 0))}</span>
              </div>
              <div className="flex justify-between font-bold text-gray-300">
                <span>Frais de livraison</span>
                <span className="font-mono font-black text-white">{formatDT(deliveryFeeTtcVal)}</span>
              </div>
              {tvaVal > 0 && (
                <div className="flex justify-between font-bold text-gray-400 pt-2 border-t border-white/10">
                  <span>TVA (applicable)</span>
                  <span className="font-mono">{formatDT(Number(invoice.tvaAmount ?? 0))}</span>
                </div>
              )}
            </div>
            <div className="pt-4 border-t border-white/20 mt-4">
              <div className="flex justify-between items-end">
                <span className="text-[14px] font-black uppercase tracking-wider text-[#C1121F]">Net à payer</span>
                <span className="text-[26px] font-black text-white font-mono leading-none tracking-tight">{formatDT(Number(invoice.grandTotalTTC ?? 0))}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default InvoiceModal;
