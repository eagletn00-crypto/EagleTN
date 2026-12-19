import React, { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, Star, Clock, Bike, Plus, Info, Search } from 'lucide-react';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { isPartnerOpenNow } from '@eagle/ui';
import { usePartnerMenu } from '../hooks/usePartnerMenu';
import MenuItemModal from '../components/MenuItemModal';
import { useCartStore } from '../store/useCartStore';
import { Restaurant, MenuItem } from '@eagle/types';
import SmartImage from '../components/SmartImage';

const toText = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
};

const RestaurantMenu = () => {
  const { slugOrId } = useParams();
  const navigate = useNavigate();
  const { data, isLoading, error } = usePartnerMenu(slugOrId);

  const { items: cartItems } = useCartStore();
  const cartItemsCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const [activeCategory, setActiveCategory] = useState('Tous');
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [closedNotice, setClosedNotice] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const triggerHaptic = async (style = ImpactStyle.Light) => {
    try {
      await Haptics.impact({ style });
    } catch {
      // Ignore haptic failures on non-Capacitor targets
    }
  };

  const categories = useMemo(() => {
    if (!data?.menuItems) return ['Tous'];
    const cats = new Set(
      data.menuItems.map((item: MenuItem) => toText(item.category)).filter(Boolean)
    );
    return ['Tous', ...Array.from(cats)];
  }, [data?.menuItems]);

  const filteredItems = useMemo(() => {
    if (!data?.menuItems) return [];
    if (activeCategory === 'Tous') return data.menuItems;
    return data.menuItems.filter((item: MenuItem) => toText(item.category) === activeCategory);
  }, [data?.menuItems, activeCategory]);

  const partner: Restaurant | undefined = data?.partner;
  const storeHours = useMemo(() => {
    if (!partner) {
      return { isOpen: false, label: 'Fermé actuellement' };
    }
    const fallbackStatus = partner.is_open === false ? 'closed' : 'open';
    const statusValue = toText(partner.status) || fallbackStatus;
    const openingTime = toText(partner.opening_time) || null;
    const closingTime = toText(partner.closing_time) || null;
    return isPartnerOpenNow(statusValue, openingTime, closingTime);
  }, [partner]);

  const handleOpenItem = async (item: MenuItem) => {
    if (!storeHours.isOpen) {
      setClosedNotice(`${storeHours.label} — Ce restaurant est fermé, ajout impossible.`);
      return;
    }
    setClosedNotice(null);
    await triggerHaptic();
    setSelectedItem(item);
  };

  const handleGoBack = async () => {
    await triggerHaptic();
    navigate(-1);
  };

  if (isLoading) {
    return (
      <div className="min-h-[100dvh] bg-[#FAF8F5] flex flex-col items-center justify-center">
        <div className="w-12 h-12 border-[3px] border-gray-200 border-t-[#C1121F] rounded-full animate-spin mb-4" />
        <p className="text-[#1C1917] font-black animate-pulse uppercase tracking-widest text-[11px]">
          Synchronisation...
        </p>
      </div>
    );
  }

  if (error || !partner) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[100dvh] bg-[#FAF8F5] px-4 text-center">
        <div className="w-20 h-20 bg-white shadow-[0_8px_30px_rgb(0,0,0,0.08)] rounded-full flex items-center justify-center mb-6">
          <Info className="w-8 h-8 text-[#C1121F]" />
        </div>
        <h2 className="text-[22px] font-black text-[#1C1917] mb-2 uppercase tracking-tight">
          Boutique introuvable
        </h2>
        <p className="text-gray-500 font-bold text-[14px] mb-8">
          Ce partenaire est actuellement fermé ou introuvable.
        </p>
        <button
          type="button"
          onClick={handleGoBack}
          className="bg-[#1C1917] text-white px-8 py-3.5 rounded-full font-black text-[14px] uppercase tracking-wide active:scale-95 transition-transform shadow-lg"
        >
          Retour
        </button>
      </div>
    );
  }

  const partnerNameFr = toText(partner.name_fr) || toText(partner.name) || 'Partenaire';
  const partnerNameAr = toText(partner.name_ar);
  const coverImg = toText(partner.cover_url) || toText(partner.image_url);
  const deliveryFee = Number(partner.delivery_fee ?? 0);
  const ratingValue = Number(partner.rating ?? 0);

  return (
    <div className="min-h-[100dvh] bg-[#FAF8F5] font-sans pb-32">
      <div className="relative h-[260px] w-full bg-gray-100">
        <SmartImage
          src={coverImg}
          alt={partnerNameFr}
          className={`w-full h-full object-cover ${!storeHours.isOpen ? 'grayscale-[45%] opacity-85' : ''}`}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#1C1917]/95 via-[#1C1917]/20 to-black/30" />

        <div className="absolute top-[env(safe-area-inset-top,16px)] left-0 right-0 px-4 pt-2 flex justify-between items-center z-10">
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={handleGoBack}
            className="w-10 h-10 bg-white/90 backdrop-blur-md rounded-full flex items-center justify-center shadow-md border border-white/20 outline-none"
          >
            <ChevronLeft className="w-5 h-5 text-[#1C1917]" strokeWidth={2.5} />
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => navigate('/explore')}
            className="w-10 h-10 bg-white/90 backdrop-blur-md rounded-full flex items-center justify-center shadow-md border border-white/20 outline-none"
          >
            <Search className="w-4.5 h-4.5 text-[#1C1917]" strokeWidth={2.5} />
          </motion.button>
        </div>

        <div className="absolute -bottom-5 left-4 right-4 bg-white rounded-3xl p-4 shadow-[0_8px_30px_rgb(0,0,0,0.06)] border border-gray-100/50">
          <div className="flex justify-between items-start mb-2.5">
            <div className="flex flex-col min-w-0 pr-2">
              <h1 className="text-[20px] font-black text-[#1C1917] leading-tight uppercase tracking-tight truncate">
                {partnerNameFr}
              </h1>
              {partnerNameAr && (
                <p dir="auto" className="text-[14px] font-bold text-gray-400 mt-0.5 truncate">
                  {partnerNameAr}
                </p>
              )}
            </div>
            {ratingValue > 0 && (
              <div className="bg-gray-50 px-2 py-1.5 rounded-xl flex items-center gap-1 border border-gray-200 shrink-0">
                <Star className="w-3.5 h-3.5 text-[#C1121F] fill-[#C1121F]" />
                <span dir="ltr" className="font-black text-[#1C1917] text-[12px]">
                  {ratingValue.toFixed(1)}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-gray-100">
            <div className="flex items-center gap-1.5 shrink-0">
              <Clock
                className={`w-4 h-4 ${storeHours.isOpen ? 'text-emerald-500' : 'text-[#C1121F]'}`}
                strokeWidth={2.5}
              />
              <span className="text-[12px] font-bold text-[#1C1917] mt-0.5">
                {storeHours.label}
              </span>
            </div>
            <div className="w-1 h-1 bg-gray-300 rounded-full shrink-0" />
            <div className="flex items-center gap-1.5 truncate">
              <Bike
                className={`w-4 h-4 shrink-0 ${deliveryFee === 0 ? 'text-emerald-500' : 'text-gray-400'}`}
                strokeWidth={2.5}
              />
              <span
                dir="ltr"
                className={`text-[12px] font-bold mt-0.5 truncate ${
                  deliveryFee === 0 ? 'text-emerald-600' : 'text-[#1C1917]'
                }`}
              >
                {deliveryFee === 0 ? 'Livraison offerte' : `${deliveryFee.toFixed(3)} DT`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {!storeHours.isOpen && (
        <div className="mx-4 mt-10 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-900">
          <p className="text-[13px] font-black">{storeHours.label}</p>
          <p dir="rtl" className="text-[12px] font-bold text-rose-800 mt-0.5">
            المطعم مغلق حالياً — لا يمكن إضافة أصناف أو إرسال طلب حتى موعد الفتح.
          </p>
        </div>
      )}

      {closedNotice && (
        <div className="mx-4 mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-[12px] font-bold text-amber-900">
          {closedNotice}
        </div>
      )}

      <div
        className={`sticky top-0 bg-[#FAF8F5]/90 backdrop-blur-xl z-20 pt-10 pb-3 px-4 ${
          storeHours.isOpen ? 'mt-1' : 'mt-2'
        } border-b border-gray-200/50 shadow-sm`}
      >
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {categories.map((label) => {
            const isActive = activeCategory === label;
            return (
              <motion.button
                type="button"
                key={label}
                whileTap={{ scale: 0.95 }}
                onClick={async () => {
                  await triggerHaptic();
                  setActiveCategory(label);
                }}
                className={`shrink-0 px-4 py-2 rounded-full font-bold text-[13px] transition-all duration-300 outline-none ${
                  isActive
                    ? 'bg-[#1C1917] text-white shadow-md'
                    : 'bg-white text-gray-500 border border-gray-200 hover:bg-gray-50'
                }`}
              >
                {label}
              </motion.button>
            );
          })}
        </div>
      </div>

      <div className="px-4 mt-4 space-y-3">
        <AnimatePresence mode="popLayout">
          {filteredItems.map((item: MenuItem, index: number) => {
            const itemNameFr = toText(item.name_fr) || toText(item.name);
            const itemNameAr = toText(item.name_ar);
            const itemDescription = toText(item.description);
            const itemImage = toText(item.image_url);
            const itemPrice = Number(item.price ?? item.unit_price ?? 0);
            const itemDisabled = !storeHours.isOpen || item.is_available === false;
            return (
              <motion.button
                type="button"
                disabled={itemDisabled}
                layout
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.3, delay: index * 0.05 }}
                key={String(item.id)}
                onClick={() => handleOpenItem(item)}
                className={`w-full text-left bg-white rounded-3xl p-3 flex gap-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)] border border-gray-100 outline-none overflow-hidden transition-transform ${
                  itemDisabled
                    ? 'opacity-55 cursor-not-allowed'
                    : 'active:scale-[0.98] cursor-pointer'
                }`}
              >
                <div className="flex-1 py-1 pl-1 flex flex-col min-w-0">
                  <h3 className="text-[16px] font-black text-[#1C1917] leading-tight mb-1 truncate">
                    {itemNameFr}
                  </h3>
                  {itemNameAr && (
                    <p dir="auto" className="text-[13px] font-bold text-gray-400 mb-1.5 truncate">
                      {itemNameAr}
                    </p>
                  )}
                  {itemDescription && (
                    <p className="text-[12px] font-medium text-gray-400 line-clamp-2 leading-relaxed mb-3">
                      {itemDescription}
                    </p>
                  )}
                  <div className="mt-auto flex items-center gap-2">
                    <span
                      dir="ltr"
                      className="text-[15px] font-black text-[#1C1917] bg-gray-50 px-2.5 py-1 rounded-lg border border-gray-200"
                    >
                      {itemPrice.toFixed(3)} DT
                    </span>
                    {!storeHours.isOpen && (
                      <span className="text-[11px] font-bold text-rose-700">
                        {storeHours.label}
                      </span>
                    )}
                  </div>
                </div>

                <div className="relative w-[110px] h-[110px] shrink-0 rounded-[20px] overflow-hidden bg-gray-50">
                  <SmartImage
                    src={itemImage}
                    alt={itemNameFr}
                    className="w-full h-full object-cover"
                  />
                  <div
                    className={`absolute -bottom-2 -right-2 w-10 h-10 rounded-tl-[16px] flex items-center justify-center shadow-md ${
                      itemDisabled ? 'bg-gray-300' : 'bg-[#C1121F]'
                    }`}
                  >
                    <Plus className="w-5 h-5 text-white" strokeWidth={2.5} />
                  </div>
                </div>
              </motion.button>
            );
          })}
        </AnimatePresence>
      </div>

      {cartItemsCount > 0 && storeHours.isOpen && (
        <div className="fixed bottom-4 left-4 right-4 z-30">
          <button
            type="button"
            onClick={() => navigate('/checkout')}
            className="w-full h-14 px-5 rounded-2xl bg-[#1C1917] text-white font-black flex items-center justify-between shadow-xl"
          >
            <span>Voir le panier ({cartItemsCount})</span>
            <span dir="ltr">{cartTotal.toFixed(3)} DT</span>
          </button>
        </div>
      )}

      <MenuItemModal
        isOpen={Boolean(selectedItem && storeHours.isOpen)}
        onClose={() => setSelectedItem(null)}
        item={selectedItem}
      />
    </div>
  );
};

export default RestaurantMenu;
