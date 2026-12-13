import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  X,
  RotateCw,
  Calendar,
  Sparkles,
  MessageSquare,
  Clock,
  ArrowRight,
  Check,
  Receipt,
  Layers,
} from "lucide-react";
import { DatePicker } from "../common/DatePicker";
import { PlatformIcon } from "../common/PlatformIcon";
import {
  Client,
  ClientSubscription,
  PaymentMethod,
  PaymentStatus,
} from "../../types";
import { useDataStore } from "../../store/dataStore";
import { useTranslation } from "../../utils/translations";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";
import { PAYMENT_METHODS, getTodayISODate } from "../../utils/financeHelpers";
import {
  allocateComboPrice,
  groupSubscriptionsByCombo,
} from "../../utils/comboHelpers";
import {
  getPlatformConfig,
  getPlatformBadgeProps,
  getPlatformDisplayName,
  getDaysRemaining,
  getDaysDifference,
  addPeriodToDateString,
  formatDateToString,
} from "../../utils/platformHelpers";

interface RenewClientModalProps {
  isOpen: boolean;
  onClose: () => void;
  client: Client | null;
  targetSubscriptionId?: string;
  targetComboGroupId?: string;
  onNotifyWhatsApp?: (
    sub: ClientSubscription,
    clientName: string,
    phone?: string,
    allRenewedSubs?: ClientSubscription[],
  ) => void;
  onShowTicket?: (
    client: Client,
    renewedSubs: ClientSubscription[],
  ) => void;
}

function getTodayFormatted(): string {
  return formatDateToString(new Date());
}

export const RenewClientModal: React.FC<RenewClientModalProps> = ({
  isOpen,
  onClose,
  client,
  targetSubscriptionId,
  targetComboGroupId,
  onNotifyWhatsApp,
  onShowTicket,
}) => {
  useBodyScrollLock(isOpen);
  const { saveClient, saveTransaction } = useDataStore();
  const { t, resolvedLanguage } = useTranslation();

  const [selectedSubIds, setSelectedSubIds] = useState<string[]>([]);
  const [periodUnit, setPeriodUnit] = useState<"days" | "months" | "years">("months");
  const [periodValue, setPeriodValue] = useState<number>(1);
  const [periodInputStr, setPeriodInputStr] = useState<string>("1");
  const [renewalBase, setRenewalBase] = useState<"cutDate" | "today">("cutDate");
  const [customCutDates, setCustomCutDates] = useState<Record<string, string>>({});
  const [customPrices, setCustomPrices] = useState<Record<string, number | undefined>>({});
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>("paid");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("yape");
  const [partialAmountStr, setPartialAmountStr] = useState<string>("");
  const [registerInCash, setRegisterInCash] = useState<boolean>(true);
  const [isClosed, setIsClosed] = useState<boolean>(false);

  // Initialize state when modal opens
  useEffect(() => {
    if (!isOpen || !client) {
      return;
    }
    setIsClosed(false);

    // Initial selected subscription(s)
    let initialIds: string[] = [];
    if (
      targetComboGroupId &&
      client.subscriptions.some((s) => s.comboGroupId === targetComboGroupId)
    ) {
      initialIds = client.subscriptions
        .filter((s) => s.comboGroupId === targetComboGroupId)
        .map((s) => s.id);
    } else if (
      targetSubscriptionId &&
      client.subscriptions.some((s) => s.id === targetSubscriptionId)
    ) {
      initialIds = [targetSubscriptionId];
    } else {
      initialIds = client.subscriptions.map((s) => s.id);
    }
    setSelectedSubIds(initialIds);

    // Initial period from first selected subscription
    const firstSub = client.subscriptions.find((s) => initialIds.includes(s.id));
    const initUnit = firstSub?.periodUnit || "months";
    const initVal = firstSub?.periodValue || 1;
    setPeriodUnit(initUnit);
    setPeriodValue(initVal);
    setPeriodInputStr(String(initVal));

    // Predeterminadamente siempre calcular a partir de la fecha de corte actual
    setRenewalBase("cutDate");

    // Initialize custom prices
    const prices: Record<string, number | undefined> = {};
    client.subscriptions.forEach((s) => {
      prices[s.id] = s.price;
    });
    setCustomPrices(prices);
    setCustomCutDates({});
    setPaymentStatus("paid");
    setPaymentMethod(firstSub?.paymentMethod || "yape");
    setPartialAmountStr("");
    setRegisterInCash(true);
  }, [isOpen, client, targetSubscriptionId, targetComboGroupId]);

  // Recalculate cut dates when periodUnit, periodValue, or renewalBase changes
  useEffect(() => {
    if (!client) return;

    const newDates: Record<string, string> = {};
    const today = getTodayFormatted();

    client.subscriptions.forEach((s) => {
      const baseDate =
        renewalBase === "cutDate" && s.cutDate
          ? s.cutDate
          : today;

      newDates[s.id] = addPeriodToDateString(baseDate, periodValue, periodUnit);
    });

    setCustomCutDates(newDates);
  }, [client, periodUnit, periodValue, renewalBase]);

  if (!isOpen || isClosed || !client) return null;

  const handleToggleSub = (subId: string) => {
    setSelectedSubIds((prev) => {
      if (prev.includes(subId)) {
        if (prev.length === 1) return prev; // Keep at least one selected
        return prev.filter((id) => id !== subId);
      }
      return [...prev, subId];
    });
  };

  const handleSelectAll = () => {
    if (selectedSubIds.length === client.subscriptions.length) {
      if (client.subscriptions.length > 0) {
        setSelectedSubIds([client.subscriptions[0].id]);
      }
    } else {
      setSelectedSubIds(client.subscriptions.map((s) => s.id));
    }
  };

  const applyPreset = (val: number, unit: "days" | "months" | "years") => {
    setPeriodValue(val);
    setPeriodInputStr(String(val));
    setPeriodUnit(unit);
  };

  const handleCustomCutDateChange = (subId: string, val: string) => {
    setCustomCutDates((prev) => ({
      ...prev,
      [subId]: val,
    }));
  };

  const handlePriceChange = (subId: string, val: string) => {
    const num = parseFloat(val);
    setCustomPrices((prev) => ({
      ...prev,
      [subId]: isNaN(num) ? undefined : num,
    }));
  };

  const handleComboTotalPriceChange = (comboGroupId: string, val: string) => {
    const num = parseFloat(val);
    const total = isNaN(num) ? 0 : Math.max(0, num);
    const members = client.subscriptions.filter(
      (s) => s.comboGroupId === comboGroupId && selectedSubIds.includes(s.id),
    );
    if (members.length === 0) return;
    const weights = members.map((m) => Number(customPrices[m.id] ?? m.price) || 0);
    const allocated = allocateComboPrice(total, members.length, weights);
    setCustomPrices((prev) => {
      const next = { ...prev };
      members.forEach((m, idx) => {
        next[m.id] = allocated[idx] ?? 0;
      });
      return next;
    });
  };

  const handleConfirmRenewal = (
    afterAction: "none" | "whatsapp" | "ticket" = "none",
  ) => {
    if (selectedSubIds.length === 0) return;

    const today = getTodayFormatted();
    const todayISO = getTodayISODate();
    let remainingPartialPool = Math.max(0, parseFloat(partialAmountStr) || 0);
    const txToCreate: Array<{ sub: ClientSubscription; collected: number }> = [];

    const updatedSubscriptionsRaw: ClientSubscription[] = client.subscriptions.map((s) => {
      if (!selectedSubIds.includes(s.id)) return s;

      const newCut = customCutDates[s.id] || addPeriodToDateString(
        renewalBase === "cutDate" && s.cutDate
          ? s.cutDate
          : today,
        periodValue,
        periodUnit,
      );

      const totalDays = getDaysDifference(today, newCut);
      const newPrice = Math.max(
        0,
        Number(customPrices[s.id] !== undefined ? customPrices[s.id] : s.price) || 0,
      );

      let subAmountPaid = 0;
      let subPayStatus: PaymentStatus = paymentStatus;
      if (paymentStatus === "paid") {
        subAmountPaid = newPrice;
        subPayStatus = "paid";
      } else if (paymentStatus === "pending") {
        subAmountPaid = 0;
        subPayStatus = "pending";
      } else {
        const alloc = newPrice > 0 ? Math.min(newPrice, remainingPartialPool) : remainingPartialPool;
        subAmountPaid = Number(alloc.toFixed(2));
        remainingPartialPool = Math.max(0, Number((remainingPartialPool - alloc).toFixed(2)));
        subPayStatus = newPrice > 0 && subAmountPaid + 0.009 >= newPrice ? "paid" : "partial";
      }

      const updatedSub: ClientSubscription = {
        ...s,
        cutDate: newCut,
        periodUnit,
        periodValue,
        periodDays: totalDays > 0 ? totalDays : 30,
        status: "active",
        price: newPrice,
        paymentStatus: subPayStatus,
        amountPaid: subAmountPaid,
        paymentMethod,
        ...(subAmountPaid > 0 ? { lastPaidAt: todayISO } : {}),
      };

      if (registerInCash && subAmountPaid > 0) {
        txToCreate.push({ sub: updatedSub, collected: subAmountPaid });
      }

      return updatedSub;
    });

    // Sync comboTotalPrice metadata if a combo was updated
    const updatedSubscriptions = updatedSubscriptionsRaw.map((s) => {
      if (!s.comboGroupId) return s;
      const groupSum = Number(
        updatedSubscriptionsRaw
          .filter((m) => m.comboGroupId === s.comboGroupId)
          .reduce((acc, m) => acc + (Number(m.price) || 0), 0)
          .toFixed(2),
      );
      return { ...s, comboTotalPrice: groupSum };
    });

    const updatedClient: Client = {
      ...client,
      status: "active",
      subscriptions: updatedSubscriptions,
    };

    const renewed = updatedSubscriptions.filter((s) => selectedSubIds.includes(s.id));

    // Cierre instantáneo del modal (0ms de retraso, desaparece en el acto)
    setIsClosed(true);
    onClose();

    if (afterAction === "whatsapp" && onNotifyWhatsApp && renewed.length > 0) {
      onNotifyWhatsApp(renewed[0], client.name, client.phone, renewed);
    } else if (afterAction === "ticket" && onShowTicket && renewed.length > 0) {
      onShowTicket(updatedClient, renewed);
    }

    // Guardado en background desacoplado del ciclo de render del modal
    setTimeout(() => {
      saveClient(updatedClient)
        .then((saved) => {
          if (!saved || txToCreate.length === 0) return;

          // Agrupar transacciones de items pertenecientes a un mismo combo para mantener Caja limpia
          const comboTxMap = new Map<string, { label: string; amount: number; firstSub: ClientSubscription }>();
          const standaloneTxs: Array<{ sub: ClientSubscription; collected: number }> = [];

          for (const item of txToCreate) {
            if (item.sub.comboGroupId) {
              const existing = comboTxMap.get(item.sub.comboGroupId);
              if (existing) {
                existing.amount = Number((existing.amount + item.collected).toFixed(2));
              } else {
                comboTxMap.set(item.sub.comboGroupId, {
                  label: item.sub.comboName || "Combo",
                  amount: item.collected,
                  firstSub: item.sub,
                });
              }
            } else {
              standaloneTxs.push(item);
            }
          }

          comboTxMap.forEach(({ label, amount, firstSub }) => {
            saveTransaction({
              id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              type: "income",
              category: "client_renewal",
              amount,
              date: todayISO,
              createdAt: new Date().toISOString(),
              paymentMethod,
              description: `${label} — ${client.name}`,
              clientId: client.id,
              clientName: client.name,
              subscriptionId: firstSub.id,
              serviceName: firstSub.serviceName,
            }).catch((err) => console.error("Error guardando movimiento de combo:", err));
          });

          standaloneTxs.forEach(({ sub, collected }) => {
            saveTransaction({
              id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              type: "income",
              category: "client_renewal",
              amount: collected,
              date: todayISO,
              createdAt: new Date().toISOString(),
              paymentMethod,
              description: `${sub.serviceName} — ${client.name}`,
              clientId: client.id,
              clientName: client.name,
              subscriptionId: sub.id,
              serviceName: sub.serviceName,
            }).catch((err) => console.error("Error guardando movimiento de renovación:", err));
          });
        })
        .catch((err) => {
          console.error("Error al guardar renovación:", err);
        });
    }, 0);
  };

  const todayStr = getTodayFormatted();

  if (!isOpen || !client || isClosed) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overscroll-contain">
      {/* Fondo uniforme que cubre toda la pantalla incluyendo barra superior y menú lateral */}
      <div
        className="fixed inset-0 bg-black/45 dark:bg-black/65 backdrop-blur-[2px] transition-all duration-300 animate-fade-in"
        onClick={onClose}
        onTouchMove={(e) => e.preventDefault()}
      />
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] shadow-2xl p-6 relative z-10 flex flex-col max-h-[92vh] overflow-hidden animate-scale-in">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-[#E4E4E7] hover:bg-slate-100 dark:hover:bg-[#1A1A1E] transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 mb-5 shrink-0">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold flex items-center justify-center shadow-xs border border-emerald-500/20">
            <RotateCw className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-lg text-slate-900 dark:text-[#E4E4E7] leading-tight font-space">
              {t("renewModal.title")}
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#94949E] mt-0.5">
              {t("renewModal.subtitle", { name: client.name })}
            </p>
          </div>
        </div>

        {/* Content */}
        <div className="space-y-4 overflow-y-auto pr-1 flex-1">
            {/* 1. Subscriptions Selection (if client has multiple) */}
            {client.subscriptions.length > 1 && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-[#94949E]">
                    {t("renewModal.selectSubs")}
                  </label>
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer font-medium"
                  >
                    {selectedSubIds.length === client.subscriptions.length
                      ? (resolvedLanguage === "en" ? "Deselect" : "Deseleccionar")
                      : t("renewModal.selectAll")}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {client.subscriptions.map((sub) => {
                    const isSelected = selectedSubIds.includes(sub.id);
                    const days = getDaysRemaining(sub.cutDate);
                    const isExp = days <= 0;

                    return (
                      <div
                        key={sub.id}
                        onClick={() => handleToggleSub(sub.id)}
                        className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 select-none ${
                          isSelected
                            ? "border-emerald-500/50 bg-emerald-500/5 dark:bg-emerald-500/10"
                            : "border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#1A1A1E] opacity-75"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <PlatformIcon platform={sub.serviceName} className="w-4 h-4 shrink-0" />
                          <div className="truncate">
                            <p className="text-xs font-bold text-slate-800 dark:text-white truncate">
                              {getPlatformDisplayName(sub.serviceName)}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-[#94949E] font-cascadia">
                              {t("renewModal.currentCutDate")}: {sub.cutDate || "N/A"}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              isExp
                                ? "bg-red-500/10 text-red-600 dark:text-red-400"
                                : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            }`}
                          >
                            {isExp ? (resolvedLanguage === "en" ? "Expired" : "Vencido") : `${days}d`}
                          </span>
                          <div
                            className={`w-4 h-4 rounded-md flex items-center justify-center border transition-all ${
                              isSelected
                                ? "bg-emerald-600 border-emerald-600 text-white"
                                : "border-slate-300 dark:border-[#3D3D45]"
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3" />}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. Base Calculation (Cut Date vs Today) */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1A1A1E] border border-slate-200/80 dark:border-[#2D2D33] space-y-2.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#94949E]">
                {t("renewModal.baseCalculation")}
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRenewalBase("cutDate")}
                  className={`p-2.5 rounded-xl border text-xs font-medium text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                    renewalBase === "cutDate"
                      ? "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold"
                      : "border-slate-200 dark:border-[#2D2D33] text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#202028]"
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      renewalBase === "cutDate"
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-slate-400"
                    }`}
                  >
                    {renewalBase === "cutDate" && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                  <div>
                    <p className="leading-tight">
                      {resolvedLanguage === "en" ? "From current cut date" : "Fecha de corte actual"}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                      {resolvedLanguage === "en" ? "Accumulate onto remaining days" : "Suma el periodo a los días restantes"}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setRenewalBase("today")}
                  className={`p-2.5 rounded-xl border text-xs font-medium text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                    renewalBase === "today"
                      ? "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold"
                      : "border-slate-200 dark:border-[#2D2D33] text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#202028]"
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      renewalBase === "today"
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-slate-400"
                    }`}
                  >
                    {renewalBase === "today" && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                  <div>
                    <p className="leading-tight">
                      {resolvedLanguage === "en" ? `Starting today (${todayStr})` : `A partir de hoy (${todayStr})`}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                      {resolvedLanguage === "en" ? "Recommended if already expired" : "Ideal si ya venció el servicio"}
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* 3. Renewal Period Inputs & Presets */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#94949E]">
                {t("renewModal.renewPeriod")}
              </label>

              <div className="flex items-center gap-2">
                {/* Numeric Quantity without spinners */}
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
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#1A1A1E] text-slate-900 dark:text-white text-xs font-cascadia font-bold text-center [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:outline-none focus:border-emerald-500 focus:ring-0 transition-colors"
                  />
                </div>

                {/* Period Unit Selector */}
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
                    {t("renewModal.days")}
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
                    {t("renewModal.months")}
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
                    {t("renewModal.years")}
                  </button>
                </div>
              </div>

              {/* Quick Presets Pills */}
              <div className="flex items-center gap-1.5 flex-wrap pt-1">
                <span className="text-[11px] text-slate-400 dark:text-[#80808C] mr-1">
                  {t("renewModal.quickPresets")}:
                </span>
                {[
                  { label: "+15 d", val: 15, unit: "days" as const },
                  { label: "+1 m", val: 1, unit: "months" as const },
                  { label: "+2 m", val: 2, unit: "months" as const },
                  { label: "+3 m", val: 3, unit: "months" as const },
                  { label: "+6 m", val: 6, unit: "months" as const },
                  { label: "+1 a", val: 1, unit: "years" as const },
                ].map((preset) => {
                  const isActive = periodValue === preset.val && periodUnit === preset.unit;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => applyPreset(preset.val, preset.unit)}
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer border ${
                        isActive
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                          : "bg-slate-100 hover:bg-slate-200 dark:bg-[#1A1A1E] dark:hover:bg-[#25252E] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#2D2D33]"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Preview & Date Adjustments for Selected Subscriptions */}
            <div className="space-y-3 pt-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#94949E]">
                {t("renewModal.summary")}
              </label>

              {/* Unified Combo Total Price Override (when selected items form a combo) */}
              {groupSubscriptionsByCombo(
                client.subscriptions.filter((sub) =>
                  selectedSubIds.includes(sub.id),
                ),
              )
                .filter((g) => g.kind === "combo" && g.subs.length >= 2)
                .map((group) => {
                  if (group.kind !== "combo") return null;
                  const currentGroupTotal = Number(
                    group.subs
                      .reduce(
                        (acc, m) =>
                          acc + (Number(customPrices[m.id] ?? m.price) || 0),
                        0,
                      )
                      .toFixed(2),
                  );
                  return (
                    <div
                      key={`renew-combo-price-${group.comboGroupId}`}
                      className="p-3 rounded-xl border border-indigo-500/30 bg-indigo-500/5 dark:bg-indigo-500/10 flex items-center justify-between gap-2 flex-wrap"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Layers className="w-4 h-4 text-indigo-500 shrink-0" />
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {group.comboName} ({group.subs.length})
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-600 dark:text-slate-300 font-medium">
                          {resolvedLanguage === "en"
                            ? "Combo total (S/):"
                            : "Precio del combo (S/):"}
                        </span>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={currentGroupTotal || ""}
                          onChange={(e) =>
                            handleComboTotalPriceChange(
                              group.comboGroupId,
                              e.target.value,
                            )
                          }
                          onFocus={(e) => e.target.select()}
                          className="w-24 px-2.5 py-1 rounded-lg border border-indigo-500/30 bg-white dark:bg-[#141418] text-right font-cascadia font-bold text-xs text-emerald-600 dark:text-emerald-400 outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>
                  );
                })}

              {client.subscriptions
                .filter((sub) => selectedSubIds.includes(sub.id))
                .map((sub) => {
                  const currentCut = sub.cutDate || todayStr;
                  const newCut = customCutDates[sub.id] || addPeriodToDateString(
                    renewalBase === "cutDate" && sub.cutDate
                      ? sub.cutDate
                      : todayStr,
                    periodValue,
                    periodUnit,
                  );
                  const daysToCut = getDaysDifference(todayStr, newCut);

                  return (
                    <div
                      key={sub.id}
                      className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-500/10 space-y-3"
                    >
                      {/* Subscription Platform & Price */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <PlatformIcon platform={sub.serviceName} className="w-4 h-4 shrink-0" />
                          <span className="font-bold text-xs text-slate-900 dark:text-white">
                            {getPlatformDisplayName(sub.serviceName)}
                          </span>
                          {sub.comboName && (
                            <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-300">
                              · {sub.comboName}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-slate-500 dark:text-[#94949E]">
                            {t("renewModal.newPrice")}:
                          </span>
                          <div className="w-20">
                            <input
                              type="number"
                              step="0.5"
                              value={customPrices[sub.id] ?? ""}
                              onChange={(e) => handlePriceChange(sub.id, e.target.value)}
                              placeholder="0.00"
                              className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#141418] text-right font-cascadia font-bold text-xs text-emerald-600 dark:text-emerald-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Dates Transformation Visual */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center pt-1 border-t border-emerald-500/20">
                        <div>
                          <p className="text-[10px] text-slate-500 dark:text-[#94949E] uppercase font-bold">
                            {t("renewModal.currentCutDate")}
                          </p>
                          <p className="text-xs font-cascadia font-medium text-slate-600 dark:text-slate-300">
                            {currentCut}
                          </p>
                        </div>

                        <div>
                          <p className="text-[10px] text-emerald-700 dark:text-emerald-400 uppercase font-bold flex items-center justify-between">
                            <span>{t("renewModal.newCutDate")}</span>
                            <span className="font-cascadia font-normal">+{daysToCut}d</span>
                          </p>
                          <DatePicker
                            value={newCut}
                            onChange={(val) => handleCustomCutDateChange(sub.id, val)}
                            valueClassName="font-cascadia font-bold text-emerald-600 dark:text-emerald-400"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>

            {/* 5. Payment Status & Cashflow Registration */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1A1A1E] border border-slate-200/80 dark:border-[#2D2D33] space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-semibold text-slate-700 dark:text-[#94949E]">
                  {resolvedLanguage === "en" ? "Renewal Payment" : "Pago de la Renovación"}
                </label>

                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-[#121217] border border-slate-300/60 dark:border-[#2A2A35]">
                  {(
                    [
                      { id: "paid", es: "Pagado", en: "Paid" },
                      { id: "pending", es: "Por cobrar", en: "Unpaid" },
                      { id: "partial", es: "Abono", en: "Partial" },
                    ] as const
                  ).map((st) => {
                    const isActive = paymentStatus === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setPaymentStatus(st.id);
                          setRegisterInCash(st.id !== "pending");
                        }}
                        className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                          isActive
                            ? st.id === "pending"
                              ? "bg-rose-600 text-white shadow-xs"
                              : st.id === "partial"
                                ? "bg-amber-500 text-white shadow-xs"
                                : "bg-emerald-600 text-white shadow-xs"
                            : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        {resolvedLanguage === "en" ? st.en : st.es}
                      </button>
                    );
                  })}
                </div>
              </div>

              {paymentStatus !== "pending" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-[#94949E] mb-1">
                      {resolvedLanguage === "en" ? "Payment Method" : "Método de pago"}
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#141418] text-slate-900 dark:text-white text-xs font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer"
                    >
                      {PAYMENT_METHODS.map((pm) => (
                        <option key={pm.id} value={pm.id}>
                          {resolvedLanguage === "en" ? pm.labelEn : pm.labelEs}
                        </option>
                      ))}
                    </select>
                  </div>

                  {paymentStatus === "partial" && (
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 dark:text-[#94949E] mb-1">
                        {resolvedLanguage === "en" ? "Paid Now (S/)" : "Monto abonado ahora (S/)"}
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={partialAmountStr}
                        onChange={(e) => setPartialAmountStr(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#141418] text-slate-900 dark:text-white text-xs font-cascadia font-bold focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  )}
                </div>
              )}

              {paymentStatus !== "pending" && (
                <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={registerInCash}
                    onChange={(e) => setRegisterInCash(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-0"
                  />
                  <span>
                    {resolvedLanguage === "en"
                      ? "Record income in Historical Cash Ledger"
                      : "Registrar ingreso automáticamente en Caja Histórica"}
                  </span>
                </label>
              )}
            </div>
          </div>

        {/* Modal Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-4 border-t border-slate-200 dark:border-[#1F1F23] mt-4 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] text-slate-600 dark:text-[#94949E] text-xs font-semibold hover:bg-slate-100 dark:hover:bg-[#1A1A1E] transition-colors cursor-pointer"
          >
            {t("renewModal.cancel")}
          </button>

          {onShowTicket && (
            <button
              type="button"
              onClick={() => handleConfirmRenewal("ticket")}
              disabled={selectedSubIds.length === 0}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#25252E] hover:bg-slate-200 dark:hover:bg-[#2E2E3A] text-slate-800 dark:text-slate-200 border border-slate-300/80 dark:border-[#383844] text-xs font-semibold transition-all flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              title={resolvedLanguage === "en" ? "Renew & generate ticket" : "Renovar y generar ticket"}
            >
              <Receipt className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span>{resolvedLanguage === "en" ? "Renew & Ticket" : "Renovar y Ticket"}</span>
            </button>
          )}

          {onNotifyWhatsApp && (
            <button
              type="button"
              onClick={() => handleConfirmRenewal("whatsapp")}
              disabled={selectedSubIds.length === 0}
              className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#25252E] hover:bg-slate-200 dark:hover:bg-[#2E2E3A] text-slate-800 dark:text-slate-200 border border-slate-300/80 dark:border-[#383844] text-xs font-semibold transition-all flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              title="Renovar y abrir mensaje de WhatsApp"
            >
              <MessageSquare className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>{resolvedLanguage === "en" ? "Renew & WhatsApp" : "Renovar y WhatsApp"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleConfirmRenewal("none")}
            disabled={selectedSubIds.length === 0}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-600/20 transition-all flex items-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
            <span>{t("renewModal.confirm")}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
