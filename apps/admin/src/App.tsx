import React, { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabaseClient';
import AdminOverview from './screens/AdminOverview';
import LoginScreen from './screens/LoginScreen';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  const verifyAdminRole = async (currentSession: Session | null) => {
    if (!currentSession?.user) {
      setSession(null);
      setIsAdmin(false);
      setLoading(false);
      return;
    }

    setSession(currentSession);
    const metaRole =
      (currentSession.user.app_metadata?.role as string | undefined) ??
      (currentSession.user.user_metadata?.role as string | undefined);

    if (metaRole === 'admin') {
      setIsAdmin(true);
      setLoading(false);
      return;
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', currentSession.user.id)
      .maybeSingle();

    setIsAdmin(profile?.role === 'admin');
    setLoading(false);
  };

  useEffect(() => {
    void supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      void verifyAdminRole(initialSession);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setLoading(true);
      void verifyAdminRole(nextSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#E9EBEF] flex items-center justify-center">
        <span className="text-xs font-black text-stone-500 uppercase tracking-widest animate-pulse">
          Initialisation Sécurisée...
        </span>
      </div>
    );
  }

  if (!session || !isAdmin) {
    return (
      <div className="min-h-screen bg-[#E9EBEF] flex flex-col items-center justify-center p-4 gap-3">
        {session && !isAdmin && (
          <div className="w-full max-w-sm rounded-2xl bg-red-50 border border-red-200 p-3 text-center space-y-2">
            <p className="text-xs font-bold text-[#C1121F]">
              Compte connecté : {session.user.email} (Rôle non autorisé pour l&apos;administration)
            </p>
            <button
              type="button"
              onClick={() => {
                void supabase.auth.signOut();
              }}
              className="px-3 py-1.5 rounded-full bg-white border border-red-200 text-[#C1121F] text-xs font-extrabold hover:bg-red-100 transition"
            >
              Déconnecter ce compte
            </button>
          </div>
        )}
        <LoginScreen />
      </div>
    );
  }

  return <AdminOverview />;
}
