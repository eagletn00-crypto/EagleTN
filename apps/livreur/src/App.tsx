import React, { useState, useEffect } from 'react';
import type { Session } from '@supabase/supabase-js';
import LivreurDashboard from './screens/LivreurDashboard';
import { supabase } from './lib/supabase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Bike, RefreshCw, LogIn, Mail, Lock, Eye, EyeOff, AlertCircle } from 'lucide-react';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      if (!active) return;
      setSession(currentSession);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        const isInvalidCredentials = error.message.toLowerCase().includes('invalid');
        setErrorMsg(
          isInvalidCredentials
            ? 'Email ou mot de passe incorrect.'
            : error.message
        );
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erreur de connexion réseau.';
      setErrorMsg(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#1C1917] flex flex-col items-center justify-center">
        <RefreshCw className="w-8 h-8 text-[#C1121F] animate-spin mb-4" />
        <p className="text-white text-sm font-black tracking-widest uppercase">
          EAGLE FLEET INIT...
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917] flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <div className="w-full max-w-sm bg-white/95 backdrop-blur-md border border-[#D4AF37]/35 rounded-[32px] p-7 shadow-[0_16px_40px_rgba(154,116,45,0.12)]">
          <div className="flex flex-col items-center text-center mb-8">
            <div className="w-20 h-20 bg-gradient-to-br from-[#9A742D] to-[#C59B47] rounded-3xl flex items-center justify-center shadow-[0_12px_28px_rgba(154,116,45,0.3)] mb-5">
              <Bike className="w-10 h-10 text-white" />
            </div>
            <h1 className="text-2xl font-black text-[#1C1917] mb-1 tracking-tight">
              EAGLE Livreur
            </h1>
            <p className="text-[#78716C] text-xs font-bold uppercase tracking-wider">
              Portail des coursiers souverains
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="relative">
              <Mail className="w-5 h-5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="Email du coursier"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-13 pl-12 pr-4 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6] text-[#1C1917] placeholder-[#A8A29E] text-sm font-semibold outline-none focus:border-[#9A742D] focus:bg-white transition"
              />
            </div>

            <div className="relative">
              <Lock className="w-5 h-5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                placeholder="Mot de passe"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-13 pl-12 pr-12 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6] text-[#1C1917] placeholder-[#A8A29E] text-sm font-semibold outline-none focus:border-[#9A742D] focus:bg-white transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white transition"
                aria-label="Afficher le mot de passe"
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl bg-red-500/15 border border-red-500/30 p-3 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-14 bg-gradient-to-r from-[#9A742D] via-[#B48A3C] to-[#C59B47] text-white shadow-[0_8px_20px_rgba(154,116,45,0.28)] rounded-xl font-black text-base flex items-center justify-center gap-3 shadow-lg active:scale-95 disabled:opacity-60 transition-transform"
            >
              {submitting ? (
                <RefreshCw className="w-5 h-5 animate-spin" />
              ) : (
                <LogIn className="w-5 h-5" />
              )}
              <span>{submitting ? 'Connexion...' : 'Connexion Pilote'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#FAF8F5] text-gray-900 antialiased font-sans" dir="ltr">
        <LivreurDashboard driverId={session.user.id} />
      </div>
    </ErrorBoundary>
  );
}
