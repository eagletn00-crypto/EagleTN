import React, { useState, useEffect, useCallback } from 'react';
import PartnerDashboard from './screens/PartnerDashboard';
import { PartnerLogin } from './components/auth/PartnerLogin';
import { supabase } from './lib/supabase/client';
import { RefreshCw } from 'lucide-react';

interface PartnerRecord {
  id: string;
  name?: string | null;
}

export const App: React.FC = () => {
  const [session, setSession] = useState<any>(null);
  const [partner, setPartner] = useState<PartnerRecord | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [partnerLoading, setPartnerLoading] = useState(false);

  const resolvePartner = useCallback(async (activeSession: any) => {
    const userId = activeSession?.user?.id;
    if (!userId || !supabase) {
      setPartner(null);
      setPartnerLoading(false);
      return;
    }

    setPartnerLoading(true);
    try {
      const { data, error } = await supabase
        .from('partners')
        .select('id, name')
        .or(`owner_id.eq.${userId},id.eq.${userId}`)
        .limit(1)
        .maybeSingle();

      if (error) {
        console.error('[EAGLE TN Partner] Failed to resolve partner:', error);
        setPartner(null);
      } else {
        setPartner(data ?? null);
      }
    } catch (err) {
      console.error('[EAGLE TN Partner] Unexpected partner lookup error:', err);
      setPartner(null);
    } finally {
      setPartnerLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      if (!mounted) return;
      setSession(initialSession);
      setAuthLoading(false);
      if (initialSession) {
        void resolvePartner(initialSession);
      } else {
        setPartner(null);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession) {
        void resolvePartner(nextSession);
      } else {
        setPartner(null);
        setPartnerLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [resolvePartner]);

  const handleLogout = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setPartner(null);
  }, []);

  if (authLoading || (session && partnerLoading)) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center">
        <RefreshCw className="w-8 h-8 text-[#C1121F] animate-spin mb-4" />
        <p className="text-[#1C191F] text-sm font-black tracking-widest uppercase">
          Initialisation EAGLE TN...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] font-sans">
      {!session ? (
        <PartnerLogin
          onSuccess={() => {
            void supabase.auth.getSession().then(({ data: { session: s } }) => {
              setSession(s);
              if (s) void resolvePartner(s);
            });
          }}
        />
      ) : !partner?.id ? (
          <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-4">
            <div className="max-w-md w-full rounded-2xl bg-white border border-[#E6E0D6] p-6 text-center shadow-sm">
              <h2 className="text-base font-black text-[#1C191F] mb-2">
                Compte partenaire non associé
              </h2>
              <p className="text-xs text-stone-600 mb-5">
                La session active ({session?.user?.email || session?.user?.id}) n&apos;est liee a aucun etablissement partenaire.
              </p>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full py-2.5 px-4 rounded-xl bg-[#C1121F] text-white text-xs font-black uppercase tracking-wider"
              >
                Se deconnecter et changer de compte
              </button>
            </div>
          </div>
        ) : (
          <PartnerDashboard
            partnerId={partner.id}
            partnerName={partner.name ?? undefined}
            onLogout={handleLogout}
          />
        )}
    </div>
  );
};

export default App;
