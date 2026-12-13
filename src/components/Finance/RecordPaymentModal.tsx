import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Wallet, CheckCircle2, Calendar, FileText, Layers } from "lucide-react";
import { Client, ClientSubscription, PaymentMethod } from "../../types";
import { useDataStore } from "../../store/dataStore";
import { useTranslation } from "../../utils/translations";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";
import { getPlatformDisplayName } from "../../utils/platformHelpers";
import { PlatformIcon } from "../common/PlatformIcon";
import { getComboSummaryStats } from "../../utils/comboHelpers";
import {
  PAYMENT_METHODS,
  getSubPaymentInfo,
  getTodayISODate,
} from "../../utils/financeHelpers";

interface RecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  client: Client | null;
  subscription: ClientSubscription | null;
  comboSubs?: ClientSubscription[];
}

export const RecordPaymentModal: React.FC<RecordPaymentModalProps> = ({
  isOpen,
  onClose,
  client,
  subscription,
  comboSubs,
}) => {
  useBodyScrollLock(isOpen);
  const { recordSubscriptionPayment, recordComboPayment } = useDataStore();
  const { resolvedLanguage } = useTranslation();
  const isEn = resolvedLanguage === "en";

  const isComboMode = Boolean(
    comboSubs && comboSubs.length > 1 && comboSubs[0]?.comboGroupId,
  );
  const comboGroupId = comboSubs?.[0]?.comboGroupId || "";
  const comboLabel =
    comboSubs?.find((m) => m.comboName?.trim())?.comboName?.trim() ||
    (comboSubs ? `Combo (${comboSubs.length})` : "");

  const [amountStr, setAmountStr] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("yape");
  const [paymentDate, setPaymentDate] = useState<string>(getTodayISODate());
  const [notes, setNotes] = useState<string>("");
  const [registerInCash, setRegisterInCash] = useState<boolean>(true);
  const [markFullPaid, setMarkFullPaid] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>("");

  useEffect(() => {
    if (!isOpen || !subscription) return;
    const summaryInfo =
      isComboMode && comboSubs
        ? (() => {
            const stats = getComboSummaryStats(comboSubs);
            return {
              price: stats.totalPrice,
              amountPaid: stats.totalPaid,
              pendingAmount: stats.pendingBalance,
            };
          })()
        : getSubPaymentInfo(subscription);

    const defaultPay =
      summaryInfo.pendingAmount > 0
        ? summaryInfo.pendingAmount
        : summaryInfo.price;
    setAmountStr(defaultPay > 0 ? String(defaultPay) : "");
    setPaymentMethod(subscription.paymentMethod || "yape");
    setPaymentDate(getTodayISODate());
    setNotes("");
    setRegisterInCash(true);
    setMarkFullPaid(summaryInfo.price === 0);
    setErrorMsg("");
  }, [isOpen, subscription, isComboMode, comboSubs]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !client || !subscription) return null;

  const info =
    isComboMode && comboSubs
      ? (() => {
          const stats = getComboSummaryStats(comboSubs);
          return {
            price: stats.totalPrice,
            amountPaid: stats.totalPaid,
            pendingAmount: stats.pendingBalance,
          };
        })()
      : getSubPaymentInfo(subscription);

  const parsedAmount = Math.max(0, parseFloat(amountStr) || 0);
  const projectedRemaining = Math.max(
    0,
    Number((info.pendingAmount - parsedAmount).toFixed(2)),
  );

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!markFullPaid && parsedAmount <= 0) {
      setErrorMsg(
        isEn
          ? "Enter an amount greater than 0 or check 'Mark as settled'."
          : "Ingresa un monto mayor a 0 o marca 'Saldar sin monto'.",
      );
      return;
    }

    onClose();

    if (isComboMode && comboGroupId) {
      recordComboPayment(client.id, comboGroupId, {
        paymentAmount: parsedAmount,
        paymentMethod,
        paymentDate,
        notes,
        registerInCash,
        forceMarkPaid: markFullPaid || projectedRemaining <= 0.009,
      }).catch((err) => {
        console.error("Error recording combo payment:", err);
      });
      return;
    }

    recordSubscriptionPayment(client.id, subscription.id, {
      paymentAmount: parsedAmount,
      paymentMethod,
      paymentDate,
      notes,
      registerInCash,
      forceMarkPaid: markFullPaid || projectedRemaining <= 0.009,
    }).catch((err) => {
      console.error("Error recording subscription payment:", err);
    });
  };

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 overscroll-contain">
      <div
        className="fixed inset-0 bg-black/50 dark:bg-black/70 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
        onTouchMove={(e) => e.preventDefault()}
      />

      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] shadow-2xl p-5 sm:p-6 relative z-10 animate-scale-in max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1A1A1E] transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0 pr-6">
            <h3 className="font-bold text-base sm:text-lg text-slate-900 dark:text-white leading-tight font-space">
              {isEn ? "Record Payment" : "Registrar Cobro / Abono"}
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#94949E] truncate">
              {client.name}
            </p>
          </div>
        </div>

        {/* Service & Debt Summary */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1A1A1E] border border-slate-200/80 dark:border-[#2D2D33] mb-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {isComboMode ? (
                <Layers className="w-4 h-4 text-indigo-500 shrink-0" />
              ) : (
                <PlatformIcon
                  platform={subscription.serviceName}
                  className="w-4 h-4 shrink-0"
                />
              )}
              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {isComboMode
                  ? `${comboLabel} (${comboSubs?.length})`
                  : getPlatformDisplayName(subscription.serviceName)}
              </span>
            </div>
            <span className="text-xs font-cascadia font-bold text-slate-700 dark:text-slate-200 shrink-0">
              Total: S/ {info.price.toFixed(2)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/60 dark:border-[#2D2D33] text-[11px]">
            <div>
              <span className="text-slate-500 dark:text-[#94949E] block">
                {isEn ? "Already Paid" : "Abonado"}
              </span>
              <span className="font-bold font-cascadia text-emerald-600 dark:text-emerald-400">
                S/ {info.amountPaid.toFixed(2)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-slate-500 dark:text-[#94949E] block">
                {isEn ? "Balance Due" : "Saldo Pendiente"}
              </span>
              <span className="font-bold font-cascadia text-amber-600 dark:text-amber-400">
                S/ {info.pendingAmount.toFixed(2)}
              </span>
            </div>
          </div>
        </div>

        <form onSubmit={handleConfirm} className="space-y-4">
          {/* Amount & Quick Presets */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-[#C4C4CE]">
                {isEn ? "Amount Received (S/)" : "Monto Recibido (S/)"}
              </label>
              {info.pendingAmount > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAmountStr(
                        String(Number((info.pendingAmount / 2).toFixed(2))),
                      );
                      setMarkFullPaid(false);
                      setErrorMsg("");
                    }}
                    className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#22222A] hover:bg-slate-200 dark:hover:bg-[#2D2D38] text-[10px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    50%
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAmountStr(String(info.pendingAmount));
                      setMarkFullPaid(false);
                      setErrorMsg("");
                    }}
                    className="px-2 py-0.5 rounded-md bg-emerald-500/10 hover:bg-emerald-500/20 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                  >
                    {isEn ? "Full Balance" : "Saldo total"}
                  </button>
                </div>
              )}
            </div>

            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 font-cascadia">
                S/
              </span>
              <input
                type="number"
                step="0.1"
                min="0"
                value={amountStr}
                onChange={(e) => {
                  setAmountStr(e.target.value);
                  setErrorMsg("");
                }}
                onFocus={(e) => e.target.select()}
                placeholder="0.00"
                className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-white text-sm font-cascadia font-bold focus:outline-none focus:border-emerald-500"
              />
            </div>

            {info.pendingAmount > 0 && parsedAmount > 0 && (
              <p className="text-[11px] mt-1.5 font-medium text-slate-500 dark:text-slate-400">
                {projectedRemaining <= 0.009 ? (
                  <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {isEn
                      ? "Debt will be marked as completely paid."
                      : "La suscripción quedará 100% pagada."}
                  </span>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400">
                    {isEn
                      ? `Remaining balance after payment: S/ ${projectedRemaining.toFixed(2)}`
                      : `Saldo pendiente tras este abono: S/ ${projectedRemaining.toFixed(2)}`}
                  </span>
                )}
              </p>
            )}
          </div>

          {/* Payment Method */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-[#C4C4CE] mb-1.5">
              {isEn ? "Payment Method" : "Método de Pago"}
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {PAYMENT_METHODS.map((pm) => {
                const isSelected = paymentMethod === pm.id;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setPaymentMethod(pm.id)}
                    className={`px-2.5 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      isSelected
                        ? "bg-[#1A1A1A] text-white border-[#1A1A1A] dark:bg-white dark:text-slate-950 dark:border-white shadow-xs"
                        : "bg-slate-50 dark:bg-[#1A1A1E] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#2D2D35] hover:border-slate-300"
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: pm.dotColor }}
                    />
                    <span className="truncate">
                      {isEn ? pm.labelEn : pm.labelEs}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {isEn ? "Date" : "Fecha de cobro"}
              </label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs font-cascadia focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1 flex items-center gap-1">
                <FileText className="w-3 h-3" />
                {isEn ? "Reference (optional)" : "Nota / Op. (opcional)"}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={isEn ? "e.g. Op #4512" : "Ej. Op #4512"}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Options */}
          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={registerInCash}
                onChange={(e) => setRegisterInCash(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-0"
              />
              <span>
                {isEn
                  ? "Record income in Historical Cash Ledger"
                  : "Registrar ingreso en Caja Histórica"}
              </span>
            </label>

            {info.pendingAmount > 0 && projectedRemaining > 0.009 && (
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={markFullPaid}
                  onChange={(e) => setMarkFullPaid(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-0"
                />
                <span>
                  {isEn
                    ? "Mark subscription as 100% settled (discount remainder)"
                    : "Dar por saldada la deuda completa (condonar saldo)"}
                </span>
              </label>
            )}
          </div>

          {errorMsg && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
              {errorMsg}
            </p>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-[#1F1F23]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] text-slate-600 dark:text-[#94949E] text-xs font-semibold hover:bg-slate-100 dark:hover:bg-[#1A1A1E] transition-colors cursor-pointer"
            >
              {isEn ? "Cancel" : "Cancelar"}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/20 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isEn ? "Confirm Payment" : "Confirmar Cobro"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
