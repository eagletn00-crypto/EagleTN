import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Banknote, CreditCard, FileSpreadsheet, RefreshCw, TrendingUp } from 'lucide-react';
import { supabase } from '../../lib/supabase';

export interface FinancesTabProps {
  partnerId?: string;
}

export interface LedgerEntryRow {
  id: string;
  order_id: string | null;
  amount: number;
  type: string;
  description: string | null;
  created_at: string;
}

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF]/;

function normalizeLedgerDescription(rawDesc: string | null | undefined, entryType: string): string {
  const cleaned = (rawDesc ?? '').trim();
  const lowerType = entryType.toLowerCase();

  if (lowerType.includes('commission') || lowerType.includes('fee')) {
    return 'Commission plateforme 10% + TVA 19%';
  }

  if (!cleaned || ARABIC_CHAR_REGEX.test(cleaned)) {
    return 'Revenu commande (Hors timbre)';
  }

  return cleaned;
}

function formatTnd(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toFixed(3)} TND`;
}

export const FinancesTab: React.FC<FinancesTabProps> = ({ partnerId }) => {
  const [entries, setEntries] = useState<LedgerEntryRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadLedger = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErrorMessage(null);

    try {
      let resolvedPartnerId = partnerId ?? null;

      if (!resolvedPartnerId) {
        const { data: userRes } = await supabase.auth.getUser();
        const uid = userRes.user?.id;
        if (uid) {
          const { data: partnerRow } = await supabase
            .from('partners')
            .select('id')
            .eq('owner_id', uid)
            .limit(1)
            .returns<Record<string, unknown>[]>().maybeSingle();
          if (partnerRow && typeof partnerRow.id === 'string') {
            resolvedPartnerId = partnerRow.id;
          }
        }
      }

      let query = supabase
        .from('financial_ledger_entries')
        .select('id, order_id, amount_tnd, entry_type, direction, notes, created_at')
        .order('created_at', { ascending: false })
        .limit(100);

      if (resolvedPartnerId) {
        query = query.eq('partner_id', resolvedPartnerId);
      }

      const { data, error } = await query.returns<Record<string, unknown>[]>();
      if (error) {
        setErrorMessage(error.message);
        setEntries([]);
        return;
      }

      const mappedData = (Array.isArray(data) ? data : []).map((row) => ({
        ...row,
        amount: row.amount_tnd ?? row.amount ?? 0,
        type: row.entry_type ?? row.type ?? '',
        description: row.notes ?? row.description ?? '',
      }));

      const normalizedRows: LedgerEntryRow[] = Array.isArray(data)
        ? data.map((row) => ({
            id: String(row.id),
            order_id: typeof row.order_id === 'string' ? row.order_id : null,
            amount: Number(row.amount ?? 0),
            type: typeof row.type === 'string' ? row.type : 'order_delivered_settlement',
            description: typeof row.description === 'string' ? row.description : null,
            created_at: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
          }))
        : [];

      setEntries(normalizedRows);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erreur de chargement du relevé.');
    } finally {
      setLoading(false);
    }
  }, [partnerId]);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  const summary = useMemo(() => {
    let netTotal = 0;
    let commissionTotal = 0;

    for (const item of entries) {
      if (item.type.toLowerCase().includes('commission') || item.amount < 0) {
        commissionTotal += Math.abs(item.amount);
      } else {
        netTotal += item.amount;
      }
    }

    return {
      netTotal,
      commissionTotal,
      operationsCount: entries.length,
    };
  }, [entries]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E6E0D6] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs font-semibold text-stone-800">
          <Banknote className="w-4 h-4 text-[#9A742D] shrink-0" />
          <span>Paiement Espèces (COD) Actif • Carte Bancaire &amp; e-Dinar Bientôt</span>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-stone-600 bg-[#FAF8F5] border border-[#E6E0D6] px-2.5 py-1 rounded-full">
          <CreditCard className="w-3.5 h-3.5 text-[#9A742D]" />
          <span>Encaissement Espèces (COD) • Carte Bancaire &amp; e-Dinar (Bientôt)</span>
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-[#9A742D] to-[#C59B47] text-white rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-white/90">
            <span>Solde Net Estimé</span>
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight">
            {formatTnd(summary.netTotal)}
          </div>
          <div className="mt-1 text-[11px] text-white/85">
            Revenu commande (Hors timbre)
          </div>
        </div>

        <div className="bg-white border border-[#E6E0D6] rounded-2xl p-5">
          <div className="text-xs font-semibold text-stone-500">
            Commissions Retenues
          </div>
          <div className="mt-2 text-2xl font-bold text-stone-900">
            {formatTnd(summary.commissionTotal)}
          </div>
          <div className="mt-1 text-[11px] text-stone-500">
            Commission plateforme 10% + TVA 19%
          </div>
        </div>

        <div className="bg-white border border-[#E6E0D6] rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
            <span>Écritures Enregistrées</span>
            <FileSpreadsheet className="w-4 h-4 text-[#9A742D]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-stone-900">
            {summary.operationsCount}
          </div>
          <div className="mt-1 text-[11px] text-stone-500">
            Relevé d&apos;Opérations &amp; Commission (10% HT + TVA 19%)
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#E6E0D6] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6E0D6] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-stone-900">
              Relevé d&apos;Opérations &amp; Commission (10% HT + TVA 19%)
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Suivi transparent des règlements et commissions de la plateforme.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void loadLedger();
            }}
            className="h-9 px-3 rounded-xl bg-[#FAF8F5] hover:bg-stone-100 border border-[#E6E0D6] text-xs font-semibold text-stone-700 inline-flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
        </div>

        {errorMessage ? (
          <div className="p-5 text-xs font-medium text-red-700 bg-red-50/60">
            {errorMessage}
          </div>
        ) : loading ? (
          <div className="p-6 text-xs text-stone-500">Chargement du relevé...</div>
        ) : entries.length === 0 ? (
          <div className="p-6 text-xs text-stone-500">
            Aucune écriture disponible pour le moment.
          </div>
        ) : (
          <div className="divide-y divide-[#E6E0D6]">
            {entries.map((entry) => {
              const displayLabel = normalizeLedgerDescription(entry.description, entry.type);
              const isPositive = entry.amount >= 0 && !entry.type.toLowerCase().includes('commission');
              return (
                <div
                  key={entry.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAF8F5]/70 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-stone-900 truncate">
                      {displayLabel}
                    </div>
                    <div className="text-[11px] text-stone-500 mt-0.5">
                      {entry.order_id ? `Commande #${entry.order_id.slice(0, 8)} • ` : ''}
                      {new Date(entry.created_at).toLocaleString('fr-FR')}
                    </div>
                  </div>
                  <div
                    className={`text-sm font-bold shrink-0 ${
                      isPositive ? 'text-[#9A742D]' : 'text-stone-700'
                    }`}
                  >
                    {isPositive ? '+' : '-'}
                    {formatTnd(Math.abs(entry.amount))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default FinancesTab;
