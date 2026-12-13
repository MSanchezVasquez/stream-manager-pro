import { ClientSubscription, ComboPackage, PublicClientPortalSub } from "../types";
import { getSubPaymentInfo } from "./financeHelpers";

/**
 * Splits a total amount cleanly into 2-decimal parts whose exact sum equals `totalAmount`.
 * Uses optional `weights` (e.g. previous member prices) to preserve proportions.
 */
export function allocateComboPrice(
  totalAmount: number,
  count: number,
  weights?: number[],
): number[] {
  if (count <= 0) return [];
  const totalCents = Math.max(0, Math.round((Number(totalAmount) || 0) * 100));
  if (totalCents === 0) return Array(count).fill(0);

  const validWeights =
    weights && weights.length === count && weights.some((w) => w > 0)
      ? weights.map((w) => Math.max(0, Number(w) || 0))
      : Array(count).fill(1);

  const weightSum = validWeights.reduce((acc, w) => acc + w, 0) || count;
  const rawCents = validWeights.map((w) => Math.floor((totalCents * w) / weightSum));
  let remainder = totalCents - rawCents.reduce((acc, c) => acc + c, 0);

  let idx = 0;
  while (remainder > 0) {
    rawCents[idx % count] += 1;
    remainder -= 1;
    idx += 1;
  }

  return rawCents.map((c) => Number((c / 100).toFixed(2)));
}

/**
 * Distributes a partial or full payment amount across a list of member prices/balances.
 */
export function splitComboAmountPaid(
  amountPaid: number,
  memberMaxes: number[],
): number[] {
  const count = memberMaxes.length;
  if (count === 0) return [];
  let remainingCents = Math.max(0, Math.round((Number(amountPaid) || 0) * 100));
  const resultCents = Array(count).fill(0);

  // Fill sequentially up to each item's remaining balance/price so items settle cleanly
  for (let i = 0; i < count; i++) {
    if (remainingCents <= 0) break;
    const capCents = Math.max(0, Math.round((Number(memberMaxes[i]) || 0) * 100));
    const take = capCents > 0 ? Math.min(capCents, remainingCents) : remainingCents;
    resultCents[i] = take;
    remainingCents -= take;
  }

  // If payment exceeds memberMaxes sum (e.g. price was 0 or extra), attach to first item
  if (remainingCents > 0 && count > 0) {
    resultCents[0] += remainingCents;
  }

  return resultCents.map((c) => Number((c / 100).toFixed(2)));
}

export type SubscriptionGroupEntry<T extends { id: string; comboGroupId?: string; comboName?: string; comboTotalPrice?: number; price?: number }> =
  | {
      kind: "combo";
      comboGroupId: string;
      comboName: string;
      comboTotalPrice: number;
      comboRegularPrice?: number;
      subs: T[];
    }
  | {
      kind: "single";
      sub: T;
    };

/**
 * Groups an ordered subscription list into multi-platform combos (when >= 2 items share
 * `comboGroupId`, or even 1 filtered item when it carries combo metadata) while preserving visual order.
 */
export function groupSubscriptionsByCombo<
  T extends {
    id: string;
    comboGroupId?: string;
    comboName?: string;
    comboTotalPrice?: number;
    comboRegularPrice?: number;
    price?: number;
  },
>(subs: T[]): SubscriptionGroupEntry<T>[] {
  const groupsMap = new Map<string, T[]>();
  for (const sub of subs) {
    if (sub.comboGroupId) {
      const list = groupsMap.get(sub.comboGroupId) || [];
      list.push(sub);
      groupsMap.set(sub.comboGroupId, list);
    }
  }

  const emittedGroups = new Set<string>();
  const result: SubscriptionGroupEntry<T>[] = [];

  for (const sub of subs) {
    if (!sub.comboGroupId) {
      result.push({ kind: "single", sub });
      continue;
    }

    if (emittedGroups.has(sub.comboGroupId)) continue;
    emittedGroups.add(sub.comboGroupId);

    const members = groupsMap.get(sub.comboGroupId) || [sub];
    const sumMembersPrice = Number(
      members.reduce((acc, m) => acc + (Number(m.price) || 0), 0).toFixed(2),
    );
    const declaredTotal = members.find(
      (m) => typeof m.comboTotalPrice === "number" && m.comboTotalPrice > 0,
    )?.comboTotalPrice;
    const regularPrice = members.find(
      (m) => typeof m.comboRegularPrice === "number" && m.comboRegularPrice > 0,
    )?.comboRegularPrice;
    const comboName =
      members.find((m) => m.comboName?.trim())?.comboName?.trim() ||
      `Combo (${members.length})`;

    result.push({
      kind: "combo",
      comboGroupId: sub.comboGroupId,
      comboName,
      comboTotalPrice: sumMembersPrice > 0 ? sumMembersPrice : declaredTotal || 0,
      comboRegularPrice: regularPrice,
      subs: members,
    });
  }

  return result;
}

export function getComboSummaryStats(subs: ClientSubscription[]) {
  let totalPrice = 0;
  let totalPaid = 0;
  let pendingBalance = 0;
  let hasDebt = false;

  for (const sub of subs) {
    const pay = getSubPaymentInfo(sub);
    totalPrice += pay.price;
    totalPaid += pay.amountPaid;
    pendingBalance += pay.pendingAmount;
    if (pay.hasDebt) hasDebt = true;
  }

  return {
    totalPrice: Number(totalPrice.toFixed(2)),
    totalPaid: Number(totalPaid.toFixed(2)),
    pendingBalance: Number(pendingBalance.toFixed(2)),
    hasDebt,
  };
}

export function getComboSavingsPercent(
  comboPrice: number,
  regularPrice?: number,
): number | null {
  if (!regularPrice || regularPrice <= 0 || comboPrice >= regularPrice) {
    return null;
  }
  const pct = Math.round(((regularPrice - comboPrice) / regularPrice) * 100);
  return pct > 0 ? pct : null;
}

export function formatComboCatalogSummary(
  combo: ComboPackage,
  isEn = false,
): string {
  const unitLabel =
    combo.periodUnit === "days"
      ? isEn
        ? combo.periodValue === 1
          ? "day"
          : "days"
        : combo.periodValue === 1
          ? "día"
          : "días"
      : combo.periodUnit === "years"
        ? isEn
          ? combo.periodValue === 1
            ? "year"
            : "years"
          : combo.periodValue === 1
            ? "año"
            : "años"
        : isEn
          ? combo.periodValue === 1
            ? "month"
            : "months"
          : combo.periodValue === 1
            ? "mes"
            : "meses";
  return `${combo.services.length} ${isEn ? "services" : "plataformas"} · S/ ${combo.price.toFixed(2)} / ${combo.periodValue} ${unitLabel}`;
}

export function formatPortalComboMeta(subs: PublicClientPortalSub[]): {
  totalPrice: number;
} {
  const total = subs.reduce((acc, s) => acc + (Number(s.price) || 0), 0);
  return { totalPrice: Number(total.toFixed(2)) };
}
