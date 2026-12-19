import React, { memo } from 'react';
import { motion } from 'framer-motion';
import { Star, Clock, Bike } from 'lucide-react';
import { isPartnerOpenNow } from '@eagle/ui';
import SmartImage from './SmartImage';
import { Restaurant } from '@eagle/types';

export interface RestaurantCardProps {
  restaurant: Restaurant;
  onClick?: () => void;
}

const toSafeText = (val: unknown): string => {
  if (val === null || val === undefined || typeof val === 'boolean') return '';
  if (typeof val === 'object') return '';
  return String(val).trim();
};

const splitBilingual = (raw: string) => {
  const match = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (match) return { primary: match[1].trim(), secondary: match[2].trim() };
  return { primary: raw, secondary: '' };
};

export const RestaurantCard: React.FC<RestaurantCardProps> = memo(({ restaurant, onClick }) => {
  const coverImg = toSafeText(restaurant.cover_url) || toSafeText(restaurant.image_url);
  const { isOpen, label: storeHoursLabel } = isPartnerOpenNow(
    toSafeText(restaurant.status) || (restaurant.is_open === false ? 'closed' : 'open'),
    toSafeText(restaurant.opening_time) || null,
    toSafeText(restaurant.closing_time) || null
  );

  const rawFee = Number(restaurant.delivery_fee ?? 0);
  const fee = Number.isFinite(rawFee) ? rawFee : 0;
  const eta = toSafeText(restaurant.delivery_time) || '20-30 min';
  const rawRating = Number(restaurant.rating ?? 0);
  const rating = (Number.isFinite(rawRating) ? rawRating : 0).toFixed(1);

  const rawNameFr = toSafeText(restaurant.name_fr) || toSafeText(restaurant.name);
  const pNames = splitBilingual(rawNameFr);
  const parsedNameFr = pNames.primary;
  let parsedNameAr = toSafeText(restaurant.name_ar) || pNames.secondary;

  if (parsedNameAr === 'نع د مع بلي') parsedNameAr = 'بلدي مع نعنع';

  return (
    <motion.article
      whileTap={{ scale: 0.96 }}
      onClick={onClick}
      className="w-full flex flex-col bg-white border border-gray-100 rounded-[20px] shadow-[0_2px_12px_rgba(0,0,0,0.03)] cursor-pointer outline-none overflow-hidden transition-all duration-300 hover:border-[#C1121F]/20 hover:shadow-[0_8px_30px_-6px_rgba(193,18,31,0.12)]"
    >
      <div className="relative w-full aspect-[16/9] bg-gray-50 overflow-hidden">
        <SmartImage
          src={coverImg}
          alt={parsedNameFr}
          className={`w-full h-full object-cover transition-transform duration-700 group-hover:scale-105 ease-[cubic-bezier(0.16,1,0.3,1)] ${!isOpen ? 'grayscale-[50%] opacity-90' : ''}`}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#1C1917]/70 via-transparent to-transparent pointer-events-none" />

        <div className="absolute top-3 left-3 z-10">
          <span className="bg-white/90 backdrop-blur-md px-2.5 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider shadow-sm flex items-center gap-1.5 border border-white/50 text-[#1C1917]">
            {isOpen ? (
              <>
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                <span className="text-emerald-700">Ouvert</span>
              </>
            ) : (
              <>
                <span className="h-2 w-2 rounded-full bg-[#C1121F] shrink-0" />
                <span className="text-[#C1121F]">{storeHoursLabel}</span>
              </>
            )}
          </span>
        </div>
      </div>

      <div className="p-3.5 flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[15px] font-black text-[#1C1917] truncate">{parsedNameFr}</h3>
            {parsedNameAr && (
              <p dir="rtl" className="text-[12px] font-bold text-gray-500 truncate">
                {parsedNameAr}
              </p>
            )}
          </div>
          <span className="shrink-0 inline-flex items-center gap-1 bg-amber-50 text-amber-800 px-2 py-0.5 rounded-md text-[11px] font-extrabold">
            <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
            {rating}
          </span>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-[11px] font-bold text-gray-600">
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-[#C1121F]" />
            {eta}
          </span>
          <span className="inline-flex items-center gap-1">
            <Bike className="w-3.5 h-3.5 text-[#C1121F]" />
            {fee === 0 ? 'Livraison offerte' : `${fee.toFixed(3)} DT`}
          </span>
        </div>
      </div>
    </motion.article>
  );
});

export default RestaurantCard;
