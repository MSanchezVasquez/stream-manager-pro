import React from "react";
import {
  Trash2,
  Smartphone,
  AlertCircle,
  Clock,
  CheckCircle2,
  Info,
  UserX,
  UserCheck,
  RotateCw,
  Link2,
  Layers,
  Wallet,
  Receipt,
  MessageSquare,
} from "lucide-react";
import { Client, ClientSubscription } from "../../types";
import { getClientAccountHealth } from "../../utils/platformHelpers";
import {
  getComboSummaryStats,
  groupSubscriptionsByCombo,
} from "../../utils/comboHelpers";
import { ClientSubscriptionItem } from "./ClientSubscriptionItem";
import { useTranslation } from "../../utils/translations";

interface ClientCardProps {
  client: Client;
  visibleSubs: ClientSubscription[];
  health: ReturnType<typeof getClientAccountHealth>;
  hasActiveSubFilters: boolean;
  freeProfiles: any[];
  showPasswords: Record<string, boolean>;
  copiedField: string | null;
  onTogglePassword: (subId: string) => void;
  onCopy: (text: string, fieldId: string) => void;
  onStartInlineEdit?: (client: Client) => void;
  onOpenDrawer: (client: Client) => void;
  onDelete: (client: Client) => void;
  onReactivate?: (client: Client) => void;
  onNotifyWhatsApp: (sub: ClientSubscription) => void;
  onRenew?: (client: Client, sub?: ClientSubscription) => void;
  onRecordPayment?: (client: Client, sub: ClientSubscription) => void;
  onShowTicket?: (client: Client, sub: ClientSubscription) => void;
  onRenewCombo?: (client: Client, comboGroupId: string) => void;
  onRecordComboPayment?: (client: Client, comboSubs: ClientSubscription[]) => void;
  onShowComboTicket?: (client: Client, comboSubs: ClientSubscription[]) => void;
  onNotifyComboWhatsApp?: (client: Client, comboSubs: ClientSubscription[]) => void;
  onOpenPortal?: (client: Client) => void;
}

export const ClientCard: React.FC<ClientCardProps> = ({
  client,
  visibleSubs,
  health,
  hasActiveSubFilters,
  freeProfiles,
  showPasswords,
  copiedField,
  onTogglePassword,
  onCopy,
  onStartInlineEdit,
  onOpenDrawer,
  onDelete,
  onReactivate,
  onNotifyWhatsApp,
  onRenew,
  onRecordPayment,
  onShowTicket,
  onRenewCombo,
  onRecordComboPayment,
  onShowComboTicket,
  onNotifyComboWhatsApp,
  onOpenPortal,
}) => {
  const { t, resolvedLanguage } = useTranslation();
  const isEn = resolvedLanguage === "en";
  const groupedSubs = groupSubscriptionsByCombo(visibleSubs);

  return (
    <div className="p-5 rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-sm hover:border-slate-300 dark:hover:border-[#2D2D33] transition-all flex flex-col relative group">
      {/* Header */}
      <div className="mb-4 pb-3.5 border-b border-slate-100 dark:border-[#1F1F23] space-y-2.5">
        {/* Top Row: Avatar + Name + Header Actions */}
        <div className="flex items-center justify-between gap-2.5">
          <div
            onClick={() => onOpenDrawer(client)}
            className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer group/name"
            title={client.name}
          >
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white font-bold flex items-center justify-center text-xs shadow-md shadow-indigo-600/20 font-space shrink-0 group-hover/name:scale-105 transition-transform">
              {client.name.substring(0, 2).toUpperCase()}
            </div>
            <h3 className="font-bold text-base text-slate-900 dark:text-[#E4E4E7] group-hover/name:text-indigo-600 dark:group-hover/name:text-indigo-400 leading-tight font-space tracking-tight truncate transition-colors">
              {client.name}
            </h3>
          </div>

          {/* Card Header Actions */}
          <div className="flex items-center gap-1 shrink-0">
            {onOpenPortal && (
              <button
                type="button"
                onClick={() => onOpenPortal(client)}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  client.portalEnabled && client.portalToken
                    ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20"
                    : "text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-500/10"
                }`}
                title={
                  client.portalEnabled && client.portalToken
                    ? "Enlace público activo (clic para compartir o configurar)"
                    : "Crear enlace público de consulta"
                }
              >
                <Link2 className="w-3.5 h-3.5" />
              </button>
            )}
            {client.status === "inactive" && onReactivate && (
              <button
                onClick={() => onReactivate(client)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                title={t("clients.cardReactivateTooltip")}
              >
                <UserCheck className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={() => onDelete(client)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-500/10 transition-colors cursor-pointer"
              title={
                client.status === "active"
                  ? t("clients.cardDeactivateTooltip")
                  : t("clients.cardDeleteTooltip")
              }
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Sub-row: Health Status Badge and Phone + Profiles Count */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {/* Account Health Status Badge */}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0 ${health.badgeClass} select-none transition-all shadow-xs`}
            title={health.tooltip}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${health.dotClass} shrink-0`}
            />
            {health.level === "expired" && (
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-600 dark:text-red-400" />
            )}
            {(health.level === "near_expiration" ||
              health.level === "expiring_today") && (
              <Clock className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            {health.level === "healthy" && (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            )}
            {health.level === "no_profiles" && (
              <Info className="w-3.5 h-3.5 shrink-0 text-slate-400" />
            )}
            {health.level === "inactive" && (
              <UserX className="w-3.5 h-3.5 shrink-0 text-slate-400" />
            )}
            <span className="whitespace-nowrap">{health.label}</span>
          </span>

          {/* Phone and Profiles Count Side-by-Side - Guaranteed single line */}
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#94949E] whitespace-nowrap shrink-0">
            {client.phone && (
              <span className="inline-flex items-center gap-1.5 font-cascadia font-medium text-xs text-slate-600 dark:text-slate-300 shrink-0">
                <Smartphone className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>{client.phone}</span>
              </span>
            )}

            {client.phone && (
              <span className="text-slate-300 dark:text-slate-600 font-bold select-none shrink-0">
                •
              </span>
            )}

            <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-[#94949E] whitespace-nowrap shrink-0">
              <span className="font-cascadia font-bold text-slate-700 dark:text-slate-300">
                {visibleSubs.length}
              </span>
              <span>
                {visibleSubs.length === 1
                  ? t("clients.profileCountSingular")
                  : t("clients.profileCountPlural")}
              </span>
              {hasActiveSubFilters &&
                visibleSubs.length !== client.subscriptions.length && (
                  <span className="text-[10px] text-slate-400 dark:text-[#94949E] font-normal ml-0.5">
                    {t("clients.ofTotal", { total: client.subscriptions.length })}
                  </span>
                )}
            </span>
          </div>
        </div>
      </div>

      {/* Subscriptions list (grouped cleanly when comboGroupId exists) */}
      <div className="space-y-3 mb-2">
        {groupedSubs.map((entry) => {
          if (entry.kind === "single") {
            const sub = entry.sub;
            return (
              <ClientSubscriptionItem
                key={sub.id}
                sub={sub}
                clientName={client.name}
                clientPhone={client.phone}
                freeProfiles={freeProfiles}
                isPasswordVisible={!!showPasswords[sub.id]}
                onTogglePassword={() => onTogglePassword(sub.id)}
                copiedField={copiedField}
                onCopy={onCopy}
                onNotifyWhatsApp={onNotifyWhatsApp}
                onRecordPayment={
                  onRecordPayment ? (s) => onRecordPayment(client, s) : undefined
                }
                onShowTicket={
                  onShowTicket ? (s) => onShowTicket(client, s) : undefined
                }
              />
            );
          }

          const stats = getComboSummaryStats(entry.subs);
          return (
            <div
              key={`combo-${entry.comboGroupId}`}
              className="rounded-xl border border-indigo-500/25 dark:border-indigo-500/30 bg-slate-50/70 dark:bg-[#1A1A1E] overflow-hidden"
            >
              {/* Combo Header */}
              <div className="px-3.5 py-2.5 bg-indigo-500/[0.06] dark:bg-indigo-500/[0.08] border-b border-indigo-500/15 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {entry.comboName}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-[#94949E] shrink-0">
                      · {entry.subs.length}
                    </span>
                  </div>

                  {stats.totalPrice > 0 && (
                    <span className="text-xs font-cascadia font-bold tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                      S/ {stats.totalPrice.toFixed(2)}
                    </span>
                  )}
                </div>

                {stats.hasDebt && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                    <span>
                      {isEn
                        ? `Combo balance due: S/ ${stats.pendingBalance.toFixed(2)}`
                        : `Saldo del combo: S/ ${stats.pendingBalance.toFixed(2)}`}
                    </span>
                    {onRecordComboPayment && (
                      <button
                        type="button"
                        onClick={() => onRecordComboPayment(client, entry.subs)}
                        className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                      >
                        <Wallet className="w-3 h-3" />
                        <span>{isEn ? "Collect Combo" : "Cobrar combo"}</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Unified Combo Quick Actions */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {onNotifyComboWhatsApp && (
                    <button
                      type="button"
                      onClick={() => onNotifyComboWhatsApp(client, entry.subs)}
                      className="flex-1 py-1 px-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </button>
                  )}

                  {onShowComboTicket && (
                    <button
                      type="button"
                      onClick={() => onShowComboTicket(client, entry.subs)}
                      className="py-1 px-2.5 rounded-lg bg-slate-200/70 hover:bg-slate-200 dark:bg-[#25252E] dark:hover:bg-[#2E2E3A] text-slate-700 dark:text-slate-200 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0"
                      title={isEn ? "Combo Ticket" : "Ticket del combo"}
                    >
                      <Receipt className="w-3 h-3" />
                      <span>Ticket</span>
                    </button>
                  )}

                  {client.status === "active" && onRenewCombo && (
                    <button
                      type="button"
                      onClick={() => onRenewCombo(client, entry.comboGroupId)}
                      className="py-1 px-2.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0"
                      title={isEn ? "Renew full combo" : "Renovar combo completo"}
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>{isEn ? "Renew" : "Renovar"}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Member Subscriptions separated cleanly by hairline */}
              <div className="divide-y divide-slate-200/70 dark:divide-[#2D2D33]">
                {entry.subs.map((sub) => (
                  <ClientSubscriptionItem
                    key={sub.id}
                    sub={sub}
                    clientName={client.name}
                    clientPhone={client.phone}
                    freeProfiles={freeProfiles}
                    isPasswordVisible={!!showPasswords[sub.id]}
                    onTogglePassword={() => onTogglePassword(sub.id)}
                    copiedField={copiedField}
                    onCopy={onCopy}
                    onNotifyWhatsApp={onNotifyWhatsApp}
                    onRecordPayment={
                      onRecordPayment ? (s) => onRecordPayment(client, s) : undefined
                    }
                    onShowTicket={
                      onShowTicket ? (s) => onShowTicket(client, s) : undefined
                    }
                    isComboMember
                  />
                ))}
              </div>
            </div>
          );
        })}

        {visibleSubs.length === 0 && (
          <div className="py-4 px-3 text-center text-xs text-slate-400 dark:text-[#94949E] rounded-xl border border-dashed border-slate-200 dark:border-[#2D2D33]">
            {t("clients.noMatchingProfiles")}
          </div>
        )}
      </div>

      {/* Card Footer: Renew Client Button */}
      {client.status === "active" && onRenew && (
        <div className="mt-auto pt-2.5 border-t border-slate-100 dark:border-[#1F1F23]">
          <button
            type="button"
            onClick={() => onRenew(client)}
            className="w-full py-2 px-3 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-emerald-500/20 shadow-xs"
            title={t("clients.renewTooltip")}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>{t("clients.renew")}</span>
          </button>
        </div>
      )}
    </div>
  );
};
