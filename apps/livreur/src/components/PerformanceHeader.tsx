import React from 'react';
import { Flame, ShieldCheck } from 'lucide-react';

interface Props {
  dailyEarnings: number;
  completedTrips: number;
  targetTrips: number;
  bonusAmount: number;
}

const TunisianFlagBadge: React.FC = () => (
  <span
    aria-label="Drapeau de la Tunisie"
    className="inline-flex items-center justify-center w-6 h-4 rounded-[3px] bg-[#C1121F] border border-[#E6D5B8] shrink-0"
    title="République Tunisienne — Conformité CNSS / Patente / INPDP"
  >
    <span className="w-2.5 h-2.5 rounded-full bg-white flex items-center justify-center text-[7px] leading-none font-black text-[#C1121F]">
      ☪
    </span>
  </span>
);

const SovereignEagleEmblem: React.FC = () => (
  <span
    aria-hidden="true"
    className="w-10 h-10 rounded-2xl bg-[#FAF8F5] border border-[#DFD2B8] flex items-center justify-center text-[#C1121F] shrink-0"
  >
    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current">
      <path d="M12 3l2.2 3.4L19 5.2l-1.5 4.4L21 12l-4.2 1.8L15.5 19 12 16.6 8.5 19l-1.3-5.2L3 12l3.5-2.4L5 5.2l4.8 1.2L12 3zm0 4.2l-1.1 1.8-2-.6.8 2.1L7.8 12l1.9 1-.8 2.1 2-.6L12 16.3l1.1-1.8 2 .6-.8-2.1 1.9-1-1.9-1.5.8-2.1-2 .6L12 7.2z" />
    </svg>
  </span>
);

export const PerformanceHeader: React.FC<Props> = ({
  dailyEarnings,
  completedTrips,
  targetTrips,
  bonusAmount,
}) => {
  const safeTarget = Math.max(targetTrips, 1);
  const progressPercent = Math.min((completedTrips / safeTarget) * 100, 100);

  return (
    <section className="rounded-3xl bg-white border border-[#E6E0D6] p-4 space-y-3.5">
      {/* En-tête Souverain EAGLE TN */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EFEAE0]">
        <div className="flex items-center gap-2.5 min-w-0">
          <SovereignEagleEmblem />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-black tracking-wide text-[#1C1917] truncate">
                EAGLE TN · LIVREUR ÉLITE
              </span>
              <TunisianFlagBadge />
            </div>
            <p className="text-[11px] font-semibold text-[#6E675F] flex items-center gap-1 truncate">
              <ShieldCheck className="w-3.5 h-3.5 text-[#B48A3C] shrink-0" />
              <span>Intermédiation TN · Patente, CNSS &amp; INPDP</span>
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-[#FAF8F5] border border-[#DFD2B8] text-[10px] font-black uppercase tracking-wider text-[#9A742D] shrink-0">
          FR · TN
        </span>
      </div>

      {/* Gains & Courses */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold text-[#6E675F] block uppercase tracking-wider">
            Gains d&apos;aujourd&apos;hui
          </span>
          <div className="flex items-baseline gap-1.5 mt-0.5">
            <span className="text-3xl font-black text-[#C1121F]">
              +{dailyEarnings.toFixed(3)}
            </span>
            <span className="text-xs font-extrabold text-[#9A742D]">TND</span>
          </div>
        </div>
        <div className="text-right">
          <span className="text-[11px] font-bold text-[#6E675F] block uppercase tracking-wider">
            Courses effectuées
          </span>
          <span className="text-lg font-black text-[#1C1917]">
            {completedTrips} <span className="text-xs font-bold text-[#6E675F]">/ {safeTarget}</span>
          </span>
        </div>
      </div>

      {/* Objectif & Prime */}
      <div className="bg-[#FAF8F5] rounded-2xl p-3 border border-[#E6E0D6] space-y-2">
        <div className="flex justify-between items-center text-[11px] font-extrabold">
          <span className="text-[#9A742D] flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-[#C1121F] fill-[#C1121F]" />
            <span>Prime du jour : +{bonusAmount.toFixed(3)} TND</span>
          </span>
          <span className="text-[#57534E]">
            {completedTrips}/{safeTarget} courses
          </span>
        </div>
        <div className="w-full bg-[#E8E2D7] h-2 rounded-full overflow-hidden">
          <div
            className="bg-gradient-to-r from-[#C1121F] to-[#B48A3C] h-full rounded-full transition-all duration-500"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
    </section>
  );
};
