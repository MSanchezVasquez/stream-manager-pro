import React from "react";
import {
  Mail,
  Key,
  Eye,
  EyeOff,
  Copy,
  Check,
  MessageSquare,
  Wallet,
  Receipt,
} from "lucide-react";
import { ClientSubscription } from "../../types";
import {
  getPlatformConfig,
  getPlatformBadgeProps,
  formatCutDateStatus,
  getPlatformDisplayName,
  getDaysDifference,
  formatSubscriptionPeriod,
} from "../../utils/platformHelpers";
import {
  getPaymentMethodLabel,
  getSubPaymentInfo,
} from "../../utils/financeHelpers";
import { PlatformIcon } from "../common/PlatformIcon";
import { useTranslation } from "../../utils/translations";

interface ClientSubscriptionItemProps {
  sub: ClientSubscription;
  clientName: string;
  clientPhone?: string;
  freeProfiles: any[];
  isPasswordVisible: boolean;
  onTogglePassword: () => void;
  copiedField: string | null;
  onCopy: (text: string, fieldId: string) => void;
  onNotifyWhatsApp: (sub: ClientSubscription) => void;
  onRecordPayment?: (sub: ClientSubscription) => void;
  onShowTicket?: (sub: ClientSubscription) => void;
  isComboMember?: boolean;
}

export const ClientSubscriptionItem: React.FC<ClientSubscriptionItemProps> = ({
  sub,
  clientName,
  clientPhone,
  freeProfiles,
  isPasswordVisible,
  onTogglePassword,
  copiedField,
  onCopy,
  onNotifyWhatsApp,
  onRecordPayment,
  onShowTicket,
  isComboMember = false,
}) => {
  const { t, resolvedLanguage } = useTranslation();
  const isEn = resolvedLanguage === "en";
  const platConfig = getPlatformConfig(sub.serviceName);
  const badgeProps = getPlatformBadgeProps(platConfig);
  const statusInfo = formatCutDateStatus(sub.cutDate, resolvedLanguage);
  const paymentInfo = getSubPaymentInfo(sub);
  const durationLabel = formatSubscriptionPeriod(
    sub.periodUnit,
    sub.periodValue,
    sub.periodDays ||
      (sub.hireDate && sub.cutDate
        ? getDaysDifference(sub.hireDate, sub.cutDate)
        : 30),
    resolvedLanguage,
  );

  return (
    <div
      className={
        isComboMember
          ? "p-3.5 space-y-2 relative"
          : "p-3.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50/70 dark:bg-[#1A1A1E] space-y-2 relative overflow-hidden"
      }
    >
      {/* Platform header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span
          className={`${badgeProps.className.replace(/\bshrink-0\b/g, "")} min-w-0 flex-1 flex items-center gap-1.5`}
          style={badgeProps.style}
          title={getPlatformDisplayName(sub.serviceName)}
        >
          <PlatformIcon
            platform={sub.serviceName}
            className="w-3.5 h-3.5 shrink-0"
          />
          <span className="font-semibold truncate min-w-0">
            {getPlatformDisplayName(sub.serviceName)}
          </span>
        </span>

        <span
          className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${statusInfo.badge}`}
        >
          {statusInfo.label}
        </span>
      </div>

      {/* Dates */}
      <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-500 dark:text-[#94949E] pt-1">
        <div>
          {t("sub.contracted")}{" "}
          <span className="font-medium text-slate-700 dark:text-[#E4E4E7] font-cascadia font-light">
            {sub.hireDate || "N/A"}
          </span>
        </div>
        <div>
          {t("sub.cutDate")}{" "}
          <span className="font-bold text-slate-900 dark:text-[#E4E4E7] font-cascadia font-light">
            {sub.cutDate || "N/A"}
          </span>
        </div>
      </div>

      {typeof sub.price === "number" && sub.price > 0 && (
        <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-slate-500 dark:text-[#94949E] bg-white/60 dark:bg-[#0F0F12]/60 px-2.5 py-1.5 rounded-lg border border-slate-200/50 dark:border-[#2D2D33]/50">
          <div className="flex items-center gap-1.5">
            <span>{t("sub.subPrice")}</span>
            {!paymentInfo.hasDebt && sub.paymentMethod && (
              <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                {getPaymentMethodLabel(sub.paymentMethod, resolvedLanguage)}
              </span>
            )}
          </div>
          <span className="font-bold font-cascadia text-emerald-600 dark:text-emerald-400">
            S/ {sub.price.toFixed(2)}{" "}
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
              {isEn ? `for ${durationLabel}` : `por ${durationLabel}`}
            </span>
          </span>
        </div>
      )}

      {paymentInfo.hasDebt && (
        <div className="flex items-center justify-between gap-2 flex-wrap px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-[11px]">
          <span className="font-bold text-rose-700 dark:text-rose-300">
            {paymentInfo.amountPaid > 0
              ? isEn
                ? `Paid S/ ${paymentInfo.amountPaid.toFixed(2)} • Owes S/ ${paymentInfo.pendingAmount.toFixed(2)}`
                : `Abonó S/ ${paymentInfo.amountPaid.toFixed(2)} • Debe S/ ${paymentInfo.pendingAmount.toFixed(2)}`
              : paymentInfo.pendingAmount > 0
                ? isEn
                  ? `Unpaid: S/ ${paymentInfo.pendingAmount.toFixed(2)}`
                  : `Por cobrar: S/ ${paymentInfo.pendingAmount.toFixed(2)}`
                : isEn
                  ? "Payment pending"
                  : "Cobro pendiente"}
          </span>
          {onRecordPayment && (
            <button
              type="button"
              onClick={() => onRecordPayment(sub)}
              className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
            >
              <Wallet className="w-3 h-3" />
              <span>{isEn ? "Collect" : "Cobrar"}</span>
            </button>
          )}
        </div>
      )}

      {/* Credentials */}
      {(sub.email || sub.password) && (
        <div className="pt-2 border-t border-slate-200/60 dark:border-[#2D2D33] space-y-1.5 text-xs">
          {sub.email && (
            <div className="flex items-center justify-between gap-2 bg-white dark:bg-[#0F0F12] px-2.5 py-1 rounded-lg border border-slate-200/80 dark:border-[#2D2D33]">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <Mail className="w-3 h-3 text-[#94949E] shrink-0" />
                <span className="font-cascadia font-light text-[11px] text-slate-800 dark:text-[#E4E4E7] truncate tracking-wide">
                  {sub.email}
                </span>
              </div>
              <button
                onClick={() => onCopy(sub.email!, `email-${sub.id}`)}
                className="text-slate-400 hover:text-indigo-500 p-0.5 shrink-0"
                title={t("sub.copyEmail")}
              >
                {copiedField === `email-${sub.id}` ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          )}

          {sub.password && (
            <div className="flex items-center justify-between gap-2 bg-white dark:bg-[#0F0F12] px-2.5 py-1 rounded-lg border border-slate-200/80 dark:border-[#2D2D33]">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <Key className="w-3 h-3 text-[#94949E] shrink-0" />
                <span className="font-cascadia font-light text-[11px] text-slate-800 dark:text-[#E4E4E7] truncate tracking-wide">
                  {isPasswordVisible ? sub.password : "••••••••••••"}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={onTogglePassword}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-[#E4E4E7] p-0.5"
                  title={
                    isPasswordVisible
                      ? resolvedLanguage === "en" ? "Hide password" : "Ocultar contraseña"
                      : resolvedLanguage === "en" ? "Show password" : "Mostrar contraseña"
                  }
                >
                  {isPasswordVisible ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  onClick={() => onCopy(sub.password!, `pass-${sub.id}`)}
                  className="text-slate-400 hover:text-indigo-500 p-0.5"
                  title={t("sub.copyPassword")}
                >
                  {copiedField === `pass-${sub.id}` ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Profile & PIN */}
          {(sub.profileName || sub.pin) && (
            <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 pt-1">
              {sub.profileName && (
                <span>
                  {t("sub.assignedProfile")}{" "}
                  <strong className="text-indigo-600 dark:text-indigo-400">
                    {sub.profileName}
                  </strong>
                </span>
              )}
              {sub.pin && (
                <span className="font-cascadia font-light tracking-widest bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 px-1.5 py-0.5 rounded border border-indigo-500/20">
                  {t("sub.pin")} {sub.pin}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* WhatsApp & Ticket triggers per subscription (omitted on combo members since combo header provides unified actions) */}
      {!isComboMember && (
        <div className="flex items-center gap-1.5 mt-2">
          <button
            type="button"
            onClick={() => onNotifyWhatsApp(sub)}
            className="flex-1 py-1 px-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <MessageSquare className="w-3 h-3" />
            <span>{t("sub.notifyWhatsApp")}</span>
          </button>

          {onShowTicket && (
            <button
              type="button"
              onClick={() => onShowTicket(sub)}
              title={isEn ? "Delivery ticket (PNG / text)" : "Ticket / Comprobante de entrega"}
              className="py-1 px-2.5 rounded-lg bg-slate-200/70 hover:bg-slate-200 dark:bg-[#25252E] dark:hover:bg-[#2E2E3A] text-slate-700 dark:text-slate-200 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0"
            >
              <Receipt className="w-3 h-3" />
              <span>Ticket</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
