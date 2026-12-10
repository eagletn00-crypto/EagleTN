import React, { useState } from 'react';
import { Lock, Mail, AlertCircle, ArrowRight, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase/client';

interface PartnerLoginProps {
  onSuccess: () => void;
}

const mapAuthErrorFr = (message?: string): string => {
  if (!message) return 'Échec de la connexion.';
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Identifiant ou mot de passe incorrect.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Veuillez confirmer votre adresse e-mail avant de vous connecter.';
  }
  if (lower.includes('too many requests')) {
    return 'Trop de tentatives. Veuillez patienter quelques instants.';
  }
  return message;
};

export const PartnerLogin: React.FC<PartnerLoginProps> = ({ onSuccess }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (!supabase) throw new Error('Connexion au serveur impossible.');

      const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (authErr) throw new Error(mapAuthErrorFr(authErr.message));
      if (!authData.user) throw new Error('Session utilisateur introuvable.');

      const { data: partnerData, error: partnerErr } = await supabase
        .from('partners')
        .select('*')
        .or(`owner_id.eq.${authData.user.id},id.eq.${authData.user.id}`).limit(1)
        .maybeSingle();

      if (partnerErr) {
        await supabase.auth.signOut();
        throw new Error('Erreur lors de la vérification du compte partenaire.');
      }

      if (!partnerData) {
        await supabase.auth.signOut();
        throw new Error('Compte non autorisé : aucun établissement associé à cet identifiant.');
      }

      const isActive =
        typeof partnerData.is_active === 'boolean'
          ? partnerData.is_active
          : partnerData.status
          ? partnerData.status === 'active'
          : true;

      if (!isActive) {
        await supabase.auth.signOut();
        throw new Error('Cet établissement est actuellement suspendu ou inactif.');
      }

      onSuccess();
    } catch (err: any) {
      setError(err?.message || 'Échec de la connexion.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-4 font-sans text-[#1C1917]">
      <div className="bg-white border border-[#E6E0D6] shadow-[0_12px_36px_rgba(28,25,23,0.06)] rounded-3xl p-6 sm:p-8 w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 bg-[#FBF7EE] text-[#B48A3C] rounded-2xl border border-[#E7D8B5] flex items-center justify-center mx-auto mb-3">
            <ShieldCheck className="w-6 h-6" strokeWidth={2.2} />
          </div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#B48A3C]">
            Portail Établissement
          </p>
          <h1 className="text-2xl font-black text-[#1C1917] tracking-tight">
            EAGLE TN · Partner
          </h1>
          <p className="text-xs text-[#6E655A] font-medium">
            Accès sécurisé réservé aux partenaires agréés
          </p>
        </div>

        {error && (
          <div className="p-3.5 rounded-2xl bg-[#FFF8F6] border border-[#E6C5BE] text-[#9E2A2B] text-xs font-semibold flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 text-[#C1121F]" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#443E37] mb-1.5">
              Identifiant / E-mail
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9A8F80]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="partenaire@eagletn.com"
                className="w-full bg-[#FAF8F5] border border-[#E6E0D6] rounded-2xl py-3 pl-10 pr-4 text-sm font-medium text-[#1C1917] placeholder:text-[#A89F91] focus:outline-none focus:border-[#B48A3C] focus:bg-white transition-all"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#443E37] mb-1.5">
              Mot de passe
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9A8F80]" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-[#FAF8F5] border border-[#E6E0D6] rounded-2xl py-3 pl-10 pr-4 text-sm font-medium text-[#1C1917] placeholder:text-[#A89F91] focus:outline-none focus:border-[#B48A3C] focus:bg-white transition-all"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#B48A3C] hover:bg-[#9D762F] active:scale-[0.99] text-white font-bold py-3.5 rounded-2xl shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <span className="text-sm">Vérification en cours...</span>
            ) : (
              <>
                <span className="text-sm">Se connecter au Dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
