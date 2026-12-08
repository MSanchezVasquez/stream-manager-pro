import React, { useState, useEffect, lazy, Suspense } from 'react';
import { useAuthStore } from '../store/authStore';
import { useDataStore } from '../store/dataStore';
import { useVaultStore } from '../store/vaultStore';
import { useSettingsStore } from '../store/settingsStore';
import { getTodayISODate } from '../utils/financeHelpers';
import {
  buildDailySummaryMetrics,
  buildDailySummaryNotification,
  getBrowserNotificationPermission,
  isScheduledTimeReached,
  triggerLocalPushNotification,
} from '../utils/dailyNotificationScheduler';

import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { Sidebar } from './Sidebar';
import { FloatingSidebarDrawer } from './FloatingSidebarDrawer';
import { MobileBottomNav } from './MobileBottomNav';
import { FullScreenAppLoader, CircularSpinner } from './common/LoadingSpinners';
import { Menu } from 'lucide-react';
import { Client } from '../types';

// Core Dashboard components (statically imported for instant render and zero chunk fetch failures)
import { OverviewCards } from './Dashboard/OverviewCards';
import { PlatformDistributionChart } from './Dashboard/PlatformDistributionChart';
import { ExpirationAlerts } from './Dashboard/ExpirationAlerts';
import { FinancialAndActivitySummary } from './Dashboard/FinancialAndActivitySummary';

// Lazy-loaded secondary components for code splitting
const ClientList = lazy(() =>
  import('./Clients/ClientList').then((m) => ({
    default: m.ClientList,
  })),
);
const SupplierList = lazy(() =>
  import('./Suppliers/SupplierList').then((m) => ({
    default: m.SupplierList,
  })),
);
const FreeProfilesList = lazy(() =>
  import('./Profiles/FreeProfilesList').then((m) => ({
    default: m.FreeProfilesList,
  })),
);
const QuickLinksView = lazy(() =>
  import('./Links/QuickLinksView').then((m) => ({
    default: m.QuickLinksView,
  })),
);
const FinanceView = lazy(() =>
  import('./Finance/FinanceView').then((m) => ({
    default: m.FinanceView,
  })),
);
const MessageTemplatesView = lazy(() =>
  import('./Templates/MessageTemplatesView').then((m) => ({
    default: m.MessageTemplatesView,
  })),
);
const UserProfile = lazy(() =>
  import('./Profiles/UserProfile').then((m) => ({
    default: m.UserProfile,
  })),
);
const ClientModal = lazy(() =>
  import('./Clients/ClientModal').then((m) => ({
    default: m.ClientModal,
  })),
);
const AuthModal = lazy(() =>
  import('./Auth/AuthModal').then((m) => ({
    default: m.AuthModal,
  })),
);
const VaultUnlockModal = lazy(() =>
  import('./Vault/VaultUnlockModal').then((m) => ({
    default: m.VaultUnlockModal,
  })),
);
const SettingsModal = lazy(() =>
  import('./Settings/SettingsModal').then((m) => ({
    default: m.SettingsModal,
  })),
);
const SetAccountPasswordModal = lazy(() =>
  import('./Auth/SetAccountPasswordModal').then((m) => ({
    default: m.SetAccountPasswordModal,
  })),
);
const AIAssistantModal = lazy(() =>
  import('./AIAssistant/AIAssistantModal').then((m) => ({
    default: m.AIAssistantModal,
  })),
);
const DeliveryTicketModal = lazy(() =>
  import('./common/DeliveryTicketModal').then((m) => ({
    default: m.DeliveryTicketModal,
  })),
);

function useDelayedLoading(isLoading: boolean, delay = 400): boolean {
  const [showLoader, setShowLoader] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setShowLoader(false);
      return;
    }
    const timer = setTimeout(() => setShowLoader(true), delay);
    return () => clearTimeout(timer);
  }, [isLoading, delay]);

  return showLoader;
}

export const AuthenticatedApp: React.FC = () => {
  const { user } = useAuthStore();
  const { loading: dataLoading, subscribeToData, clients, suppliers } = useDataStore();
  const {
    dailySummaryEnabled,
    dailySummaryTime,
    lastDailySummaryDate,
    setLastDailySummaryDate,
    getResolvedLanguage,
  } = useSettingsStore();
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isClientModalOpen, setIsClientModalOpen] = useState<boolean>(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState<boolean>(false);
  const [isVaultModalOpen, setIsVaultModalOpen] = useState<boolean>(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
  const [isSetPasswordModalOpen, setIsSetPasswordModalOpen] = useState<boolean>(false);
  const [savedTicketClient, setSavedTicketClient] = useState<Client | null>(null);

  const handleToggleSidebar = () => {
    setIsMobileDrawerOpen((prev) => !prev);
  };

  useEffect(() => {
    const unsubData = subscribeToData(user?.uid || null);
    return () => unsubData();
  }, [user?.uid, subscribeToData]);

  useEffect(() => {
    if (user?.uid) {
      useVaultStore.getState().checkVaultStatus(user.uid);
    }
  }, [user?.uid]);

  // Programador diario local (PWA): dispara el resumen del día una vez al día desde la hora configurada
  useEffect(() => {
    if (dataLoading || !dailySummaryEnabled) return;
    if (getBrowserNotificationPermission() !== 'granted') return;

    const checkAndNotify = async () => {
      const todayISO = getTodayISODate();
      if (useSettingsStore.getState().lastDailySummaryDate === todayISO) return;
      if (!isScheduledTimeReached(dailySummaryTime)) return;

      const metrics = buildDailySummaryMetrics(clients, suppliers);
      const { title, body } = buildDailySummaryNotification(
        metrics,
        getResolvedLanguage(),
      );
      setLastDailySummaryDate(todayISO);
      await triggerLocalPushNotification(title, body);
    };

    checkAndNotify();
    const interval = window.setInterval(checkAndNotify, 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkAndNotify();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    dataLoading,
    dailySummaryEnabled,
    dailySummaryTime,
    lastDailySummaryDate,
    clients,
    suppliers,
    getResolvedLanguage,
    setLastDailySummaryDate,
  ]);

  // Transición suave al cambiar de pestaña
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [activeTab]);

  // Cambio automático a clientes si hay búsqueda global
  useEffect(() => {
    if (!searchQuery) return;
    if (activeTab !== 'clients_active' && activeTab !== 'clients_inactive') {
      setActiveTab('clients_active');
    }
  }, [searchQuery]);

  const showDataLoader = useDelayedLoading(dataLoading);

  if (dataLoading) {
    return showDataLoader ? (
      <FullScreenAppLoader message="Cargando base de datos de cuentas y clientes..." />
    ) : null;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0A0A0C] text-slate-900 dark:text-[#E4E4E7] font-sans transition-colors duration-300 flex flex-col">
      {/* Top Navbar */}
      <Navbar
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        onToggleSidebar={handleToggleSidebar}
        onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
      />

      {/* Floating Sidebar Drawer (ONLY for Tablet & Mobile, does not push content) */}
      <FloatingSidebarDrawer
        isOpen={isMobileDrawerOpen}
        onClose={() => setIsMobileDrawerOpen(false)}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenAddClientModal={() => setIsClientModalOpen(true)}
      />

      {/* Main Container */}
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 lg:pb-8 flex flex-col relative">
        {/* Mobile / Tablet Quick Sticky Action Bar - stays fixed under navbar while scrolling */}
        {activeTab !== 'profile' && (
          <div className="lg:hidden sticky top-[92px] sm:top-[100px] z-20 py-1.5 px-0.5 mb-2.5 -mt-1 bg-slate-50/95 dark:bg-[#0A0A0C]/95 backdrop-blur-md flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-[#1F1F24]/70">
            <button
              type="button"
              onClick={() => setIsMobileDrawerOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-[#1A1A1A] hover:bg-black active:bg-black text-white dark:bg-white dark:hover:bg-slate-200 dark:active:bg-slate-300 dark:text-slate-950 shadow-xs transition-all cursor-pointer flex items-center gap-2 shrink-0 active:scale-95 font-bold"
              title="Abrir menú de navegación"
              aria-label="Abrir menú de navegación"
            >
              <Menu className="w-4 h-4 text-white dark:text-slate-950" />
              <span className="text-xs font-bold font-space uppercase tracking-wider">
                Menú
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsClientModalOpen(true)}
              className="text-xs font-bold text-slate-900 dark:text-white hover:text-black dark:hover:text-white px-3 py-1.5 rounded-xl bg-slate-900/5 dark:bg-white/10 border border-slate-300 dark:border-white/15 cursor-pointer active:scale-95 transition-all shadow-xs"
            >
              + Nuevo Cliente
            </button>
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-4 lg:gap-6 items-start flex-1 w-full min-h-[calc(100vh-22rem)]">
          {/* Static Navigation Sidebar for Laptop & Desktop */}
          {activeTab !== 'profile' && (
            <Sidebar
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              onOpenAddClientModal={() => setIsClientModalOpen(true)}
            />
          )}

          {/* Tab Views with CSS GPU-accelerated fade-in */}
          <div
            key={activeTab}
            className={`flex-1 min-w-0 w-full flex flex-col ${searchQuery.trim() ? '' : 'animate-fade-in'}`}
          >
            <Suspense
              fallback={
                <div className="flex items-center justify-center p-12 min-h-[300px]">
                  <CircularSpinner size={32} className="text-indigo-600 dark:text-indigo-400" />
                </div>
              }
            >
              {activeTab === 'dashboard' && (
                <div className="space-y-8">
                  <OverviewCards onNavigateTab={(tab) => setActiveTab(tab)} />
                  <FinancialAndActivitySummary
                    onNavigateTab={(tab) => setActiveTab(tab)}
                    onOpenAddClientModal={() => setIsClientModalOpen(true)}
                  />
                  <ExpirationAlerts />
                  <PlatformDistributionChart />
                </div>
              )}

              {activeTab === 'profile' && <UserProfile />}

              {activeTab === 'clients_active' && (
                <ClientList
                  statusFilter="active"
                  globalSearchQuery={searchQuery}
                  onSwitchTab={setActiveTab}
                />
              )}

              {activeTab === 'clients_inactive' && (
                <ClientList
                  statusFilter="inactive"
                  globalSearchQuery={searchQuery}
                  onSwitchTab={setActiveTab}
                />
              )}

              {activeTab === 'suppliers' && <SupplierList />}

              {activeTab === 'free_profiles' && <FreeProfilesList />}

              {activeTab === 'finance' && <FinanceView />}

              {activeTab === 'alerts' && <ExpirationAlerts />}

              {activeTab === 'templates' && <MessageTemplatesView />}

              {activeTab === 'links' && <QuickLinksView />}
            </Suspense>
          </div>
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar (Fixed at bottom on Mobile & Tablet) */}
      <MobileBottomNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenMobileDrawer={() => setIsMobileDrawerOpen(true)}
        onOpenAddClientModal={() => setIsClientModalOpen(true)}
      />

      {/* Footer */}
      <Footer onNavigateTab={(tab) => setActiveTab(tab)} />

      {/* AI Voice & Chatbot Assistant (Bottom Right) */}
      <Suspense fallback={null}>
        <AIAssistantModal
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onOpenAddClientModal={() => setIsClientModalOpen(true)}
          onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
        />
      </Suspense>

      {/* Modals with Suspense */}
      <Suspense fallback={null}>
        {isClientModalOpen && (
          <ClientModal
            isOpen={isClientModalOpen}
            onClose={() => setIsClientModalOpen(false)}
            onSavedShowTicket={(savedClient) => setSavedTicketClient(savedClient)}
          />
        )}

        {savedTicketClient && (
          <DeliveryTicketModal
            isOpen={!!savedTicketClient}
            onClose={() => setSavedTicketClient(null)}
            client={savedTicketClient}
            subscriptions={savedTicketClient.subscriptions}
            mode="delivery"
          />
        )}

        {isAuthModalOpen && (
          <AuthModal
            isOpen={isAuthModalOpen}
            onClose={() => setIsAuthModalOpen(false)}
          />
        )}

        {isVaultModalOpen && (
          <VaultUnlockModal
            isOpen={isVaultModalOpen}
            onClose={() => setIsVaultModalOpen(false)}
            allowSkip={true}
          />
        )}

        {isSettingsModalOpen && (
          <SettingsModal
            isOpen={isSettingsModalOpen}
            onClose={() => setIsSettingsModalOpen(false)}
            onOpenVaultModal={() => {
              setIsSettingsModalOpen(false);
              setIsVaultModalOpen(true);
            }}
            onOpenSetPasswordModal={() => {
              setIsSettingsModalOpen(false);
              setIsSetPasswordModalOpen(true);
            }}
          />
        )}

        {isSetPasswordModalOpen && (
          <SetAccountPasswordModal
            isOpen={isSetPasswordModalOpen}
            onClose={() => setIsSetPasswordModalOpen(false)}
          />
        )}
      </Suspense>
    </div>
  );
};
