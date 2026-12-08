import { CashTransaction, Client } from "../types";
import {
  formatDisplayDate,
  formatMonthLabel,
  getMonthCashSummary,
  getMonthKey,
  getPaymentMethodLabel,
  getSubPaymentInfo,
  getTodayISODate,
  getTotalReceivables,
} from "./financeHelpers";
import { getDaysRemaining, getPlatformDisplayName } from "./platformHelpers";

function escapeCSVCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCSV(
  filename: string,
  headers: string[],
  rows: unknown[][],
): void {
  const csvLines = [
    headers.map(escapeCSVCell).join(","),
    ...rows.map((row) => row.map(escapeCSVCell).join(",")),
  ];
  // UTF-8 BOM para que Microsoft Excel reconozca tildes y símbolos automáticamente
  const bom = "\uFEFF";
  const blob = new Blob([bom + csvLines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportCashLedgerCSV(
  transactions: CashTransaction[],
  selectedMonth: string,
  lang: "es" | "en" = "es",
): void {
  const isEn = lang === "en";
  const filtered =
    selectedMonth === "all"
      ? transactions
      : transactions.filter((tx) => getMonthKey(tx.date) === selectedMonth);

  const summary = getMonthCashSummary(transactions, selectedMonth);

  const categoryLabel = (cat: CashTransaction["category"]) => {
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

  const headers = isEn
    ? [
        "Date",
        "Type",
        "Category",
        "Description",
        "Client / Supplier",
        "Platform",
        "Payment Method",
        "Amount (S/)",
        "Notes",
      ]
    : [
        "Fecha",
        "Tipo",
        "Categoría",
        "Descripción",
        "Cliente / Proveedor",
        "Plataforma",
        "Método de Pago",
        "Monto (S/)",
        "Notas",
      ];

  const rows: unknown[][] = filtered.map((tx) => [
    formatDisplayDate(tx.date),
    tx.type === "income"
      ? isEn
        ? "Income (+)"
        : "Ingreso (+)"
      : isEn
        ? "Expense (-)"
        : "Egreso (-)",
    categoryLabel(tx.category),
    tx.description || "",
    tx.clientName || tx.supplierName || "",
    tx.serviceName ? getPlatformDisplayName(tx.serviceName) : "",
    getPaymentMethodLabel(tx.paymentMethod, lang),
    tx.type === "income"
      ? Number(tx.amount).toFixed(2)
      : (-Number(tx.amount)).toFixed(2),
    tx.notes || "",
  ]);

  rows.push([]);
  rows.push([
    isEn ? "PERIOD SUMMARY" : "RESUMEN DEL PERIODO",
    selectedMonth === "all"
      ? isEn
        ? "All History"
        : "Todo el historial"
      : formatMonthLabel(selectedMonth, lang),
    "",
    "",
    "",
    "",
    isEn ? "TOTAL INCOME" : "TOTAL INGRESOS",
    summary.income.toFixed(2),
    "",
  ]);
  rows.push([
    "",
    "",
    "",
    "",
    "",
    "",
    isEn ? "TOTAL EXPENSES" : "TOTAL EGRESOS",
    (-summary.expense).toFixed(2),
    "",
  ]);
  rows.push([
    "",
    "",
    "",
    "",
    "",
    "",
    isEn ? "NET PROFIT / CASH" : "GANANCIA / CAJA NETA",
    summary.net.toFixed(2),
    "",
  ]);

  const periodSlug = selectedMonth === "all" ? "historico" : selectedMonth;
  const filename = `streammanager_caja_${periodSlug}.csv`;
  downloadCSV(filename, headers, rows);
}

export function exportClientsPortfolioCSV(
  clients: Client[],
  lang: "es" | "en" = "es",
): void {
  const isEn = lang === "en";
  const headers = isEn
    ? [
        "Client",
        "Phone",
        "Client Status",
        "Platform",
        "Profile",
        "PIN",
        "Email",
        "Hire Date",
        "Cut Date",
        "Days Remaining",
        "Price (S/)",
        "Payment Status",
        "Amount Paid (S/)",
        "Pending Debt (S/)",
        "Payment Method",
      ]
    : [
        "Cliente",
        "Teléfono",
        "Estado Cliente",
        "Plataforma",
        "Perfil",
        "PIN",
        "Correo",
        "Contratación",
        "Fecha Corte",
        "Días Restantes",
        "Precio (S/)",
        "Estado Pago",
        "Abonado (S/)",
        "Saldo Pendiente (S/)",
        "Método de Pago",
      ];

  const rows: unknown[][] = [];

  for (const client of clients) {
    const subs = client.subscriptions || [];
    if (subs.length === 0) {
      rows.push([
        client.name,
        client.phone || "",
        client.status === "active"
          ? isEn
            ? "Active"
            : "Activo"
          : isEn
            ? "Inactive"
            : "Inactivo",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "0.00",
        "",
        "0.00",
        "0.00",
        "",
      ]);
      continue;
    }

    for (const sub of subs) {
      const days = sub.cutDate ? getDaysRemaining(sub.cutDate) : "";
      const payInfo = getSubPaymentInfo(sub);
      const payLabel =
        payInfo.paymentStatus === "paid"
          ? isEn
            ? "Paid"
            : "Pagado"
          : payInfo.paymentStatus === "partial"
            ? isEn
              ? "Partial"
              : "Abono"
            : isEn
              ? "Unpaid"
              : "Por cobrar";

      rows.push([
        client.name,
        client.phone || "",
        client.status === "active"
          ? isEn
            ? "Active"
            : "Activo"
          : isEn
            ? "Inactive"
            : "Inactivo",
        getPlatformDisplayName(sub.serviceName),
        sub.profileName || "",
        sub.pin || "",
        sub.email || "",
        sub.hireDate || "",
        sub.cutDate || "",
        typeof days === "number" && days === 999 ? "" : days,
        payInfo.price.toFixed(2),
        payLabel,
        payInfo.amountPaid.toFixed(2),
        payInfo.pendingAmount.toFixed(2),
        sub.paymentMethod ? getPaymentMethodLabel(sub.paymentMethod, lang) : "",
      ]);
    }
  }

  downloadCSV(`streammanager_cartera_clientes_${getTodayISODate()}.csv`, headers, rows);
}

export function exportReceivablesCSV(
  clients: Client[],
  lang: "es" | "en" = "es",
): void {
  const isEn = lang === "en";
  const receivables = getTotalReceivables(clients);
  const headers = isEn
    ? [
        "Client",
        "Phone",
        "Platform",
        "Profile",
        "Cut Date",
        "Total Price (S/)",
        "Amount Paid (S/)",
        "Pending Debt (S/)",
      ]
    : [
        "Cliente",
        "Teléfono",
        "Plataforma",
        "Perfil",
        "Fecha Corte",
        "Precio Total (S/)",
        "Abonado (S/)",
        "Saldo Pendiente (S/)",
      ];

  const rows: unknown[][] = receivables.items.map((item) => [
    item.client.name,
    item.client.phone || "",
    getPlatformDisplayName(item.sub.serviceName),
    item.sub.profileName || "",
    item.sub.cutDate || "",
    item.price.toFixed(2),
    item.amountPaid.toFixed(2),
    item.pendingAmount.toFixed(2),
  ]);

  rows.push([]);
  rows.push([
    isEn ? "TOTAL PENDING RECEIVABLES" : "TOTAL POR COBRAR",
    "",
    "",
    "",
    "",
    "",
    "",
    receivables.totalDebt.toFixed(2),
  ]);

  downloadCSV(`streammanager_por_cobrar_${getTodayISODate()}.csv`, headers, rows);
}
