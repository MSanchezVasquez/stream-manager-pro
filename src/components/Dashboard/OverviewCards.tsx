import React, { useEffect, useRef } from 'react';
import { Users, Tv, AlertTriangle, Truck, Sparkles } from 'lucide-react';
import { useDataStore } from '../../store/dataStore';
import { getDaysRemaining } from '../../utils/platformHelpers';
import { useTranslation } from '../../utils/translations';
import { CardInfoTooltip } from '../common/CardInfoTooltip';
import gsap from 'gsap';

export const OverviewCards: React.FC<{
  onNavigateTab: (tab: string) => void;
}> = ({ onNavigateTab }) => {
  const { t, resolvedLanguage } = useTranslation();
  const isEn = resolvedLanguage === 'en';
  const { clients, suppliers, freeProfiles } = useDataStore();
  const containerRef = useRef<HTMLDivElement>(null);

  const activeClients = clients.filter((c) => c.status === 'active');
  const totalActiveClients = activeClients.length;

  const totalActiveSubs = activeClients.reduce(
    (acc, c) =>
      acc + c.subscriptions.filter((s) => s.status === 'active').length,
    0,
  );

  const upcomingExpirations =
    activeClients.reduce((acc, c) => {
      const warningSubs = c.subscriptions.filter((s) => {
        const days = getDaysRemaining(s.cutDate);
        return days <= 5;
      });
      return acc + warningSubs.length;
    }, 0) +
    suppliers.reduce((acc, s) => {
      const warningAccs = (s.accounts || []).filter((a) => {
        if (!a.expirationDate) return false;
        const days = getDaysRemaining(a.expirationDate);
        return days <= 5;
      });
      return acc + warningAccs.length;
    }, 0);

  const totalSuppliers = suppliers.length;
  const totalFreeProfiles = freeProfiles.reduce(
    (acc, p) => acc + p.quantity,
    0,
  );

  useEffect(() => {
    if (containerRef.current) {
      gsap.fromTo(
        containerRef.current.children,
        { y: 20, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.5, stagger: 0.08, ease: 'power2.out' },
      );
    }
  }, [totalActiveClients, totalActiveSubs, upcomingExpirations, totalSuppliers, totalFreeProfiles]);

  const cards = [
    {
      title: t('dash.activeClientsTitle'),
      description: isEn
        ? 'Total active clients currently registered with at least one running subscription.'
        : 'Total de clientes activos que mantienen suscripciones vigentes en este momento.',
      accentDot: 'bg-blue-500',
      value: totalActiveClients,
      icon: Users,
      color: 'from-blue-500/20 to-indigo-500/5 text-blue-500',
      borderColor: 'border-blue-500/30',
      iconBg: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
      tab: 'clients_active',
    },
    {
      title: t('dash.activeSubsTitle'),
      description: isEn
        ? 'Combined count of active streaming services or profiles assigned across all active clients.'
        : 'Cantidad total de servicios o pantallas contratadas y activas entre todos tus clientes.',
      accentDot: 'bg-indigo-500',
      value: totalActiveSubs,
      icon: Tv,
      color: 'from-indigo-500/20 to-purple-500/5 text-indigo-500',
      borderColor: 'border-indigo-500/30',
      iconBg: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
      tab: 'clients_active',
    },
    {
      title: t('dash.upcomingExpirationsTitle'),
      description: isEn
        ? 'Client subscriptions and supplier master accounts expiring within 5 days or already overdue.'
        : 'Suscripciones de clientes y cuentas de proveedores que vencen en 5 días o menos, o ya vencidas.',
      accentDot: 'bg-slate-600 dark:bg-slate-300',
      value: upcomingExpirations,
      icon: AlertTriangle,
      color: 'from-slate-500/15 to-slate-500/5 text-slate-800 dark:text-slate-200',
      borderColor: 'border-slate-200 dark:border-[#2D2D33]',
      iconBg: 'bg-slate-100 dark:bg-[#202026] text-slate-900 dark:text-white border border-slate-200/80 dark:border-[#2D2D35]',
      tab: 'alerts',
    },
    {
      title: t('dash.registeredSuppliersTitle'),
      description: isEn
        ? 'Registered streaming suppliers where you manage master accounts, slots, and purchase costs.'
        : 'Proveedores registrados en tu directorio para controlar cuentas maestras, cupos y costos.',
      accentDot: 'bg-[#c9c918]',
      value: totalSuppliers,
      icon: Truck,
      color: 'from-[#c9c918]/25 to-[#c9c918]/5 text-[#c9c918]',
      borderColor: 'border-[#c9c918]/30',
      iconBg: 'bg-[#c9c918]/15 text-[#7a7a08] dark:text-[#dada28]',
      tab: 'suppliers',
    },
    {
      title: t('dash.freeProfilesTitle'),
      description: isEn
        ? 'Available profile slots in stock ready to be assigned quickly to new or existing clients.'
        : 'Total de cupos o perfiles disponibles en inventario listos para asignar a clientes.',
      accentDot: 'bg-sky-500',
      value: totalFreeProfiles,
      icon: Sparkles,
      color: 'from-sky-500/20 to-cyan-500/5 text-sky-500',
      borderColor: 'border-sky-500/30',
      iconBg: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
      tab: 'free_profiles',
    },
  ];

  return (
    <div
      ref={containerRef}
      className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4 mb-6 sm:mb-8"
    >
      {cards.map((card, idx) => {
        const Icon = card.icon;
        return (
          <div
            key={idx}
            onClick={() => onNavigateTab(card.tab)}
            className="cursor-pointer p-3.5 sm:p-4 rounded-xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-sm hover:border-[#2D2D33] transition-all transform hover:-translate-y-0.5 relative overflow-hidden group flex flex-col justify-between min-h-[96px] sm:min-h-[108px]"
          >
            <div
              className={`absolute -right-4 -bottom-4 w-20 h-20 rounded-full bg-linear-to-br ${card.color} blur-2xl group-hover:scale-150 transition-transform`}
            />
            <div className="flex items-start justify-between gap-1.5 mb-2 min-h-[28px] sm:min-h-[32px]">
              <span className="text-[10px] sm:text-xs font-semibold text-slate-500 dark:text-[#94949E] uppercase tracking-wider font-space line-clamp-2 leading-tight min-w-0 flex-1">
                {card.title}
              </span>
              <CardInfoTooltip
                title={card.title}
                description={card.description}
                accentColorClass={card.accentDot}
              >
                <div
                  className={`p-1.5 sm:p-2 rounded-lg sm:rounded-xl shrink-0 transition-transform duration-150 hover:scale-110 ${card.iconBg}`}
                >
                  <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
              </CardInfoTooltip>
            </div>
            <div
              className="font-bold text-slate-900 dark:text-[#E4E4E7] font-cascadia truncate text-xl sm:text-2xl mt-auto"
              title={String(card.value)}
            >
              {card.value}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default OverviewCards;
