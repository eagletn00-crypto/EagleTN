import React, { useMemo, useState } from 'react';
import {
  Bell,
  ChefHat,
  LogOut,
  Package,
  Settings,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { KitchenKDS } from './KitchenKDS';
import { FinancesTab } from '../components/tabs/FinancesTab';
import StockageTab from '../components/tabs/StockageTab';
import ParametresTab from '../components/tabs/ParametresTab';

export type PartnerTabKey = 'orders' | 'finances' | 'menu' | 'settings';

export interface PartnerDashboardProps {
  partnerId?: string;
  partnerName?: string;
  unreadNotificationsCount?: number;
  onOpenNotifications?: () => void;
  onLogout?: () => void | Promise<void>;
  initialTab?: PartnerTabKey;
}

interface NavItem {
  key: PartnerTabKey;
  label: string;
  headerTitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: readonly NavItem[] = [
  { key: 'orders', label: 'Commandes', headerTitle: 'Cuisine Live', icon: UtensilsCrossed },
  { key: 'finances', label: 'Finances', headerTitle: 'Portefeuille', icon: Wallet },
  { key: 'menu', label: 'Menu', headerTitle: 'Catalogue', icon: Package },
  { key: 'settings', label: 'Réglages', headerTitle: 'Réglages', icon: Settings },
] as const;

export const PartnerDashboard: React.FC<PartnerDashboardProps> = ({
  partnerId,
  partnerName,
  unreadNotificationsCount = 0,
  onOpenNotifications,
  onLogout,
  initialTab = 'orders',
}) => {
  const [activeTab, setActiveTab] = useState<PartnerTabKey>(initialTab);
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);

  const currentNav = useMemo<NavItem>(() => {
    return NAV_ITEMS.find((item) => item.key === activeTab) ?? NAV_ITEMS[0];
  }, [activeTab]);

  const handleLogoutClick = async (): Promise<void> => {
    if (!onLogout || isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-stone-900 flex flex-col">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E6E0D6]">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#9A742D] to-[#C59B47] text-white flex items-center justify-center shrink-0 shadow-xs">
              <ChefHat className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold tracking-wider uppercase text-[#9A742D] truncate">
                EAGLE TN • PARTNER{partnerName ? ` — ${partnerName}` : ''}
              </div>
              <h1 className="text-lg font-bold text-stone-900 leading-tight truncate">
                {currentNav.headerTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Notifications"
              className="relative w-10 h-10 rounded-xl bg-[#FAF8F5] hover:bg-stone-100 border border-[#E6E0D6] flex items-center justify-center text-stone-700 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#9A742D] text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                void handleLogoutClick();
              }}
              disabled={isLoggingOut}
              aria-label="Déconnexion"
              className="h-10 px-3 rounded-xl bg-[#FAF8F5] hover:bg-stone-100 border border-[#E6E0D6] flex items-center gap-1.5 text-xs font-semibold text-stone-700 disabled:opacity-50 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Quitter</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 pt-4 pb-20">
        
      {!partnerId && (
        <div className="mb-3 rounded-2xl border border-[#C1121F]/30 bg-[#FAF8F5] px-4 py-3 text-xs font-medium text-[#C1121F]">
          Identifiant boutique introuvable. Veuillez reconnecter votre compte partenaire.
        </div>
      )}
{activeTab === 'orders' && <KitchenKDS partnerId={partnerId} />}
        {activeTab === 'finances' && <FinancesTab partnerId={partnerId} />}
        {activeTab === 'menu' && <StockageTab />}
        {activeTab === 'settings' && <ParametresTab />}
      </main>

      <nav
        aria-label="Navigation principale partenaire"
        className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-[#E6E0D6]"
      >
        <div className="max-w-7xl mx-auto px-2 h-16 grid grid-cols-4 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`h-12 mx-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'text-[#9A742D] bg-[#FAF8F5]'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-[#9A742D]' : 'text-stone-500'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

export default PartnerDashboard;
