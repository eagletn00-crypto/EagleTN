import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import ClientHeader from '../ClientHeader';
import BottomNavigation from '../BottomNavigation';
import { useCartStore } from '../../store/useCartStore';
import { useAppStore } from '../../store/useAppStore';
import { capturePreciseGPS } from '../../lib/capturePreciseGPS';
import { formatCoordsToAddress } from '../../lib/reverseGeocode';

export const ClientLayout: React.FC = memo(() => {
  const navigate = useNavigate();
  const location = useLocation();
  const locatingLockRef = useRef(false);
  const [isLocating, setIsLocating] = useState(false);

  const deliveryAddress = useCartStore((s) => s.deliveryAddress);
  const setAddress = useCartStore((s) => s.setAddress);

  const customerAddress = useAppStore((s) => s.customerAddress);
  const setCustomerAddress = useAppStore((s) => s.setCustomerAddress);
  const currentOrder = useAppStore((s) => s.currentOrder);

  const locationLabel = useMemo(() => {
    if (isLocating) return 'Localisation en cours...';
    const candidate = deliveryAddress?.trim() || customerAddress?.trim();
    return candidate && candidate.length > 0 ? candidate : undefined;
  }, [isLocating, deliveryAddress, customerAddress]);

  const activeOrderBadgeCount = useMemo(() => {
    if (!currentOrder) return 0;
    const status = String((currentOrder as { status?: unknown }).status ?? '').toLowerCase();
    return status !== '' && status !== 'delivered' && status !== 'cancelled' ? 1 : 0;
  }, [currentOrder]);

  const activeFiltersCount = useMemo(() => {
    const params = new URLSearchParams(location.search);
    let count = 0;
    if (params.get('category')) count += 1;
    if (params.get('sort')) count += 1;
    if (params.get('freeDelivery') === '1') count += 1;
    return count;
  }, [location.search]);

  const handleLocationClick = useCallback(async () => {
    if (locatingLockRef.current) return;
    locatingLockRef.current = true;
    setIsLocating(true);

    try {
      const coords = await capturePreciseGPS();
      const resolvedLabel = await formatCoordsToAddress(coords.lat, coords.lng);
      const label =
        resolvedLabel?.trim() ||
        `Position GPS (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})`;

      setAddress(label, coords);
      setCustomerAddress(label);
    } catch {
      navigate('/checkout');
    } finally {
      locatingLockRef.current = false;
      setIsLocating(false);
    }
  }, [navigate, setAddress, setCustomerAddress]);

  const handleFilterClick = useCallback(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('filters') === 'open') {
      params.delete('filters');
    } else {
      params.set('filters', 'open');
    }
    navigate(`${location.pathname}${params.toString() ? `?${params.toString()}` : ''}`);
  }, [location.pathname, location.search, navigate]);

  const handleNotificationsClick = useCallback(() => {
    navigate('/orders');
  }, [navigate]);

  return (
    <div className="relative w-full min-h-[100dvh] flex flex-col bg-[var(--color-surface-base)] font-sans">
      <ClientHeader
        locationLabel={locationLabel}
        onLocationClick={() => {
          void handleLocationClick();
        }}
        onNotificationsClick={handleNotificationsClick}
        unreadNotificationsCount={activeOrderBadgeCount}
        onFilterClick={handleFilterClick}
        activeFiltersCount={activeFiltersCount}
      />

      <main className="flex-1 flex flex-col w-full relative">
        <Outlet />
      </main>

      <BottomNavigation />
    </div>
  );
});

ClientLayout.displayName = 'ClientLayout';
export default ClientLayout;
