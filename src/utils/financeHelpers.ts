import {
  CashTransaction,
  Client,
  ClientSubscription,
  PaymentMethod,
  PaymentStatus,
} from "../types";

export interface PaymentMethodMeta {
  id: PaymentMethod;
  labelEs: string;
  labelEn: string;
  dotColor: string;
  badgeClass: string;
}

export const PAYMENT_METHODS: PaymentMethodMeta[] = [
  {
    id: "yape",
    labelEs: "Yape",
    labelEn: "Yape",
    dotColor: "#742284",
    badgeClass:
      "bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/20",
  },
  {
    id: "plin",
    labelEs: "Plin",
    labelEn: "Plin",
    dotColor: "#00B2A9",
    badgeClass:
      "bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/20",
  },
  {
    id: "transfer",
    labelEs: "Transferencia",
    labelEn: "Transfer",
    dotColor: "#3B82F6",
    badgeClass:
      "bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20",
  },
  {
    id: "cash",
    labelEs: "Efectivo",
    labelEn: "Cash",
    dotColor: "#10B981",
    badgeClass:
      "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20",
  },
  {
    id: "card",
    labelEs: "Tarjeta",
    labelEn: "Card",
    dotColor: "#6366F1",
    badgeClass:
      "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20",
  },
  {
    id: "other",
    labelEs: "Otro",
    labelEn: "Other",
    dotColor: "#64748B",
    badgeClass:
      "bg-slate-500/10 text-slate-700 dark:text-slate-300 border border-slate-500/20",
  },
];

export function getPaymentMethodMeta(method?: PaymentMethod): PaymentMethodMeta {
  return (
    PAYMENT_METHODS.find((m) => m.id === method) ||
    PAYMENT_METHODS[PAYMENT_METHODS.length - 1]
  );
}

export function getPaymentMethodLabel(
  method?: PaymentMethod,
  lang: string = "es",
): string {
  const meta = getPaymentMethodMeta(method);
  return lang === "en" ? meta.labelEn : meta.labelEs;
}

export function getTodayISODate(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthKey(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function normalizeToISODate(dateStr?: string): string {
  if (!dateStr) return getTodayISODate();
  const trimmed = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (slashMatch) {
    const day = slashMatch[1].padStart(2, "0");
    const month = slashMatch[2].padStart(2, "0");
    const year =
      slashMatch[3].length === 2 ? `20${slashMatch[3]}` : slashMatch[3];
    return `${year}-${month}-${day}`;
  }
  return trimmed;
}

export function getMonthKey(dateStr?: string): string {
  const iso = normalizeToISODate(dateStr);
  if (/^\d{4}-\d{2}/.test(iso)) {
    return iso.slice(0, 7);
  }
  return getCurrentMonthKey();
}

export function formatDisplayDate(isoDate?: string): string {
  if (!isoDate) return "";
  const iso = normalizeToISODate(isoDate);
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

const MONTH_NAMES_ES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];

const MONTH_NAMES_EN = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatMonthLabel(monthKey: string, lang: string = "es"): string {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthKey;
  const year = match[1];
  const monthIdx = Math.max(0, Math.min(11, parseInt(match[2], 10) - 1));
  const names = lang === "en" ? MONTH_NAMES_EN : MONTH_NAMES_ES;
  return `${names[monthIdx]} ${year}`;
}

export interface SubPaymentInfo {
  price: number;
  paymentStatus: PaymentStatus;
  amountPaid: number;
  pendingAmount: number;
  hasDebt: boolean;
}

export function getSubPaymentInfo(sub: ClientSubscription): SubPaymentInfo {
  const price = Math.max(0, Number(sub.price) || 0);
  // Retrocompatibilidad: las suscripciones previas sin paymentStatus se consideran pagadas
  const paymentStatus: PaymentStatus = sub.paymentStatus || "paid";

  if (paymentStatus === "paid") {
    return {
      price,
      paymentStatus: "paid",
      amountPaid: price,
      pendingAmount: 0,
      hasDebt: false,
    };
  }

  if (paymentStatus === "pending") {
    const rawPaid = Math.max(0, Number(sub.amountPaid) || 0);
    const amountPaid = price > 0 ? Math.min(price, rawPaid) : rawPaid;
    const pendingAmount =
      price > 0 ? Math.max(0, Number((price - amountPaid).toFixed(2))) : 0;
    return {
      price,
      paymentStatus: "pending",
      amountPaid,
      pendingAmount,
      hasDebt: price > 0 ? pendingAmount > 0.009 : true,
    };
  }

  // partial
  const amountPaid = Math.max(0, Number(sub.amountPaid) || 0);
  const pendingAmount =
    price > 0 ? Math.max(0, Number((price - amountPaid).toFixed(2))) : 0;
  return {
    price,
    paymentStatus: pendingAmount > 0.009 || price === 0 ? "partial" : "paid",
    amountPaid,
    pendingAmount,
    hasDebt: price > 0 ? pendingAmount > 0.009 : true,
  };
}

export interface ReceivableItem {
  client: Client;
  sub: ClientSubscription;
  price: number;
  amountPaid: number;
  pendingAmount: number;
  paymentStatus: PaymentStatus;
}

export interface ReceivablesSummary {
  totalDebt: number;
  debtorSubscriptionsCount: number;
  debtorClientsCount: number;
  items: ReceivableItem[];
}

export function getTotalReceivables(clients: Client[]): ReceivablesSummary {
  const items: ReceivableItem[] = [];
  const clientIdsWithDebt = new Set<string>();
  let totalDebt = 0;

  for (const client of clients) {
    if (client.status !== "active") continue;
    for (const sub of client.subscriptions || []) {
      const info = getSubPaymentInfo(sub);
      if (info.hasDebt) {
        totalDebt += info.pendingAmount;
        clientIdsWithDebt.add(client.id);
        items.push({
          client,
          sub,
          price: info.price,
          amountPaid: info.amountPaid,
          pendingAmount: info.pendingAmount,
          paymentStatus: info.paymentStatus,
        });
      }
    }
  }

  items.sort((a, b) => b.pendingAmount - a.pendingAmount);

  return {
    totalDebt: Number(totalDebt.toFixed(2)),
    debtorSubscriptionsCount: items.length,
    debtorClientsCount: clientIdsWithDebt.size,
    items,
  };
}

export interface MonthCashSummary {
  income: number;
  expense: number;
  net: number;
  count: number;
  incomeCount: number;
  expenseCount: number;
}

export function getMonthCashSummary(
  transactions: CashTransaction[],
  monthKey: string,
): MonthCashSummary {
  let income = 0;
  let expense = 0;
  let count = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  for (const tx of transactions) {
    if (monthKey !== "all" && getMonthKey(tx.date) !== monthKey) continue;
    const amt = Math.max(0, Number(tx.amount) || 0);
    count++;
    if (tx.type === "income") {
      income += amt;
      incomeCount++;
    } else {
      expense += amt;
      expenseCount++;
    }
  }

  return {
    income: Number(income.toFixed(2)),
    expense: Number(expense.toFixed(2)),
    net: Number((income - expense).toFixed(2)),
    count,
    incomeCount,
    expenseCount,
  };
}

export interface MonthlyCashPoint {
  monthKey: string;
  label: string;
  income: number;
  expense: number;
  net: number;
}

export function buildMonthlyCashSeries(
  transactions: CashTransaction[],
  monthsCount: number = 6,
  lang: string = "es",
): MonthlyCashPoint[] {
  const now = new Date();
  const points: MonthlyCashPoint[] = [];

  for (let i = monthsCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const summary = getMonthCashSummary(transactions, monthKey);
    points.push({
      monthKey,
      label: formatMonthLabel(monthKey, lang),
      income: summary.income,
      expense: summary.expense,
      net: summary.net,
    });
  }

  return points;
}

export interface MethodBreakdownItem {
  method: PaymentMethod;
  label: string;
  total: number;
  count: number;
  percentage: number;
  dotColor: string;
}

export function buildMethodBreakdown(
  transactions: CashTransaction[],
  monthKey: string,
  txType: "income" | "expense" = "income",
  lang: string = "es",
): MethodBreakdownItem[] {
  const totals = new Map<PaymentMethod, { total: number; count: number }>();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (tx.type !== txType) continue;
    if (monthKey !== "all" && getMonthKey(tx.date) !== monthKey) continue;
    const amt = Math.max(0, Number(tx.amount) || 0);
    if (amt <= 0) continue;
    const method: PaymentMethod = tx.paymentMethod || "other";
    const cur = totals.get(method) || { total: 0, count: 0 };
    cur.total += amt;
    cur.count += 1;
    totals.set(method, cur);
    grandTotal += amt;
  }

  return Array.from(totals.entries())
    .map(([method, data]) => {
      const meta = getPaymentMethodMeta(method);
      return {
        method,
        label: lang === "en" ? meta.labelEn : meta.labelEs,
        total: Number(data.total.toFixed(2)),
        count: data.count,
        percentage: grandTotal > 0 ? Math.round((data.total / grandTotal) * 100) : 0,
        dotColor: meta.dotColor,
      };
    })
    .sort((a, b) => b.total - a.total);
}

export function getAvailableMonthKeys(transactions: CashTransaction[]): string[] {
  const keys = new Set<string>([getCurrentMonthKey()]);
  for (const tx of transactions) {
    if (tx.date) keys.add(getMonthKey(tx.date));
  }
  return Array.from(keys).sort((a, b) => b.localeCompare(a));
}
