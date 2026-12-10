import React, { memo, useCallback, useRef } from 'react';
import { MapPin, ChevronDown, Bell, Search, SlidersHorizontal, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { useSearchStore } from '../store/useSearchStore';

export interface ClientHeaderProps {
  locationLabel?: string;
  onLocationClick?: () => void;
  onNotificationsClick?: () => void;
  unreadNotificationsCount?: number;
  onFilterClick?: () => void;
  activeFiltersCount?: number;
}

export const ClientHeader: React.FC<ClientHeaderProps> = memo(
  ({
    locationLabel,
    onLocationClick,
    onNotificationsClick,
    unreadNotificationsCount = 0,
    onFilterClick,
    activeFiltersCount = 0,
  }) => {
    const navigate = useNavigate();
    const { searchQuery, setSearchQuery } = useSearchStore();
    const searchInputRef = useRef<HTMLInputElement | null>(null);

    const triggerHaptic = useCallback(async (style: ImpactStyle = ImpactStyle.Light): Promise<void> => {
      try {
        await Haptics.impact({ style });
      } catch {
        // Safe no-op outside native Capacitor runtimes
      }
    }, []);

    const handleBrandClick = useCallback((): void => {
      void triggerHaptic(ImpactStyle.Light);
      navigate('/');
    }, [navigate, triggerHaptic]);

    const handleLocationPress = useCallback((): void => {
      void triggerHaptic(ImpactStyle.Light);
      onLocationClick?.();
    }, [onLocationClick, triggerHaptic]);

    const handleNotificationsPress = useCallback((): void => {
      void triggerHaptic(ImpactStyle.Light);
      if (onNotificationsClick) {
        onNotificationsClick();
      } else {
        navigate('/notifications');
      }
    }, [navigate, onNotificationsClick, triggerHaptic]);

    const handleSearchChange = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>): void => {
        setSearchQuery(e.target.value);
      },
      [setSearchQuery]
    );

    const handleClearSearch = useCallback((): void => {
      void triggerHaptic(ImpactStyle.Light);
      setSearchQuery('');
      searchInputRef.current?.focus();
    }, [setSearchQuery, triggerHaptic]);

    const handleFilterPress = useCallback((): void => {
      void triggerHaptic(ImpactStyle.Light);
      onFilterClick?.();
    }, [onFilterClick, triggerHaptic]);

    const trimmedLocation = locationLabel?.trim() ?? '';
    const hasValidLocation = trimmedLocation.length > 0;
    const resolvedLocationText = hasValidLocation ? trimmedLocation : 'Choisir une adresse';
    const hasActiveFilters = activeFiltersCount > 0;

    return (
      <header className="sticky top-0 z-30 w-full select-none bg-[#FAF8F5]/95 backdrop-blur-xl border-b border-[#1C1917]/[0.07] font-sans transition-colors">
        <div className="pt-[max(env(safe-area-inset-top),12px)] pb-3 px-4 flex flex-col gap-3">
          {/* Tier 1: Typographic Authority & Spatial Context */}
          <div className="flex items-start justify-between gap-3">
            {/* Left: Pure Typographic Brand Lockup + Spatial Location */}
            <div className="flex flex-col min-w-0 flex-1">
              <button
                type="button"
                aria-label="EAGLE TN Accueil"
                onClick={handleBrandClick}
                className="inline-flex items-baseline gap-1.5 w-fit cursor-pointer outline-none group active:opacity-80 transition-opacity focus-visible:ring-2 focus-visible:ring-[#C1121F]/35 rounded-md"
              >
                <span className="text-[28px] font-black tracking-[-0.04em] text-[#C1121F] leading-none">
                  EAGLE
                </span>
                <span className="text-[12px] font-extrabold tracking-[0.14em] text-[#1C1917]/75 uppercase leading-none">
                  TN
                </span>
              </button>

              {/* Immediate Spatial Context */}
              <button
                type="button"
                aria-label={
                  hasValidLocation
                    ? `Adresse de livraison : ${resolvedLocationText}`
                    : 'Choisir une adresse de livraison'
                }
                onClick={handleLocationPress}
                className="mt-1.5 inline-flex items-center gap-1.5 max-w-full w-fit cursor-pointer outline-none group focus-visible:ring-2 focus-visible:ring-[#C1121F]/35 rounded-md"
              >
                <MapPin
                  className="w-3.5 h-3.5 text-[#C1121F] shrink-0"
                  strokeWidth={2.4}
                  aria-hidden="true"
                />
                <span
                  className={`text-[13px] truncate transition-colors ${
                    hasValidLocation
                      ? 'font-semibold text-[#1C1917] group-hover:text-[#C1121F]'
                      : 'font-medium text-[#C1121F] underline decoration-[#C1121F]/30 underline-offset-4'
                  }`}
                >
                  {resolvedLocationText}
                </span>
                <ChevronDown
                  className="w-3.5 h-3.5 text-[#1C1917]/50 shrink-0 group-hover:translate-y-0.5 transition-transform"
                  strokeWidth={2.4}
                  aria-hidden="true"
                />
              </button>
            </div>

            {/* Right: Quiet Luxury Notification Trigger */}
            <button
              type="button"
              aria-label={
                unreadNotificationsCount > 0
                  ? `Notifications, ${unreadNotificationsCount} non lues`
                  : 'Notifications'
              }
              onClick={handleNotificationsPress}
              className="relative flex items-center justify-center w-10 h-10 rounded-full bg-white text-[#1C1917] border border-[#1C1917]/[0.08] shadow-[0_2px_8px_rgba(28,25,23,0.04)] hover:border-[#C1121F]/30 hover:text-[#C1121F] active:scale-95 transition-all shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#C1121F]/35"
            >
              <Bell className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute top-2 right-2.5 w-2 h-2 rounded-full bg-[#C1121F] ring-2 ring-white" />
              )}
            </button>
          </div>

          {/* Tier 2: Crisp, Decisive Search & Filter Surface */}
          <div className="relative flex items-center w-full h-11 rounded-[14px] bg-white border border-[#1C1917]/[0.09] shadow-[0_2px_10px_rgba(28,25,23,0.03)] focus-within:border-[#C1121F]/60 focus-within:ring-2 focus-within:ring-[#C1121F]/10 transition-all">
            <Search
              className="w-4 h-4 text-[#1C1917]/40 ml-3.5 shrink-0 pointer-events-none"
              strokeWidth={2.2}
              aria-hidden="true"
            />

            <input
              ref={searchInputRef}
              id="hero-search-input"
              type="text"
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder="On vous livre quoi aujourd'hui ?"
              aria-label="Rechercher sur EAGLE TN"
              className="w-full h-full px-3 bg-transparent text-[14px] font-medium text-[#1C1917] placeholder:text-[#1C1917]/40 outline-none"
            />

            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Effacer la recherche"
                className="p-1.5 text-[#1C1917]/40 hover:text-[#1C1917] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#C1121F]/35 rounded-lg"
              >
                <X className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
              </button>
            )}

            <span className="h-5 w-[1px] bg-[#1C1917]/[0.08] mx-1 shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={handleFilterPress}
              aria-label={
                hasActiveFilters
                  ? `Filtres, ${activeFiltersCount} actifs`
                  : 'Filtres'
              }
              className={`relative flex items-center justify-center h-full px-3.5 rounded-r-[13px] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#C1121F]/35 ${
                hasActiveFilters
                  ? 'bg-[#C1121F]/[0.07] text-[#C1121F]'
                  : 'text-[#1C1917]/65 hover:text-[#C1121F]'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
              {hasActiveFilters && (
                <span className="ml-1.5 text-[11px] font-extrabold text-[#C1121F] tabular-nums">
                  {activeFiltersCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>
    );
  }
);

ClientHeader.displayName = 'ClientHeader';

export default ClientHeader;
