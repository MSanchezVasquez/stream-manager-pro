import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
  TrendingUp,
  AlertCircle,
  Plus,
  Search,
  Trash2,
  Check,
  X,
  Calendar,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  CheckCircle2,
  CreditCard,
  History,
  Receipt,
  FileSpreadsheet,
  ChevronDown,
} from "lucide-react";
import { useDataStore } from "../../store/dataStore";
import { useTranslation } from "../../utils/translations";
import {
  CashTransaction,
  CashTransactionCategory,
  CashTransactionType,
  Client,
  ClientSubscription,
  PaymentMethod,
} from "../../types";
import {
  PAYMENT_METHODS,
  buildMethodBreakdown,
  buildMonthlyCashSeries,
  formatDisplayDate,
  formatMonthLabel,
  getAvailableMonthKeys,
  getCurrentMonthKey,
  getMonthCashSummary,
  getMonthKey,
  getPaymentMethodLabel,
  getPaymentMethodMeta,
  getTodayISODate,
  getTotalReceivables,
} from "../../utils/financeHelpers";
import {
  formatCutDateStatus,
  getPlatformDisplayName,
} from "../../utils/platformHelpers";
import { PlatformIcon } from "../common/PlatformIcon";
import { CardInfoTooltip } from "../common/CardInfoTooltip";
import { RecordPaymentModal } from "./RecordPaymentModal";
import { WhatsAppModal } from "../WhatsAppModal";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";
import {
  exportCashLedgerCSV,
  exportClientsPortfolioCSV,
  exportReceivablesCSV,
} from "../../utils/csvExportHelpers";

interface ManualTxModalProps {
  isOpen: boolean;
  onClose: () => void;
  isEn: boolean;
  onSave: (tx: CashTransaction) => Promise<boolean>;
}

const ManualTransactionModal: React.FC<ManualTxModalProps> = ({
  isOpen,
  onClose,
  isEn,
  onSave,
}) => {
  useBodyScrollLock(isOpen);
  const [type, setType] = useState<CashTransactionType>("income");
  const [amountStr, setAmountStr] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("yape");
  const [date, setDate] = useState(getTodayISODate());
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(amountStr);
    if (isNaN(amount) || amount <= 0) {
      setError(isEn ? "Enter a valid amount > 0" : "Ingresa un monto válido mayor a 0");
      return;
    }
    if (!description.trim()) {
      setError(isEn ? "Enter a brief description" : "Ingresa una descripción");
      return;
    }

    const tx: CashTransaction = {
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type,
      category: type === "expense" ? "supplier_payment" : "manual",
      amount: Number(amount.toFixed(2)),
      date: date || getTodayISODate(),
      createdAt: new Date().toISOString(),
      paymentMethod,
      description: description.trim(),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };

    onClose();
    setAmountStr("");
    setDescription("");
    setNotes("");
    setError("");
    onSave(tx).catch((err) => console.error("Error saving manual tx:", err));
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

        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-slate-900/5 dark:bg-white/10 text-slate-900 dark:text-white flex items-center justify-center shrink-0">
            <Receipt className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base sm:text-lg text-slate-900 dark:text-white font-space">
              {isEn ? "Record Cash Movement" : "Registrar Movimiento en Caja"}
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#94949E]">
              {isEn
                ? "Add manual income, supplier payment, or expense"
                : "Ingreso extra, pago a proveedor o gasto operativo"}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Type Switch */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#1A1A1E] border border-slate-200 dark:border-[#2D2D35]">
            <button
              type="button"
              onClick={() => setType("income")}
              className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                type === "income"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>{isEn ? "Income" : "Ingreso (+)"}</span>
            </button>
            <button
              type="button"
              onClick={() => setType("expense")}
              className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                type === "expense"
                  ? "bg-rose-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <ArrowDownRight className="w-3.5 h-3.5" />
              <span>{isEn ? "Expense" : "Egreso (-)"}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#C4C4CE] mb-1">
                {isEn ? "Amount (S/)" : "Monto (S/)"}
              </label>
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
                    setError("");
                  }}
                  placeholder="0.00"
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs font-cascadia font-bold focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#C4C4CE] mb-1">
                {isEn ? "Date" : "Fecha"}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs font-cascadia focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-[#C4C4CE] mb-1">
              {isEn ? "Description" : "Concepto / Descripción"}
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                setError("");
              }}
              placeholder={
                type === "income"
                  ? isEn
                    ? "e.g. Bulk combo sale"
                    : "Ej. Venta de combo Netflix + Disney"
                  : isEn
                    ? "e.g. Supplier master recharge"
                    : "Ej. Recarga saldo proveedor / Pago cuenta"
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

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
                    className={`px-2 py-1.5 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      isSelected
                        ? "bg-[#1A1A1A] text-white border-[#1A1A1A] dark:bg-white dark:text-slate-950 dark:border-white shadow-xs"
                        : "bg-slate-50 dark:bg-[#1A1A1E] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#2D2D35]"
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

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-[#C4C4CE] mb-1">
              {isEn ? "Notes (optional)" : "Nota adicional (opcional)"}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isEn ? "e.g. Receipt #102" : "Ej. N° operación"}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
              {error}
            </p>
          )}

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
              className="px-5 py-2 rounded-xl bg-[#1A1A1A] hover:bg-black text-white dark:bg-white dark:hover:bg-slate-200 dark:text-slate-950 text-xs font-bold transition-all cursor-pointer"
            >
              {isEn ? "Save Movement" : "Guardar Movimiento"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};

export const FinanceView: React.FC = () => {
  const { resolvedLanguage } = useTranslation();
  const isEn = resolvedLanguage === "en";
  const { clients, transactions, saveTransaction, deleteTransaction } =
    useDataStore();

  const [selectedMonth, setSelectedMonth] = useState<string>(
    getCurrentMonthKey(),
  );
  const [activeSubTab, setActiveSubTab] = useState<
    "transactions" | "receivables"
  >("transactions");
  const [txTypeFilter, setTxTypeFilter] = useState<
    "all" | "income" | "expense"
  >("all");
  const [methodFilter, setMethodFilter] = useState<"all" | PaymentMethod>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

  const [paymentModalTarget, setPaymentModalTarget] = useState<{
    client: Client;
    subscription: ClientSubscription;
  } | null>(null);

  const [whatsAppDebtTarget, setWhatsAppDebtTarget] = useState<{
    clientName: string;
    phone?: string;
    sub: ClientSubscription;
    pendingAmount: number;
  } | null>(null);

  const availableMonths = useMemo(
    () => getAvailableMonthKeys(transactions),
    [transactions],
  );

  const receivables = useMemo(() => getTotalReceivables(clients), [clients]);

  const periodSummary = useMemo(
    () => getMonthCashSummary(transactions, selectedMonth),
    [transactions, selectedMonth],
  );

  const monthlySeries = useMemo(
    () => buildMonthlyCashSeries(transactions, 6, resolvedLanguage),
    [transactions, resolvedLanguage],
  );

  const maxSeriesValue = useMemo(() => {
    let maxVal = 1;
    for (const pt of monthlySeries) {
      if (pt.income > maxVal) maxVal = pt.income;
      if (pt.expense > maxVal) maxVal = pt.expense;
    }
    return maxVal;
  }, [monthlySeries]);

  const methodBreakdown = useMemo(
    () =>
      buildMethodBreakdown(
        transactions,
        selectedMonth,
        "income",
        resolvedLanguage,
      ),
    [transactions, selectedMonth, resolvedLanguage],
  );

  const filteredTransactions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (selectedMonth !== "all" && getMonthKey(tx.date) !== selectedMonth) {
        return false;
      }
      if (txTypeFilter !== "all" && tx.type !== txTypeFilter) {
        return false;
      }
      if (methodFilter !== "all" && tx.paymentMethod !== methodFilter) {
        return false;
      }
      if (q) {
        const matchesDesc = (tx.description || "").toLowerCase().includes(q);
        const matchesClient = (tx.clientName || "").toLowerCase().includes(q);
        const matchesSupplier = (tx.supplierName || "")
          .toLowerCase()
          .includes(q);
        const matchesNotes = (tx.notes || "").toLowerCase().includes(q);
        if (
          !matchesDesc &&
          !matchesClient &&
          !matchesSupplier &&
          !matchesNotes
        ) {
          return false;
        }
      }
      return true;
    });
  }, [transactions, selectedMonth, txTypeFilter, methodFilter, searchTerm]);

  const filteredReceivables = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return receivables.items;
    return receivables.items.filter(
      (item) =>
        item.client.name.toLowerCase().includes(q) ||
        item.sub.serviceName.toLowerCase().includes(q) ||
        (item.sub.email || "").toLowerCase().includes(q),
    );
  }, [receivables.items, searchTerm]);

  const getCategoryLabel = (cat: CashTransactionCategory) => {
    if (isEn) {
      switch (cat) {
        case "client_payment":
          return "Subscription";
        case "client_renewal":
          return "Renewal";
        case "debt_collection":
          return "Debt Collected";
        case "supplier_payment":
          return "Supplier";
        default:
          return "Manual";
      }
    }
    switch (cat) {
      case "client_payment":
        return "Cobro servicio";
      case "client_renewal":
        return "Renovación";
      case "debt_collection":
        return "Cobro deuda";
      case "supplier_payment":
        return "Proveedor";
      default:
        return "Manual";
    }
  };

  const cycleMonth = (delta: number) => {
    const baseKey =
      selectedMonth === "all" ? getCurrentMonthKey() : selectedMonth;
    const [y, m] = baseKey.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setSelectedMonth(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Period Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-sm">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-lg sm:text-xl text-slate-900 dark:text-white font-space leading-tight">
              {isEn ? "Cash Ledger & Receivables" : "Caja Histórica y Cobros"}
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94949E] mt-0.5">
              {isEn
                ? "Real collected income, supplier expenses, monthly history, and pending client debts"
                : "Control real de ingresos cobrados, gastos a proveedores, historial mensual y deudas por cobrar"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Month Switcher */}
          <div className="flex items-center rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-slate-50 dark:bg-[#1A1A1E] p-0.5">
            <button
              type="button"
              onClick={() => cycleMonth(-1)}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-[#25252E] transition-colors cursor-pointer"
              title={isEn ? "Previous month" : "Mes anterior"}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-800 dark:text-white px-2 py-1 focus:outline-none cursor-pointer"
            >
              <option value="all" className="dark:bg-[#141418]">
                {isEn ? "All History" : "Todo el historial"}
              </option>
              {availableMonths.map((mk) => (
                <option key={mk} value={mk} className="dark:bg-[#141418]">
                  {formatMonthLabel(mk, resolvedLanguage)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => cycleMonth(1)}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-[#25252E] transition-colors cursor-pointer"
              title={isEn ? "Next month" : "Mes siguiente"}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Export Excel / CSV Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((prev) => !prev)}
              className="px-3 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>{isEn ? "Excel / CSV" : "Exportar Excel"}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${showExportMenu ? "rotate-180" : ""}`}
              />
            </button>

            {showExportMenu && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setShowExportMenu(false)}
                />
                <div className="absolute right-0 mt-1.5 w-60 rounded-2xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#16161C] shadow-xl p-1.5 z-30 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      exportCashLedgerCSV(
                        transactions,
                        selectedMonth,
                        resolvedLanguage,
                      );
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#22222B] transition-colors cursor-pointer"
                  >
                    {isEn
                      ? "Cash & Profit Report (.csv)"
                      : "Reporte de Caja y Ganancias (.csv)"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      exportReceivablesCSV(clients, resolvedLanguage);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#22222B] transition-colors cursor-pointer"
                  >
                    {isEn
                      ? "Pending Receivables (.csv)"
                      : "Cuentas por Cobrar (.csv)"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      exportClientsPortfolioCSV(clients, resolvedLanguage);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#22222B] transition-colors cursor-pointer"
                  >
                    {isEn
                      ? "Full Client Portfolio (.csv)"
                      : "Cartera Completa de Clientes (.csv)"}
                  </button>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsManualModalOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-[#1A1A1A] hover:bg-black text-white dark:bg-white dark:hover:bg-slate-200 dark:text-slate-950 text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isEn ? "Add Movement" : "Registrar Movimiento"}</span>
          </button>
        </div>
      </div>

      {/* 4 Real KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Ingresos Reales */}
        <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#94949E]">
              {isEn ? "Real Income" : "Ingresos Reales"}
            </span>
            <CardInfoTooltip
              title={isEn ? "Real Income" : "Ingresos Reales"}
              description={
                isEn
                  ? "Money actually collected and recorded in your cash ledger during this period (new sales, renewals, debt payments, and manual income)."
                  : "Dinero efectivamente cobrado e ingresado a tu caja en este periodo (ventas nuevas, renovaciones, cobros de deuda e ingresos manuales)."
              }
              accentColorClass="bg-emerald-500"
            >
              <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 transition-transform duration-150 hover:scale-110 hover:ring-2 hover:ring-emerald-500/25">
                <ArrowUpRight className="w-4 h-4" />
              </div>
            </CardInfoTooltip>
          </div>
          <p className="text-xl sm:text-2xl font-black font-cascadia text-emerald-600 dark:text-emerald-400">
            S/ {periodSummary.income.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {periodSummary.incomeCount}{" "}
            {periodSummary.incomeCount === 1
              ? isEn
                ? "collected payment"
                : "cobro registrado"
              : isEn
                ? "collected payments"
                : "cobros registrados"}
          </p>
        </div>

        {/* Egresos Reales */}
        <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#94949E]">
              {isEn ? "Expenses" : "Egresos Reales"}
            </span>
            <CardInfoTooltip
              title={isEn ? "Real Expenses" : "Egresos Reales"}
              description={
                isEn
                  ? "Cash outflows recorded in this period, including supplier payments, master account purchases, and manual operating expenses."
                  : "Salidas reales de dinero registradas en este periodo, como pagos a proveedores, compra de cuentas maestras y gastos operativos."
              }
              accentColorClass="bg-amber-500"
            >
              <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 transition-transform duration-150 hover:scale-110 hover:ring-2 hover:ring-amber-500/25">
                <ArrowDownRight className="w-4 h-4" />
              </div>
            </CardInfoTooltip>
          </div>
          <p className="text-xl sm:text-2xl font-black font-cascadia text-slate-900 dark:text-white">
            S/ {periodSummary.expense.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {periodSummary.expenseCount}{" "}
            {periodSummary.expenseCount === 1
              ? isEn
                ? "expense recorded"
                : "egreso registrado"
              : isEn
                ? "expenses recorded"
                : "egresos registrados"}
          </p>
        </div>

        {/* Utilidad Neta Real */}
        <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#94949E]">
              {isEn ? "Net Cash" : "Caja Neta Real"}
            </span>
            <CardInfoTooltip
              title={isEn ? "Net Cash" : "Caja Neta Real"}
              description={
                isEn
                  ? "Net cashflow result for the period (Real Income minus Expenses). Shows the actual liquidity left in your cash box."
                  : "Balance real del periodo: Ingresos Reales menos Egresos Reales. Refleja la ganancia líquida neta que quedó en caja."
              }
              accentColorClass={periodSummary.net >= 0 ? "bg-indigo-500" : "bg-rose-500"}
            >
              <div
                className={`p-1.5 rounded-lg transition-transform duration-150 hover:scale-110 hover:ring-2 ${
                  periodSummary.net >= 0
                    ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 hover:ring-indigo-500/25"
                    : "bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:ring-rose-500/25"
                }`}
              >
                <TrendingUp className="w-4 h-4" />
              </div>
            </CardInfoTooltip>
          </div>
          <p
            className={`text-xl sm:text-2xl font-black font-cascadia ${
              periodSummary.net >= 0
                ? "text-indigo-600 dark:text-indigo-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {periodSummary.net < 0 ? "-" : ""}S/{" "}
            {Math.abs(periodSummary.net).toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {selectedMonth === "all"
              ? isEn
                ? "Accumulated balance"
                : "Balance acumulado"
              : formatMonthLabel(selectedMonth, resolvedLanguage)}
          </p>
        </div>

        {/* Cuentas por Cobrar */}
        <button
          type="button"
          onClick={() => setActiveSubTab("receivables")}
          className="text-left p-4 rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] hover:border-amber-400/60 dark:hover:border-amber-500/40 shadow-xs transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#94949E]">
              {isEn ? "Receivables" : "Por Cobrar"}
            </span>
            <CardInfoTooltip
              title={isEn ? "Receivables" : "Por Cobrar"}
              description={
                isEn
                  ? "Total unpaid balance across all active client subscriptions with partial or pending payments. Click this card to review debtors."
                  : "Saldo total pendiente de cobro entre tus clientes activos con pagos parciales o fiados. Haz clic en la tarjeta para ver la lista."
              }
              accentColorClass="bg-rose-500"
            >
              <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 transition-transform duration-150 hover:scale-110 hover:ring-2 hover:ring-rose-500/25">
                <AlertCircle className="w-4 h-4" />
              </div>
            </CardInfoTooltip>
          </div>
          <p className="text-xl sm:text-2xl font-black font-cascadia text-rose-600 dark:text-rose-400">
            S/ {receivables.totalDebt.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {receivables.debtorSubscriptionsCount}{" "}
            {receivables.debtorSubscriptionsCount === 1
              ? isEn
                ? "pending service"
                : "servicio con saldo"
              : isEn
                ? "pending services"
                : "servicios con saldo"}
          </p>
        </button>
      </div>

      {/* Historical 6-Month Chart + Payment Method Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 6-Month Chart */}
        <div className="lg:col-span-2 p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white font-space">
                {isEn
                  ? "6-Month Historical Cashflow"
                  : "Comparativa Histórica (Últimos 6 meses)"}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#94949E]">
                {isEn
                  ? "Tap any month bar to filter its movements"
                  : "Toca un mes para filtrar sus movimientos"}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                {isEn ? "Income" : "Ingresos"}
              </span>
              <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
                {isEn ? "Expenses" : "Egresos"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-6 gap-2 sm:gap-3 items-end h-44 pt-4">
            {monthlySeries.map((pt) => {
              const incPct = Math.round((pt.income / maxSeriesValue) * 100);
              const expPct = Math.round((pt.expense / maxSeriesValue) * 100);
              const isSelected = selectedMonth === pt.monthKey;

              return (
                <button
                  key={pt.monthKey}
                  type="button"
                  onClick={() => setSelectedMonth(pt.monthKey)}
                  title={`${pt.label}: +S/ ${pt.income.toFixed(2)} | -S/ ${pt.expense.toFixed(2)} | Neto: S/ ${pt.net.toFixed(2)}`}
                  className={`flex flex-col items-center justify-end h-full p-1.5 rounded-xl transition-all cursor-pointer ${
                    isSelected
                      ? "bg-slate-100 dark:bg-[#1E1E26] ring-1 ring-slate-300 dark:ring-white/20"
                      : "hover:bg-slate-50 dark:hover:bg-[#1A1A20]"
                  }`}
                >
                  <div className="flex items-end justify-center gap-1 sm:gap-1.5 w-full flex-1 min-h-0 pb-1.5">
                    <div
                      className="w-2.5 sm:w-4 rounded-t-md bg-emerald-500/85 transition-all duration-300"
                      style={{
                        height: `${pt.income > 0 ? Math.max(8, incPct) : 3}%`,
                        opacity: pt.income > 0 ? 1 : 0.2,
                      }}
                    />
                    <div
                      className="w-2.5 sm:w-4 rounded-t-md bg-amber-500/85 transition-all duration-300"
                      style={{
                        height: `${pt.expense > 0 ? Math.max(8, expPct) : 3}%`,
                        opacity: pt.expense > 0 ? 1 : 0.2,
                      }}
                    />
                  </div>
                  <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 truncate w-full text-center">
                    {pt.label.split(" ")[0]}
                  </span>
                  <span
                    className={`text-[9px] font-cascadia truncate w-full text-center ${
                      pt.net >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-500"
                    }`}
                  >
                    {pt.net !== 0 ? `${pt.net > 0 ? "+" : "-"}${Math.round(Math.abs(pt.net))}` : "0"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Income by Payment Method */}
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white font-space flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-indigo-500" />
                <span>
                  {isEn ? "Collections by Method" : "Cobros por Método"}
                </span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#94949E]">
                {selectedMonth === "all"
                  ? isEn
                    ? "All history"
                    : "Todo el historial"
                  : formatMonthLabel(selectedMonth, resolvedLanguage)}
              </p>
            </div>
          </div>

          {methodBreakdown.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-6 text-center text-xs text-slate-400 dark:text-slate-500">
              <History className="w-6 h-6 mb-1.5 opacity-50" />
              <p>
                {isEn
                  ? "No collected payments in this period yet."
                  : "Sin cobros registrados en este periodo."}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 flex-1">
              {methodBreakdown.map((item) => (
                <div key={item.method} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: item.dotColor }}
                      />
                      <span>{item.label}</span>
                      <span className="text-[10px] font-normal text-slate-400">
                        ({item.count})
                      </span>
                    </span>
                    <span className="font-bold font-cascadia text-slate-900 dark:text-white">
                      S/ {item.total.toFixed(2)}{" "}
                      <span className="text-[10px] text-slate-400 font-normal">
                        ({item.percentage}%)
                      </span>
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-[#23232B] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(4, item.percentage)}%`,
                        backgroundColor: item.dotColor,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sub-Tabs & Filter Bar */}
      <div className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-xs overflow-hidden">
        <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-[#1F1F23] flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Wrapped tabs (no horizontal scrollbar on iPhone SE 375px) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveSubTab("transactions")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeSubTab === "transactions"
                  ? "bg-[#1A1A1A] text-white dark:bg-white dark:text-slate-950 shadow-xs"
                  : "bg-slate-100 dark:bg-[#1A1A1E] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#25252E]"
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>{isEn ? "Cash Movements" : "Movimientos de Caja"}</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-cascadia bg-black/10 dark:bg-white/15">
                {filteredTransactions.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab("receivables")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeSubTab === "receivables"
                  ? "bg-[#1A1A1A] text-white dark:bg-white dark:text-slate-950 shadow-xs"
                  : "bg-slate-100 dark:bg-[#1A1A1E] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#25252E]"
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
              <span>{isEn ? "Pending Debts" : "Cuentas por Cobrar"}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-cascadia ${
                  receivables.debtorSubscriptionsCount > 0
                    ? "bg-rose-500/20 text-rose-600 dark:text-rose-400"
                    : "bg-black/10 dark:bg-white/15"
                }`}
              >
                {receivables.debtorSubscriptionsCount}
              </span>
            </button>
          </div>

          {/* Search + Type & Method Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px] sm:w-48">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={
                  isEn ? "Search client or note..." : "Buscar cliente o nota..."
                }
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-slate-50 dark:bg-[#1A1A1E] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            {activeSubTab === "transactions" && (
              <>
                <select
                  value={txTypeFilter}
                  onChange={(e) => setTxTypeFilter(e.target.value as any)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-slate-50 dark:bg-[#1A1A1E] text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                >
                  <option value="all" className="dark:bg-[#141418]">
                    {isEn ? "All Types" : "Todos"}
                  </option>
                  <option value="income" className="dark:bg-[#141418]">
                    {isEn ? "Income (+)" : "Ingresos (+)"}
                  </option>
                  <option value="expense" className="dark:bg-[#141418]">
                    {isEn ? "Expenses (-)" : "Egresos (-)"}
                  </option>
                </select>

                <select
                  value={methodFilter}
                  onChange={(e) => setMethodFilter(e.target.value as any)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-slate-50 dark:bg-[#1A1A1E] text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                >
                  <option value="all" className="dark:bg-[#141418]">
                    {isEn ? "All Methods" : "Todos los métodos"}
                  </option>
                  {PAYMENT_METHODS.map((pm) => (
                    <option
                      key={pm.id}
                      value={pm.id}
                      className="dark:bg-[#141418]"
                    >
                      {isEn ? pm.labelEn : pm.labelEs}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>

        {/* Sub-Tab Content */}
        {activeSubTab === "transactions" ? (
          filteredTransactions.length === 0 ? (
            <div className="p-10 text-center">
              <Wallet className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2.5" />
              <h4 className="text-sm font-bold text-slate-800 dark:text-white mb-1">
                {isEn
                  ? "No cash movements in this period"
                  : "Sin movimientos registrados en este periodo"}
              </h4>
              <p className="text-xs text-slate-500 dark:text-[#94949E] max-w-md mx-auto mb-4">
                {isEn
                  ? "Payments from new clients, renewals, debt collections, supplier costs, and manual movements will appear here."
                  : "Aquí aparecerán automáticamente los cobros a clientes, renovaciones, cobros de deudas, compras a proveedores y movimientos manuales."}
              </p>
              <button
                type="button"
                onClick={() => setIsManualModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-[#1A1A1A] text-white dark:bg-white dark:text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {isEn ? "Add First Movement" : "Registrar Primer Movimiento"}
                </span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1F1F25]">
              {filteredTransactions.map((tx) => {
                const isIncome = tx.type === "income";
                const pmMeta = getPaymentMethodMeta(tx.paymentMethod);

                return (
                  <div
                    key={tx.id}
                    className="p-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/70 dark:hover:bg-[#18181E] transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                          isIncome
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {isIncome ? (
                          <ArrowUpRight className="w-4 h-4" />
                        ) : (
                          <ArrowDownRight className="w-4 h-4" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white break-words">
                            {tx.description}
                          </span>
                          <span className="px-2 py-0.2 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-[#22222B] text-slate-600 dark:text-slate-300">
                            {getCategoryLabel(tx.category)}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap mt-1 text-[11px] text-slate-500 dark:text-[#94949E]">
                          <span className="inline-flex items-center gap-1 font-cascadia">
                            <Calendar className="w-3 h-3" />
                            {formatDisplayDate(tx.date)}
                          </span>
                          <span
                            className={`px-2 py-0.2 rounded-full text-[10px] font-semibold ${pmMeta.badgeClass}`}
                          >
                            {getPaymentMethodLabel(
                              tx.paymentMethod,
                              resolvedLanguage,
                            )}
                          </span>
                          {tx.notes && (
                            <span className="italic truncate max-w-[220px]">
                              • {tx.notes}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-12 sm:pl-0">
                      <span
                        className={`text-sm sm:text-base font-black font-cascadia whitespace-nowrap ${
                          isIncome
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {isIncome ? "+" : "-"}S/ {Number(tx.amount).toFixed(2)}
                      </span>

                      {confirmDeleteId === tx.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              deleteTransaction(tx.id);
                            }}
                            className="p-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-500 cursor-pointer"
                            title={isEn ? "Confirm delete" : "Confirmar"}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="p-1.5 rounded-lg bg-slate-200 dark:bg-[#25252E] text-slate-700 dark:text-slate-300 cursor-pointer"
                            title={isEn ? "Cancel" : "Cancelar"}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(tx.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title={isEn ? "Delete movement" : "Eliminar movimiento"}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : filteredReceivables.length === 0 ? (
          <div className="p-10 text-center">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2.5 opacity-80" />
            <h4 className="text-sm font-bold text-slate-800 dark:text-white mb-1">
              {isEn
                ? "All active subscriptions are paid!"
                : "¡No tienes deudas pendientes por cobrar!"}
            </h4>
            <p className="text-xs text-slate-500 dark:text-[#94949E] max-w-md mx-auto">
              {isEn
                ? "Whenever you mark a client subscription as 'Pending' or 'Partial payment', it will show up here for quick collection."
                : "Cuando registres o renueves un servicio como 'Por cobrar' o 'Abono parcial', aparecerá aquí para hacer seguimiento y cobrar con 1 clic."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#1F1F25]">
            {filteredReceivables.map((item) => {
              const cutInfo = formatCutDateStatus(
                item.sub.cutDate,
                resolvedLanguage,
              );
              return (
                <div
                  key={`${item.client.id}-${item.sub.id}`}
                  className="p-3.5 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#18181E] transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-xl bg-white dark:bg-[#1E1E24] border border-slate-200 dark:border-[#2D2D35] flex items-center justify-center shrink-0 mt-0.5">
                      <PlatformIcon
                        platform={item.sub.serviceName}
                        className="w-4 h-4"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                          {item.client.name}
                        </span>
                        <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                          {getPlatformDisplayName(item.sub.serviceName)}
                        </span>
                        <span
                          className={`px-2 py-0.2 rounded-full text-[10px] font-bold ${cutInfo.badge}`}
                        >
                          {cutInfo.label}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 flex-wrap mt-1 text-[11px] text-slate-500 dark:text-[#94949E]">
                        <span>
                          Total:{" "}
                          <strong className="font-cascadia text-slate-700 dark:text-slate-200">
                            S/ {item.price.toFixed(2)}
                          </strong>
                        </span>
                        {item.amountPaid > 0 && (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            {isEn ? "Paid" : "Abonado"}:{" "}
                            <strong className="font-cascadia">
                              S/ {item.amountPaid.toFixed(2)}
                            </strong>
                          </span>
                        )}
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                          {isEn ? "Owed" : "Debe"}:{" "}
                          <strong className="font-cascadia">
                            S/ {item.pendingAmount.toFixed(2)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 pl-12 md:pl-0">
                    <button
                      type="button"
                      onClick={() =>
                        setWhatsAppDebtTarget({
                          clientName: item.client.name,
                          phone: item.client.phone,
                          sub: item.sub,
                          pendingAmount: item.pendingAmount,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setPaymentModalTarget({
                          client: item.client,
                          subscription: item.sub,
                        })
                      }
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>{isEn ? "Collect" : "Cobrar / Abonar"}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modals */}
      <ManualTransactionModal
        isOpen={isManualModalOpen}
        onClose={() => setIsManualModalOpen(false)}
        isEn={isEn}
        onSave={saveTransaction}
      />

      {paymentModalTarget && (
        <RecordPaymentModal
          isOpen={!!paymentModalTarget}
          onClose={() => setPaymentModalTarget(null)}
          client={paymentModalTarget.client}
          subscription={paymentModalTarget.subscription}
        />
      )}

      {whatsAppDebtTarget && (
        <WhatsAppModal
          isOpen={!!whatsAppDebtTarget}
          onClose={() => setWhatsAppDebtTarget(null)}
          clientName={whatsAppDebtTarget.clientName}
          serviceName={whatsAppDebtTarget.sub.serviceName}
          cutDate={whatsAppDebtTarget.sub.cutDate}
          email={whatsAppDebtTarget.sub.email}
          password={whatsAppDebtTarget.sub.password}
          profileName={whatsAppDebtTarget.sub.profileName}
          pin={whatsAppDebtTarget.sub.pin}
          phone={whatsAppDebtTarget.phone}
          price={whatsAppDebtTarget.pendingAmount || whatsAppDebtTarget.sub.price}
        />
      )}
    </div>
  );
};
