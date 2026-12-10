import {
  Client,
  ClientSubscription,
  FreeProfile,
  Supplier,
  SupplierAccount,
} from "../types";
import { getDaysRemaining } from "./platformHelpers";

export function normStr(v?: string): string {
  return (v || "").toLowerCase().trim();
}

export function getPlatformFamily(serviceName?: string): string {
  const s = normStr(serviceName);
  if (s.startsWith("netflix")) return "netflix";
  if (s.startsWith("disney")) return "disney";
  if (s.startsWith("hbo max") || s === "max") return "hbomax";
  if (s.startsWith("prime")) return "prime";
  if (s.startsWith("youtube")) return "youtube";
  if (s.startsWith("paramount")) return "paramount";
  if (s.startsWith("spotify")) return "spotify";
  if (s.startsWith("crunchyroll")) return "crunchyroll";
  return s;
}

export function getDefaultPlatformCapacity(serviceName?: string): number {
  const s = normStr(serviceName);
  if (s.includes("perfil privado")) return 1;
  if (s.startsWith("netflix")) return 5;
  if (s.startsWith("disney")) return 7;
  if (s.startsWith("hbo max") || s === "max") return 5;
  if (s.startsWith("prime")) return 6;
  if (s.startsWith("paramount")) return 6;
  if (s.startsWith("youtube")) return 5;
  if (s.startsWith("spotify")) return 6;
  if (s.startsWith("crunchyroll")) return 4;
  if (s.startsWith("apple")) return 6;
  if (s.startsWith("vix")) return 4;
  if (s.includes("flujo") || s.includes("telelatino") || s.includes("movistar") || s === "dgo") {
    return 3;
  }
  return 5;
}

export function generateStrongPassword(length: number = 10): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "*#@$";
  const all = upper + lower + digits + symbols;

  let pwd =
    upper[Math.floor(Math.random() * upper.length)] +
    lower[Math.floor(Math.random() * lower.length)] +
    digits[Math.floor(Math.random() * digits.length)] +
    symbols[Math.floor(Math.random() * symbols.length)];

  for (let i = pwd.length; i < length; i++) {
    pwd += all[Math.floor(Math.random() * all.length)];
  }

  return pwd
    .split("")
    .sort(() => Math.random() - 0.5)
    .join("");
}

export interface AssignedSubscriptionSlot {
  client: Client;
  sub: ClientSubscription;
  daysRemaining: number;
  isExpired: boolean;
}

export interface ChurnedSubscriptionNotice {
  client: Client;
  sub: ClientSubscription;
  reason: "inactive_client" | "inactive_sub" | "expired_sub";
  churnKey: string;
}

export interface AccountOccupancyReport {
  capacity: number;
  occupiedCount: number;
  freeProfilesStock: number;
  availableSlots: number;
  isOversold: boolean;
  occupancyPct: number;
  activeAssigned: AssignedSubscriptionSlot[];
  activeUpToDateAssigned: AssignedSubscriptionSlot[];
  churnedOrExpired: ChurnedSubscriptionNotice[];
  unrotatedChurned: ChurnedSubscriptionNotice[];
  needsPasswordRotation: boolean;
  matchedFreeProfiles: FreeProfile[];
}

export function doesFreeProfileMatchAccount(
  fp: FreeProfile,
  account: SupplierAccount,
  supplier: Supplier,
): boolean {
  if (!fp) return false;
  if (fp.supplierAccountId && fp.supplierAccountId === account.id) {
    return true;
  }
  const fpEmail = normStr(fp.email);
  const accEmail = normStr(account.email);
  if (!fpEmail || !accEmail || fpEmail !== accEmail) return false;

  const fpFamily = getPlatformFamily(fp.serviceName);
  const accFamily = getPlatformFamily(account.serviceName);
  if (!fpFamily || fpFamily !== accFamily) return false;

  if (fp.supplierId && fp.supplierId !== supplier.id) return false;
  return true;
}

export function findLinkedSupplierAccount(
  fp: FreeProfile,
  suppliers: Supplier[],
): { supplier: Supplier; account: SupplierAccount } | null {
  if (!fp || !Array.isArray(suppliers)) return null;

  // 1. Direct ID match
  if (fp.supplierAccountId) {
    for (const sup of suppliers) {
      const acc = (sup.accounts || []).find((a) => a.id === fp.supplierAccountId);
      if (acc) return { supplier: sup, account: acc };
    }
  }

  // 2. Fallback match by email + platform family
  for (const sup of suppliers) {
    for (const acc of sup.accounts || []) {
      if (doesFreeProfileMatchAccount(fp, acc, sup)) {
        return { supplier: sup, account: acc };
      }
    }
  }

  return null;
}

export function doesSubscriptionMatchAccount(
  sub: ClientSubscription,
  account: SupplierAccount,
  supplier: Supplier,
  matchedProfileIds: Set<string>,
): boolean {
  if (!sub) return false;
  const subProfileId = sub.freeProfileId || sub.freeProfileSnapshot?.id;
  if (subProfileId && matchedProfileIds.has(subProfileId)) {
    return true;
  }

  const subSupNorm = normStr(sub.supplierName);
  const supNameNorm = normStr(supplier.name);
  if (subSupNorm && supNameNorm && subSupNorm !== supNameNorm) {
    return false;
  }

  const accEmail = normStr(account.email);
  if (!accEmail) return false;

  const subEmail = normStr(sub.email);
  const snapEmail = normStr(sub.freeProfileSnapshot?.email);
  const emailMatches = subEmail === accEmail || snapEmail === accEmail;
  if (!emailMatches) return false;

  const accFamily = getPlatformFamily(account.serviceName);
  const subFamily = getPlatformFamily(sub.serviceName);
  const snapFamily = getPlatformFamily(sub.freeProfileSnapshot?.serviceName);

  return (
    (Boolean(accFamily) && subFamily === accFamily) ||
    (Boolean(accFamily) && snapFamily === accFamily)
  );
}

export function getAccountOccupancyReport(
  account: SupplierAccount,
  supplier: Supplier,
  clients: Client[],
  freeProfiles: FreeProfile[],
): AccountOccupancyReport {
  const matchedFreeProfiles = (freeProfiles || []).filter((fp) =>
    doesFreeProfileMatchAccount(fp, account, supplier),
  );
  const matchedProfileIds = new Set(matchedFreeProfiles.map((fp) => fp.id));
  const freeProfilesStock = matchedFreeProfiles.reduce(
    (sum, fp) => sum + Math.max(0, Number(fp.quantity) || 0),
    0,
  );

  const activeAssigned: AssignedSubscriptionSlot[] = [];
  const activeUpToDateAssigned: AssignedSubscriptionSlot[] = [];
  const churnedOrExpired: ChurnedSubscriptionNotice[] = [];

  for (const client of clients || []) {
    if (!client || !Array.isArray(client.subscriptions)) continue;
    for (const sub of client.subscriptions) {
      if (!doesSubscriptionMatchAccount(sub, account, supplier, matchedProfileIds)) {
        continue;
      }

      const days = sub.cutDate ? getDaysRemaining(sub.cutDate) : 999;
      const isExpired = sub.status === "expired" || (days !== 999 && days < 0);

      if (client.status === "active" && sub.status !== "inactive") {
        const slot: AssignedSubscriptionSlot = {
          client,
          sub,
          daysRemaining: days,
          isExpired,
        };
        activeAssigned.push(slot);
        if (!isExpired) {
          activeUpToDateAssigned.push(slot);
        }
      }

      if (client.status === "inactive") {
        churnedOrExpired.push({
          client,
          sub,
          reason: "inactive_client",
          churnKey: `${client.id}:${sub.id}:${sub.cutDate || "none"}:inactive_client`,
        });
      } else if (sub.status === "inactive") {
        churnedOrExpired.push({
          client,
          sub,
          reason: "inactive_sub",
          churnKey: `${client.id}:${sub.id}:${sub.cutDate || "none"}:inactive_sub`,
        });
      } else if (isExpired) {
        churnedOrExpired.push({
          client,
          sub,
          reason: "expired_sub",
          churnKey: `${client.id}:${sub.id}:${sub.cutDate || "none"}:expired_sub`,
        });
      }
    }
  }

  activeAssigned.sort((a, b) => a.daysRemaining - b.daysRemaining);
  activeUpToDateAssigned.sort((a, b) => a.daysRemaining - b.daysRemaining);

  const capacity = Math.max(
    1,
    Number(account.maxProfiles) || getDefaultPlatformCapacity(account.serviceName),
  );
  const occupiedCount = activeAssigned.length;
  const availableSlots = Math.max(0, capacity - occupiedCount);
  const isOversold = occupiedCount > capacity;
  const occupancyPct = Math.min(100, Math.round((occupiedCount / capacity) * 100));

  const rotatedKeys = new Set(account.rotatedOutSubIds || []);
  const unrotatedChurned = churnedOrExpired.filter(
    (entry) => !rotatedKeys.has(entry.churnKey),
  );

  return {
    capacity,
    occupiedCount,
    freeProfilesStock,
    availableSlots,
    isOversold,
    occupancyPct,
    activeAssigned,
    activeUpToDateAssigned,
    churnedOrExpired,
    unrotatedChurned,
    needsPasswordRotation: unrotatedChurned.length > 0,
    matchedFreeProfiles,
  };
}
