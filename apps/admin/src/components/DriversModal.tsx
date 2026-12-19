import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  UserPlus,
  ShieldCheck,
  Lock,
  Unlock,
  RefreshCw,
  Banknote,
} from 'lucide-react';
import { supabase } from '../lib/supabaseClient';

interface DriverRecordRow {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  phone?: string | null;
  current_cash_balance?: number | string | null;
  caisse_terrain_current?: number | string | null;
  max_cash_threshold?: number | string | null;
  is_frozen?: boolean | null;
  updated_at?: string | null;
}

interface DriverWalletItem {
  driver_id: string;
  full_name: string;
  phone: string;
  cash_in_hand: number;
  commission_debt: number;
  max_cash_limit: number;
  is_locked: boolean;
  updated_at: string;
}

interface RpcSettlementResponse {
  success?: boolean;
  ok?: boolean;
  driver_id?: string;
  settled_amount?: number | string;
  remaining_cash_balance?: number | string;
  message?: string;
  error?: string;
}

function safeNumber(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export default function DriversModal({ onClose }: { onClose: () => void }) {
  const [wallets, setWallets] = useState<DriverWalletItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [settlingDriverId, setSettlingDriverId] = useState<string | null>(null);
  const [settleAmounts, setSettleAmounts] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [maxCashLimit, setMaxCashLimit] = useState<string>('200');

  const fetchDrivers = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('drivers')
        .select(
          'id, user_id, full_name, phone, current_cash_balance, caisse_terrain_current, max_cash_threshold, is_frozen, updated_at'
        )
        .order('updated_at', { ascending: false });

      if (error) {
        setFeedback({
          type: 'error',
          text: error.message || 'Erreur lors du chargement des coursiers.',
        });
        return;
      }

      const rows = (Array.isArray(data) ? data : []) as DriverRecordRow[];
      const mapped: DriverWalletItem[] = rows.map((row) => {
        const cashVal =
          row.current_cash_balance !== undefined && row.current_cash_balance !== null
            ? safeNumber(row.current_cash_balance, 0)
            : safeNumber(row.caisse_terrain_current, 0);
        const limitVal = safeNumber(row.max_cash_threshold, 200);

        return {
          driver_id: String(row.id),
          full_name:
            (row.full_name && row.full_name.trim()) ||
            `Coursier #${String(row.id).slice(0, 8)}`,
          phone: row.phone ? String(row.phone) : '',
          cash_in_hand: Number(cashVal.toFixed(3)),
          commission_debt: 0,
          max_cash_limit: Number((limitVal > 0 ? limitVal : 200).toFixed(3)),
          is_locked: Boolean(row.is_frozen),
          updated_at: row.updated_at ? String(row.updated_at) : '',
        };
      });

      setWallets(mapped);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur réseau lors du chargement des coursiers.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDrivers();
  }, [fetchDrivers]);

  const handleCreateDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setFeedback(null);

    try {
      const parsedLimit = safeNumber(maxCashLimit, 200);
      const effectiveLimit = parsedLimit > 0 ? parsedLimit : 200;

      const { data, error } = await supabase.functions.invoke('create-driver', {
        body: {
          full_name: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          max_cash_limit: effectiveLimit,
        },
      });

      const payload =
        data && typeof data === 'object'
          ? (data as {
              error?: string;
              driver?: { email?: string; max_cash_limit?: number };
            })
          : null;

      if (error || payload?.error) {
        let serverMsg = payload?.error;
        const errObj = error as {
          message?: string;
          context?: { json?: () => Promise<{ error?: string }> };
        } | null;

        if (!serverMsg && errObj?.context && typeof errObj.context.json === 'function') {
          try {
            const errBody = await errObj.context.json();
            serverMsg = errBody?.error;
          } catch {
            // fallback to default error message
          }
        }
        throw new Error(serverMsg || errObj?.message || 'Erreur lors de la création');
      }

      const createdEmail = payload?.driver?.email || email.trim();
      const createdLimit = safeNumber(
        payload?.driver?.max_cash_limit,
        effectiveLimit
      );

      setFeedback({
        type: 'success',
        text: `Coursier créé et activé (${createdEmail}) - Plafond: ${createdLimit.toFixed(3)} TND`,
      });
      setFullName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setMaxCashLimit('200');
      await fetchDrivers();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors de la création du coursier.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettleCash = async (
    wallet: DriverWalletItem,
    requestedAmount?: number
  ) => {
    if (settlingDriverId) return;

    const rawInput =
      requestedAmount !== undefined
        ? requestedAmount
        : safeNumber(settleAmounts[wallet.driver_id] ?? wallet.cash_in_hand, 0);
    const amountToSettle = Number(rawInput.toFixed(3));

    if (!Number.isFinite(amountToSettle) || amountToSettle <= 0) {
      setFeedback({
        type: 'error',
        text: 'Le montant du versement doit être supérieur à 0.000 TND.',
      });
      return;
    }

    if (amountToSettle > wallet.cash_in_hand) {
      setFeedback({
        type: 'error',
        text: `Montant (${amountToSettle.toFixed(3)} TND) supérieur au solde espèces actuel (${wallet.cash_in_hand.toFixed(3)} TND).`,
      });
      return;
    }

    setSettlingDriverId(wallet.driver_id);
    setFeedback(null);

    try {
      const { data, error } = await supabase.rpc('admin_settle_driver_cash', {
        p_driver_id: wallet.driver_id,
        p_amount_tnd: amountToSettle,
        p_notes: `Versement caisse terrain (${wallet.full_name})`,
      });

      const rpcPayload =
        data && typeof data === 'object'
          ? (data as RpcSettlementResponse)
          : null;

      if (error || rpcPayload?.success === false || rpcPayload?.ok === false) {
        setFeedback({
          type: 'error',
          text:
            error?.message ||
            rpcPayload?.error ||
            rpcPayload?.message ||
            'Échec de la réconciliation de caisse.',
        });
        return;
      }

      const remaining = safeNumber(
        rpcPayload?.remaining_cash_balance,
        Math.max(wallet.cash_in_hand - amountToSettle, 0)
      );

      setSettleAmounts((prev) => ({
        ...prev,
        [wallet.driver_id]: remaining > 0 ? remaining.toFixed(3) : '',
      }));

      setFeedback({
        type: 'success',
        text:
          rpcPayload?.message ||
          `Versement de ${amountToSettle.toFixed(3)} TND enregistré. Solde restant: ${remaining.toFixed(3)} TND.`,
      });

      await fetchDrivers();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors du versement espèces.',
      });
    } finally {
      setSettlingDriverId(null);
    }
  };

  const toggleLock = async (wallet: DriverWalletItem) => {
    if (settlingDriverId) return;

    if (wallet.is_locked) {
      if (wallet.cash_in_hand > 0) {
        await handleSettleCash(wallet, wallet.cash_in_hand);
      }
      setSettlingDriverId(wallet.driver_id);
      setFeedback(null);
      try {
        const { error } = await supabase
          .from('drivers')
          .update({ is_frozen: false, updated_at: new Date().toISOString() })
          .eq('id', wallet.driver_id);

        if (error) {
          setFeedback({
            type: 'error',
            text: error.message || 'Impossible de débloquer le coursier.',
          });
          return;
        }

        setFeedback({
          type: 'success',
          text: `Coursier ${wallet.full_name} débloqué.`,
        });
        await fetchDrivers();
      } catch (err: unknown) {
        setFeedback({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Erreur lors du déblocage.',
        });
      } finally {
        setSettlingDriverId(null);
      }
      return;
    }

    setSettlingDriverId(wallet.driver_id);
    setFeedback(null);
    try {
      const { error } = await supabase
        .from('drivers')
        .update({ is_frozen: true, updated_at: new Date().toISOString() })
        .eq('id', wallet.driver_id);

      if (!error) {
        setWallets((prev) =>
          prev.map((w) =>
            w.driver_id === wallet.driver_id ? { ...w, is_locked: true } : w
          )
        );
      } else {
        setFeedback({
          type: 'error',
          text: error.message || 'Impossible de suspendre le coursier.',
        });
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors de la suspension.',
      });
    } finally {
      setSettlingDriverId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-eagle-pearl border border-eagle-stone-border text-eagle-warm-ink/35 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-[#FAFAFA] border border-slate-200/80 shadow-xl p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-200/70 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Flotte Coursiers</h2>
            <p className="text-xs text-slate-500">
              Création sécurisée, contrôle des plafonds espèces et versements caisse
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-2 rounded-2xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleCreateDriver(e)}
          className="rounded-2xl bg-white border border-slate-200/70 p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
            <UserPlus className="w-4 h-4 text-emerald-600" />
            <span>Nouveau Coursier</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Nom complet du coursier"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400"
            />
            <input
              type="tel"
              required
              dir="ltr"
              placeholder="Téléphone (+216 ...)"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400"
            />
            <input
              type="email"
              required
              dir="ltr"
              placeholder="Email de connexion"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Mot de passe temporaire (6+ car.)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400"
            />
            <input
              type="number"
              step="0.001"
              min="0"
              dir="ltr"
              placeholder="Plafond Cash (TND)"
              value={maxCashLimit}
              onChange={(e) => setMaxCashLimit(e.target.value)}
              className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400"
            />
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-eagle-pearl border border-eagle-stone-border text-eagle-warm-ink text-sm font-medium py-2 px-4 hover:opacity-90 disabled:opacity-50 transition"
            >
              {submitting ? 'Création en cours...' : 'Créer & Activer le Coursier'}
            </button>
          </div>
        </form>

        {feedback && (
          <div
            role="status"
            className={`rounded-xl px-3 py-2 text-xs font-medium border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-rose-50 text-rose-700 border-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-slate-800 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-slate-600" />
              <span>Caisses Coursiers ({wallets.length})</span>
            </h3>
            <button
              type="button"
              onClick={() => void fetchDrivers()}
              className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Actualiser</span>
            </button>
          </div>

          {loading ? (
            <div className="text-center py-6 text-xs text-slate-400">
              Chargement...
            </div>
          ) : wallets.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-400 bg-white rounded-2xl border border-slate-200/70">
              Aucun coursier enregistré.
            </div>
          ) : (
            <div className="space-y-2">
              {wallets.map((w) => {
                const isBusy = settlingDriverId === w.driver_id;
                const inputVal =
                  settleAmounts[w.driver_id] ??
                  (w.cash_in_hand > 0 ? w.cash_in_hand.toFixed(3) : '');

                return (
                  <div
                    key={w.driver_id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200/70 p-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-slate-900">
                          {w.full_name}
                        </p>
                        {w.phone && (
                          <span dir="ltr" className="text-xs text-slate-500">
                            · {w.phone}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        Cash:{' '}
                        <strong
                          dir="ltr"
                          className="text-slate-800 tabular-nums"
                        >
                          {w.cash_in_hand.toFixed(3)} TND
                        </strong>{' '}
                        · Plafond:{' '}
                        <strong
                          dir="ltr"
                          className="text-slate-800 tabular-nums"
                        >
                          {w.max_cash_limit.toFixed(3)} TND
                        </strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {w.cash_in_hand > 0 && (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.001"
                            min="0.001"
                            max={w.cash_in_hand}
                            dir="ltr"
                            value={inputVal}
                            disabled={isBusy}
                            onChange={(e) =>
                              setSettleAmounts((prev) => ({
                                ...prev,
                                [w.driver_id]: e.target.value,
                              }))
                            }
                            className="w-24 rounded-xl bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-900 tabular-nums outline-none focus:border-emerald-500"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSettleCash(w)}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white transition disabled:opacity-50"
                          >
                            <Banknote className="w-3.5 h-3.5" />
                            <span>{isBusy ? '...' : 'Encaisser'}</span>
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void toggleLock(w)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition disabled:opacity-50 ${
                          w.is_locked
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {w.is_locked ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : (
                          <Unlock className="w-3.5 h-3.5" />
                        )}
                        <span>{w.is_locked ? 'Suspendu' : 'Actif'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
