import { Client, Supplier } from "../types";
import { getDaysRemaining } from "./platformHelpers";
import { getTotalReceivables } from "./financeHelpers";
import { useMessageTemplateStore } from "../store/messageTemplateStore";

export type BrowserNotificationPermission =
  | "granted"
  | "denied"
  | "default"
  | "unsupported";

export interface DailySummaryMetrics {
  clientsDueToday: number;
  clientsExpired: number;
  suppliersDueToday: number;
  suppliersExpired: number;
  pendingCount: number;
  pendingAmount: number;
}

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission || "denied";
  }
}

export function isStandalonePWA(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function isScheduledTimeReached(
  scheduleHHMM: string,
  now = new Date(),
): boolean {
  const [hStr, mStr] = (scheduleHHMM || "09:00").split(":");
  const targetH = Number(hStr);
  const targetM = Number(mStr);
  if (isNaN(targetH) || isNaN(targetM)) return false;

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const targetMinutes = targetH * 60 + targetM;
  return nowMinutes >= targetMinutes;
}

export function buildDailySummaryMetrics(
  clients: Client[],
  suppliers: Supplier[],
): DailySummaryMetrics {
  let clientsDueToday = 0;
  let clientsExpired = 0;
  let suppliersDueToday = 0;
  let suppliersExpired = 0;

  for (const client of clients) {
    if (client.status !== "active") continue;
    for (const sub of client.subscriptions || []) {
      if (sub.status !== "active" || !sub.cutDate) continue;
      const days = getDaysRemaining(sub.cutDate);
      if (days === 0) clientsDueToday++;
      else if (days < 0) clientsExpired++;
    }
  }

  for (const supplier of suppliers) {
    for (const acc of supplier.accounts || []) {
      if (!acc.expirationDate) continue;
      const days = getDaysRemaining(acc.expirationDate);
      if (days === 0) suppliersDueToday++;
      else if (days < 0) suppliersExpired++;
    }
  }

  const receivables = getTotalReceivables(clients);

  return {
    clientsDueToday,
    clientsExpired,
    suppliersDueToday,
    suppliersExpired,
    pendingCount: receivables.debtorSubscriptionsCount,
    pendingAmount: receivables.totalDebt,
  };
}

export function buildDailySummaryNotification(
  metrics: DailySummaryMetrics,
  lang: "es" | "en",
): { title: string; body: string } {
  const businessName =
    useMessageTemplateStore.getState().businessName?.trim() ||
    "StreamManager Pro";

  const isEn = lang === "en";
  const parts: string[] = [];

  if (metrics.clientsDueToday > 0) {
    parts.push(
      isEn
        ? `${metrics.clientsDueToday} client${metrics.clientsDueToday === 1 ? "" : "s"} due today`
        : `${metrics.clientsDueToday} cliente${metrics.clientsDueToday === 1 ? "" : "s"} vence${metrics.clientsDueToday === 1 ? "" : "n"} hoy`,
    );
  }
  if (metrics.clientsExpired > 0) {
    parts.push(
      isEn
        ? `${metrics.clientsExpired} expired`
        : `${metrics.clientsExpired} vencido${metrics.clientsExpired === 1 ? "" : "s"}`,
    );
  }
  if (metrics.suppliersDueToday + metrics.suppliersExpired > 0) {
    const supTotal = metrics.suppliersDueToday + metrics.suppliersExpired;
    parts.push(
      isEn
        ? `${supTotal} supplier acct${supTotal === 1 ? "" : "s"} to renew`
        : `${supTotal} cuenta${supTotal === 1 ? "" : "s"} proveedor`,
    );
  }
  if (metrics.pendingCount > 0) {
    parts.push(
      isEn
        ? `${metrics.pendingCount} unpaid (S/ ${metrics.pendingAmount.toFixed(2)})`
        : `${metrics.pendingCount} por cobrar (S/ ${metrics.pendingAmount.toFixed(2)})`,
    );
  }

  const title = isEn
    ? `Daily Summary • ${businessName}`
    : `Resumen diario • ${businessName}`;

  const body =
    parts.length > 0
      ? parts.join(" · ")
      : isEn
        ? "All clear! No accounts due today or pending payments."
        : "¡Todo al día! No hay cuentas por vencer hoy ni cobros pendientes.";

  return { title, body };
}

export async function triggerLocalPushNotification(
  title: string,
  body: string,
): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return false;
  }
  if (Notification.permission !== "granted") {
    return false;
  }

  const options: NotificationOptions & { renotify?: boolean } = {
    body,
    icon: "/pwa-192x192.png",
    badge: "/pwa-192x192.png",
    tag: "streammanager-daily-summary",
    renotify: true,
  };

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fallback to standard Notification constructor below
  }

  try {
    const notif = new Notification(title, {
      body,
      icon: "/pwa-192x192.png",
      tag: "streammanager-daily-summary",
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore focus errors in restricted frames
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}
