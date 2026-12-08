import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  RotateCw,
  Calendar,
  Copy,
  Check,
  Key,
  DollarSign,
  FileText,
  Mail,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import { DatePicker } from "../common/DatePicker";
import { PlatformIcon } from "../common/PlatformIcon";
import { Supplier, SupplierAccount, PaymentMethod } from "../../types";
import { useDataStore } from "../../store/dataStore";
import { useTranslation } from "../../utils/translations";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";
import { PAYMENT_METHODS, getTodayISODate } from "../../utils/financeHelpers";
import {
  getPlatformDisplayName,
  getDaysRemaining,
  getDaysDifference,
  addPeriodToDateString,
  formatDateToString,
} from "../../utils/platformHelpers";

interface RenewSupplierAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  supplier: Supplier | null;
  account: SupplierAccount | null;
}

function getTodayFormatted(): string {
  return formatDateToString(new Date());
}

export const RenewSupplierAccountModal: React.FC<
  RenewSupplierAccountModalProps
> = ({ isOpen, onClose, supplier, account }) => {
  useBodyScrollLock(isOpen);
  const { saveSupplier, saveTransaction } = useDataStore();
  const { t, resolvedLanguage } = useTranslation();

  const [periodUnit, setPeriodUnit] = useState<"days" | "months" | "years">("months");
  const [periodValue, setPeriodValue] = useState<number>(1);
  const [periodInputStr, setPeriodInputStr] = useState<string>("1");
  const [renewalBase, setRenewalBase] = useState<"expirationDate" | "today">("expirationDate");
  const [customExpirationDate, setCustomExpirationDate] = useState<string>("");
  const [renewalCost, setRenewalCost] = useState<string>("");
  const [renewalNotes, setRenewalNotes] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("yape");
  const [registerExpenseInCash, setRegisterExpenseInCash] = useState<boolean>(true);
  const [updatedPassword, setUpdatedPassword] = useState<string>("");
  const [showPasswordInput, setShowPasswordInput] = useState<boolean>(false);
  const [copiedEmail, setCopiedEmail] = useState<boolean>(false);

  const [isClosed, setIsClosed] = useState<boolean>(false);

  // Initialize modal state
  useEffect(() => {
    if (!isOpen || !account) {
      return;
    }
    setIsClosed(false);
    const initUnit = account.periodUnit || "months";
    const initVal = account.periodValue || 1;
    setPeriodUnit(initUnit);
    setPeriodValue(initVal);
    setPeriodInputStr(String(initVal));

    // Initial base: use expirationDate if available, otherwise today
    const defaultBase = account.expirationDate ? "expirationDate" : "today";
    setRenewalBase(defaultBase);

    const today = getTodayFormatted();
    const baseDate = defaultBase === "expirationDate" && account.expirationDate ? account.expirationDate : today;
    setCustomExpirationDate(addPeriodToDateString(baseDate, initVal, initUnit));

    setRenewalCost(account.cost !== undefined ? String(account.cost) : "");
    setRenewalNotes("");
    setPaymentMethod("yape");
    setRegisterExpenseInCash(true);
    setUpdatedPassword(account.password || "");
    setShowPasswordInput(false);
    setCopiedEmail(false);
  }, [isOpen, account]);

  // Recalculate new expiration date whenever periodUnit, periodValue or renewalBase changes
  useEffect(() => {
    if (!account) return;
    const today = getTodayFormatted();
    const baseDate =
      renewalBase === "expirationDate" && account.expirationDate
        ? account.expirationDate
        : today;

    setCustomExpirationDate(addPeriodToDateString(baseDate, periodValue, periodUnit));
  }, [account, periodUnit, periodValue, renewalBase]);

  if (!isOpen || isClosed || !supplier || !account) return null;

  const handleCopyEmail = () => {
    navigator.clipboard.writeText(account.email);
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 2000);
  };

  const applyPreset = (val: number, unit: "days" | "months" | "years") => {
    setPeriodValue(val);
    setPeriodInputStr(String(val));
    setPeriodUnit(unit);
  };

  const handleConfirmRenewal = () => {
    const today = getTodayFormatted();
    const finalExpDate =
      customExpirationDate ||
      addPeriodToDateString(
        renewalBase === "expirationDate" && account.expirationDate
          ? account.expirationDate
          : today,
        periodValue,
        periodUnit,
      );

    const parsedCost = parseFloat(renewalCost);

    // Append renewal note if provided
    let finalNotes = account.notes || "";
    if (renewalNotes.trim()) {
      const noteStamp = `[Renovado ${today} - +${periodValue} ${periodUnit}]: ${renewalNotes.trim()}`;
      finalNotes = finalNotes ? `${finalNotes}\n${noteStamp}` : noteStamp;
    }

    const updatedAccount: SupplierAccount = {
      ...account,
      expirationDate: finalExpDate,
      password: updatedPassword.trim() ? updatedPassword.trim() : account.password,
      status: "active",
      periodValue,
      periodUnit,
      lastRenewedAt: today,
    };

    if (!isNaN(parsedCost)) {
      updatedAccount.cost = parsedCost;
    } else if (account.cost !== undefined) {
      updatedAccount.cost = account.cost;
    }

    if (finalNotes) {
      updatedAccount.notes = finalNotes;
    }

    const updatedAccounts = supplier.accounts.map((a) =>
      a.id === account.id ? updatedAccount : a,
    );

    const updatedSupplier: Supplier = {
      ...supplier,
      accounts: updatedAccounts,
    };

    // Cierre instantáneo del modal (0ms de retraso, desaparece en el acto)
    setIsClosed(true);
    onClose();

    // Guardado en background desacoplado del ciclo de render del modal
    const todayISO = getTodayISODate();
    setTimeout(() => {
      saveSupplier(updatedSupplier)
        .then((saved) => {
          if (
            !saved ||
            !registerExpenseInCash ||
            isNaN(parsedCost) ||
            parsedCost <= 0
          ) {
            return;
          }
          saveTransaction({
            id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            type: "expense",
            category: "supplier_payment",
            amount: Number(parsedCost.toFixed(2)),
            date: todayISO,
            createdAt: new Date().toISOString(),
            paymentMethod,
            description: `${account.serviceName} — ${supplier.name} (${account.email})`,
            supplierId: supplier.id,
            supplierName: supplier.name,
            supplierAccountId: account.id,
            serviceName: account.serviceName,
            ...(renewalNotes.trim() ? { notes: renewalNotes.trim() } : {}),
          }).catch((err) =>
            console.error("Error guardando egreso de renovación proveedor:", err),
          );
        })
        .catch((err) => {
          console.error("Error al guardar renovación de proveedor:", err);
        });
    }, 0);
  };

  const daysRemaining = getDaysRemaining(account.expirationDate);
  const isExp = daysRemaining <= 0;
  const todayStr = getTodayFormatted();
  const calculatedDaysDiff = customExpirationDate
    ? getDaysDifference(todayStr, customExpirationDate)
    : 0;

  if (!isOpen || !supplier || !account || isClosed) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overscroll-contain">
      {/* Fondo uniforme que cubre toda la pantalla incluyendo barra superior y menú lateral */}
      <div
        className="fixed inset-0 bg-black/45 dark:bg-black/65 backdrop-blur-[2px] transition-all duration-300 animate-fade-in"
        onClick={onClose}
        onTouchMove={(e) => e.preventDefault()}
      />
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] shadow-2xl p-6 relative z-10 flex flex-col max-h-[92vh] overflow-hidden animate-scale-in">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-[#E4E4E7] hover:bg-slate-100 dark:hover:bg-[#1A1A1E] transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 mb-5 shrink-0">
          <div className="w-11 h-11 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 font-bold flex items-center justify-center shadow-xs border border-purple-500/20">
            <RotateCw className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-lg text-slate-900 dark:text-[#E4E4E7] leading-tight font-space">
              {t("suppliers.renewTitle")}
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#94949E] mt-0.5">
              {t("suppliers.renewSubtitle", {
                platform: getPlatformDisplayName(account.serviceName),
                supplier: supplier.name,
              })}
            </p>
          </div>
        </div>

        {/* Content */}
        <div className="space-y-4 overflow-y-auto pr-1 flex-1">
            {/* Account Info Pill */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#1A1A1E] border border-slate-200/80 dark:border-[#2D2D33] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <PlatformIcon platform={account.serviceName} className="w-4 h-4 shrink-0" />
                <div className="truncate">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {getPlatformDisplayName(account.serviceName)}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {account.email}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-purple-600 dark:hover:text-purple-400 hover:bg-slate-200/60 dark:hover:bg-[#25252E] transition-colors cursor-pointer"
                  title="Copiar correo"
                >
                  {copiedEmail ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    isExp
                      ? "bg-red-500/10 text-red-600 dark:text-red-400"
                      : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {isExp
                    ? resolvedLanguage === "en"
                      ? "Expired"
                      : "Vencida"
                    : `${daysRemaining}d`}
                </span>
              </div>
            </div>

            {/* Base Date Calculation */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#94949E]">
                {resolvedLanguage === "en"
                  ? "Calculate renewal starting from"
                  : "Calcular renovación a partir de"}
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRenewalBase("expirationDate")}
                  className={`p-2.5 rounded-xl border text-xs font-medium text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                    renewalBase === "expirationDate"
                      ? "border-[#c9c918] bg-[#c9c918]/15 text-slate-900 dark:text-[#dada28] font-semibold"
                      : "border-slate-200 dark:border-[#2D2D33] text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#202028]"
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      renewalBase === "expirationDate"
                        ? "border-[#c9c918] bg-[#c9c918] text-slate-950"
                        : "border-slate-400"
                    }`}
                  >
                    {renewalBase === "expirationDate" && (
                      <div className="w-1.5 h-1.5 rounded-full bg-slate-950" />
                    )}
                  </div>
                  <div>
                    <p className="leading-tight">
                      {resolvedLanguage === "en"
                        ? "Current Expiration"
                        : "Vencimiento actual"}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                      {account.expirationDate || "N/A"}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setRenewalBase("today")}
                  className={`p-2.5 rounded-xl border text-xs font-medium text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                    renewalBase === "today"
                      ? "border-[#c9c918] bg-[#c9c918]/15 text-slate-900 dark:text-[#dada28] font-semibold"
                      : "border-slate-200 dark:border-[#2D2D33] text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#202028]"
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      renewalBase === "today"
                        ? "border-[#c9c918] bg-[#c9c918] text-slate-950"
                        : "border-slate-400"
                    }`}
                  >
                    {renewalBase === "today" && (
                      <div className="w-1.5 h-1.5 rounded-full bg-slate-950" />
                    )}
                  </div>
                  <div>
                    <p className="leading-tight">
                      {resolvedLanguage === "en"
                        ? `Starting today (${todayStr})`
                        : `A partir de hoy (${todayStr})`}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                      {resolvedLanguage === "en"
                        ? "If account is already expired"
                        : "Si la cuenta ya estaba vencida"}
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Period Inputs & Presets */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#94949E]">
                {t("suppliers.renewPeriod")}
              </label>

              <div className="flex items-center gap-2">
                <div className="w-24">
                  <input
                    type="number"
                    min={1}
                    value={periodInputStr}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setPeriodInputStr(raw);
                      if (raw === "") return;
                      const num = parseInt(raw, 10);
                      if (!isNaN(num) && num > 0) {
                        setPeriodValue(num);
                      }
                    }}
                    onBlur={() => {
                      if (
                        periodInputStr === "" ||
                        isNaN(parseInt(periodInputStr, 10)) ||
                        parseInt(periodInputStr, 10) < 1
                      ) {
                        const fallback = periodValue > 0 ? periodValue : 1;
                        setPeriodInputStr(String(fallback));
                        setPeriodValue(fallback);
                      }
                    }}
                    onFocus={(e) => e.target.select()}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#1A1A1E] text-slate-900 dark:text-white text-xs font-cascadia font-bold text-center [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:outline-none focus:border-[#c9c918] focus:ring-0 transition-colors"
                  />
                </div>

                <div className="flex-1 flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#1A1A1E] border border-slate-200 dark:border-[#2D2D33]">
                  <button
                    type="button"
                    onClick={() => setPeriodUnit("days")}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                      periodUnit === "days"
                        ? "bg-white dark:bg-[#25252E] text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-[#94949E] hover:text-slate-700"
                    }`}
                  >
                    {resolvedLanguage === "en" ? "Days" : "Días"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodUnit("months")}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                      periodUnit === "months"
                        ? "bg-white dark:bg-[#25252E] text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-[#94949E] hover:text-slate-700"
                    }`}
                  >
                    {resolvedLanguage === "en" ? "Months" : "Meses"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodUnit("years")}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                      periodUnit === "years"
                        ? "bg-white dark:bg-[#25252E] text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-[#94949E] hover:text-slate-700"
                    }`}
                  >
                    {resolvedLanguage === "en" ? "Years" : "Años"}
                  </button>
                </div>
              </div>

              {/* Quick Presets */}
              <div className="flex items-center gap-1.5 flex-wrap pt-1">
                {[
                  { label: "+15 d", val: 15, unit: "days" as const },
                  { label: "+1 m", val: 1, unit: "months" as const },
                  { label: "+2 m", val: 2, unit: "months" as const },
                  { label: "+3 m", val: 3, unit: "months" as const },
                  { label: "+6 m", val: 6, unit: "months" as const },
                  { label: "+1 a", val: 1, unit: "years" as const },
                ].map((preset) => {
                  const isActive =
                    periodValue === preset.val && periodUnit === preset.unit;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => applyPreset(preset.val, preset.unit)}
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer border ${
                        isActive
                          ? "bg-[#c9c918] text-slate-950 border-[#c9c918] font-bold shadow-xs"
                          : "bg-slate-100 hover:bg-slate-200 dark:bg-[#1A1A1E] dark:hover:bg-[#25252E] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#2D2D33]"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Date Transformation Preview */}
            <div className="p-3.5 rounded-xl border border-[#c9c918]/30 bg-[#c9c918]/10 dark:bg-[#c9c918]/10 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <p className="text-[10px] text-slate-500 dark:text-[#94949E] uppercase font-bold">
                    {t("suppliers.currentExpiration")}
                  </p>
                  <p className="text-xs font-cascadia font-medium text-slate-700 dark:text-slate-300">
                    {account.expirationDate || "N/A"}
                  </p>
                </div>

                <div>
                  <p className="text-[10px] text-[#7a7a08] dark:text-[#dada28] uppercase font-bold flex items-center justify-between">
                    <span>{t("suppliers.newExpiration")}</span>
                    <span className="font-cascadia font-normal">
                      +{periodValue}{periodUnit === "days" ? "d" : periodUnit === "years" ? "a" : "m"}
                    </span>
                  </p>
                  <DatePicker
                    value={customExpirationDate}
                    onChange={(val) => setCustomExpirationDate(val)}
                    valueClassName="font-cascadia font-bold text-[#7a7a08] dark:text-[#dada28]"
                  />
                </div>
              </div>
            </div>

            {/* Optional Cost & Reference Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1">
                  {t("suppliers.renewCost")}
                </label>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 font-cascadia">
                    S/
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    value={renewalCost}
                    onChange={(e) => setRenewalCost(e.target.value)}
                    placeholder={t("suppliers.renewCostPlaceholder")}
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#1A1A1E] text-slate-900 dark:text-white text-xs font-cascadia font-semibold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:outline-none focus:border-[#c9c918] focus:ring-0 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1">
                  {resolvedLanguage === "en" ? "Payment reference" : "Referencia de pago"}
                </label>
                <input
                  type="text"
                  value={renewalNotes}
                  onChange={(e) => setRenewalNotes(e.target.value)}
                  placeholder={
                    resolvedLanguage === "en"
                      ? "e.g. Paid via transfer"
                      : "Ej. N° operación"
                  }
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#1A1A1E] text-slate-900 dark:text-white text-xs focus:outline-none focus:border-[#c9c918] focus:ring-0 transition-colors"
                />
              </div>
            </div>

            {parseFloat(renewalCost) > 0 && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#1A1A1E] border border-slate-200/80 dark:border-[#2D2D33] space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-[#94949E]">
                    {resolvedLanguage === "en" ? "Payment Method" : "Método de pago"}
                  </span>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#141418] text-slate-900 dark:text-white text-xs font-semibold cursor-pointer"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm.id} value={pm.id}>
                        {resolvedLanguage === "en" ? pm.labelEn : pm.labelEs}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={registerExpenseInCash}
                    onChange={(e) => setRegisterExpenseInCash(e.target.checked)}
                    className="rounded border-slate-300 text-[#c9c918] focus:ring-0"
                  />
                  <span>
                    {resolvedLanguage === "en"
                      ? "Log expense automatically in Historical Cash Ledger"
                      : "Registrar egreso automáticamente en Caja Histórica"}
                  </span>
                </label>
              </div>
            )}

            {/* Optional Credentials Update (e.g. password changed by supplier upon renewal) */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowPasswordInput(!showPasswordInput)}
                className="text-xs text-[#7a7a08] dark:text-[#dada28] hover:underline flex items-center gap-1.5 cursor-pointer font-medium"
              >
                <Key className="w-3.5 h-3.5" />
                <span>
                  {showPasswordInput
                    ? (resolvedLanguage === "en" ? "Hide password field" : "Ocultar campo de contraseña")
                    : (resolvedLanguage === "en" ? "¿Cambió la contraseña el proveedor?" : "¿El proveedor cambió la contraseña?")}
                </span>
              </button>

              {showPasswordInput && (
                <div className="mt-2 p-3 rounded-xl bg-slate-50 dark:bg-[#1A1A1E] border border-slate-200 dark:border-[#2D2D33] space-y-1 animate-fade-in">
                  <label className="block text-[10px] text-slate-500 font-semibold">
                    {resolvedLanguage === "en" ? "New Account Password" : "Nueva Contraseña de la Cuenta"}
                  </label>
                  <input
                    type="text"
                    value={updatedPassword}
                    onChange={(e) => setUpdatedPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#141418] text-slate-900 dark:text-white text-xs font-mono"
                  />
                </div>
              )}
            </div>
          </div>

        {/* Modal Footer Actions */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-[#1F1F23] mt-4 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] text-slate-600 dark:text-[#94949E] text-xs font-semibold hover:bg-slate-100 dark:hover:bg-[#1A1A1E] transition-colors cursor-pointer"
          >
            {t("suppliers.cancel")}
          </button>
          <button
            type="button"
            onClick={handleConfirmRenewal}
            className="px-5 py-2 rounded-xl bg-[#c9c918] hover:bg-[#b5b514] active:bg-[#a1a110] text-slate-950 text-xs font-bold shadow-lg shadow-[#c9c918]/25 transition-all flex items-center gap-2 cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
            <span>{t("suppliers.renewAccount")}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
