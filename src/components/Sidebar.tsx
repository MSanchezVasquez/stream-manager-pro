import React, { useMemo, useRef, useLayoutEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  UserX,
  Truck,
  Sparkles,
  BellRing,
  MessageSquareText,
  ExternalLink,
  PlusCircle,
  Wallet,
} from 'lucide-react';

import { useDataStore } from '../store/dataStore';
import { useTranslation } from '../utils/translations';
import { PWAInstallButton } from './common/PWAInstallButton';
import { getTotalReceivables } from '../utils/financeHelpers';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onOpenAddClientModal: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  onOpenAddClientModal,
}) => {
  const { clients, suppliers, freeProfiles } = useDataStore();
  const { t, resolvedLanguage } = useTranslation();

  const asideRef = useRef<HTMLElement>(null);
  const [stickyTop, setStickyTop] = useState<number | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      if (!asideRef.current) return;
      const rect = asideRef.current.getBoundingClientRect();
      const currentScroll = window.scrollY || window.pageYOffset || 0;
      const initialTop = Math.round(rect.top + currentScroll);
      if (initialTop > 0) {
        setStickyTop(initialTop);
      }
    };

    measure();
    window.addEventListener('resize', measure);
    const timeout = setTimeout(measure, 50);

    return () => {
      window.removeEventListener('resize', measure);
      clearTimeout(timeout);
    };
  }, []);

  const { activeClientsCount, inactiveClientsCount } = useMemo(() => {
    return {
      activeClientsCount: clients.filter((c) => c.status === 'active').length,
      inactiveClientsCount: clients.filter((c) => c.status === 'inactive')
        .length,
    };
  }, [clients]);

  const suppliersCount = useMemo(() => suppliers.length, [suppliers]);

  const freeProfilesCount = useMemo(
    () => freeProfiles.reduce((sum, p) => sum + p.quantity, 0),
    [freeProfiles],
  );

  const debtCount = useMemo(
    () => getTotalReceivables(clients).debtorSubscriptionsCount,
    [clients],
  );

  const menuItems = [
    {
      id: 'dashboard',
      label: resolvedLanguage === 'en' ? 'Overview' : 'Resumen General',
      icon: LayoutDashboard,
      badge: null,
      badgeColor: '',
    },
    {
      id: 'clients_active',
      label: t('nav.activeClients'),
      icon: Users,
      badge: activeClientsCount,
      badgeColor: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
    },
    {
      id: 'clients_inactive',
      label: t('nav.inactiveClients'),
      icon: UserX,
      badge: inactiveClientsCount,
      badgeColor: 'bg-slate-100 text-slate-600 dark:bg-[#25252D] dark:text-slate-400',
    },
    {
      id: 'suppliers',
      label: t('nav.suppliers'),
      icon: Truck,
      badge: suppliersCount,
      badgeColor: 'bg-[#c9c918]/15 text-[#7a7a08] dark:bg-[#c9c918]/20 dark:text-[#dada28]',
    },
    {
      id: 'free_profiles',
      label: t('nav.freeProfiles'),
      icon: Sparkles,
      badge: freeProfilesCount,
      badgeColor: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400',
    },
    {
      id: 'finance',
      label: resolvedLanguage === 'en' ? 'Cash & Payments' : 'Caja y Cobros',
      icon: Wallet,
      badge: debtCount > 0 ? debtCount : null,
      badgeColor: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400',
    },
    {
      id: 'alerts',
      label: t('nav.alertsWhatsapp'),
      icon: BellRing,
      badge: null,
      badgeColor: '',
    },
    {
      id: 'templates',
      label: t('nav.messageTemplates'),
      icon: MessageSquareText,
      badge: null,
      badgeColor: '',
    },
    {
      id: 'links',
      label: t('nav.quickLinks'),
      icon: ExternalLink,
      badge: null,
      badgeColor: '',
    },
  ];

  return (
    <aside
      ref={asideRef}
      style={{
        top: stickyTop !== null ? `${stickyTop}px` : '132px',
      }}
      className="hidden lg:block shrink-0 w-64 xl:w-70 sticky z-30 self-start transition-none"
    >
      <div
        style={{
          maxHeight:
            stickyTop !== null
              ? `calc(100vh - ${stickyTop + 16}px)`
              : 'calc(100vh - 148px)',
        }}
        className="flex flex-col space-y-3.5 overflow-y-auto pr-1 scrollbar-thin"
      >
        {/* Header & Primary Action Button */}
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#94949E] px-1 block mb-2 font-space">
            {resolvedLanguage === 'en' ? 'NAVIGATION MENU' : 'MENÚ DE NAVEGACIÓN'}
          </span>
          <button
            type="button"
            onClick={onOpenAddClientModal}
            className="w-full py-2.5 px-4 rounded-xl bg-[#1A1A1A] hover:bg-black active:bg-black text-white dark:bg-white dark:hover:bg-slate-200 dark:active:bg-slate-300 dark:text-slate-950 font-bold text-xs shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer select-none active:scale-[0.99]"
          >
            <PlusCircle className="w-4 h-4 shrink-0 text-white dark:text-slate-950" />
            <span>{t('nav.newClientService')}</span>
          </button>
        </div>

        {/* Navigation Menu Card */}
        <div className="p-2.5 rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-xs">
          <nav className="flex flex-col space-y-1">
            {menuItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs sm:text-sm transition-colors cursor-pointer select-none ${
                    isActive
                      ? 'bg-slate-900/5 dark:bg-white/10 text-slate-900 dark:text-white font-bold border border-slate-300/80 dark:border-white/15 shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1A1A1E] hover:text-slate-900 dark:hover:text-white font-medium'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        isActive
                          ? 'text-slate-900 dark:text-white'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </div>

                  {item.badge !== null && (typeof item.badge === 'number' ? item.badge > 0 : Boolean(item.badge)) && (
                    <span
                      className={`px-2 py-0.5 text-[11px] font-bold rounded-full shrink-0 transition-colors ${
                        isActive
                          ? 'bg-[#1A1A1A] dark:bg-white text-white dark:text-slate-950'
                          : item.badgeColor
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Botón de instalación PWA para escritorio */}
          <div className="pt-2">
            <PWAInstallButton variant="sidebar" />
          </div>
        </div>
      </div>
    </aside>
  );
};
