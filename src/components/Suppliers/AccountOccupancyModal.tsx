import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Users,
  AlertTriangle,
  ArrowRightLeft,
  Check,
  KeyRound,
  ShieldAlert,
  Minus,
  Plus,
  User,
  Lock,
  Calendar,
  Sparkles,
} from "lucide-react";
import { Client, ClientSubscription, FreeProfile, Supplier, SupplierAccount } from "../../types";
import { useDataStore } from "../../store/dataStore";
import { useTranslation } from "../../utils/translations";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";
import {
  formatCutDateStatus,
  getPlatformBadgeProps,
  getPlatformConfig,
  getPlatformDisplayName,
} from "../../utils/platformHelpers";
import { PlatformIcon } from "../common/PlatformIcon";
import {
  getAccountOccupancyReport,
  getPlatformFamily,
} from "../../utils/supplierOccupancyHelpers";

interface AccountOccupancyModalProps {
  isOpen: boolean;
  onClose: () => void;
  supplier: Supplier;
  account: SupplierAccount;
  onOpenPasswordRotation?: () => void;
}

export const AccountOccupancyModal: React.FC<AccountOccupancyModalProps> = ({
  isOpen,
  onClose,
  supplier,
  account,
  onOpenPasswordRotation,
}) => {
  useBodyScrollLock(isOpen);
  const { resolvedLanguage } = useTranslation();
  const isEn = resolvedLanguage === "en";

  const { clients, suppliers, freeProfiles, saveSupplier, saveClient, saveFreeProfile } =
    useDataStore();

  const [reassigningSubKey, setReassigningSubKey] = useState<string | null>(null);
  const [targetAccountValue, setTargetAccountValue] = useState<string>("");
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [publishingFree, setPublishingFree] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Obtener la versión más actualizada del proveedor/cuenta desde el store
  const currentSupplier =
    suppliers.find((s) => s.id === supplier.id) || supplier;
  const currentAccount =
    currentSupplier.accounts.find((a) => a.id === account.id) || account;

  const report = useMemo(
    () =>
      getAccountOccupancyReport(
        currentAccount,
        currentSupplier,
        clients,
        freeProfiles,
      ),
    [currentAccount, currentSupplier, clients, freeProfiles],
  );

  // Lista de otras cuentas de proveedor candidatas para reasignar
  const reassignCandidates = useMemo(() => {
    const currentFamily = getPlatformFamily(currentAccount.serviceName);
    const list: Array<{
      key: string;
      supplier: Supplier;
      account: SupplierAccount;
      occupied: number;
      capacity: number;
      sameFamily: boolean;
    }> = [];

    for (const sup of suppliers) {
      for (const acc of sup.accounts || []) {
        if (acc.id === currentAccount.id) continue;
        const r = getAccountOccupancyReport(acc, sup, clients, freeProfiles);
        list.push({
          key: `${sup.id}::${acc.id}`,
          supplier: sup,
          account: acc,
          occupied: r.occupiedCount,
          capacity: r.capacity,
          sameFamily: getPlatformFamily(acc.serviceName) === currentFamily,
        });
      }
    }

    list.sort((a, b) => {
      if (a.sameFamily !== b.sameFamily) return a.sameFamily ? -1 : 1;
      const aFree = a.capacity - a.occupied;
      const bFree = b.capacity - b.occupied;
      return bFree - aFree;
    });

    return list;
  }, [suppliers, currentAccount, clients, freeProfiles]);

  if (!isOpen) return null;

  const platConfig = getPlatformConfig(currentAccount.serviceName);
  const badgeProps = getPlatformBadgeProps(platConfig);

  const handleUpdateCapacity = async (newCap: number) => {
    const safeCap = Math.max(1, Math.min(50, newCap));
    const updatedAccounts = currentSupplier.accounts.map((a) =>
      a.id === currentAccount.id ? { ...a, maxProfiles: safeCap } : a,
    );
    await saveSupplier({
      ...currentSupplier,
      accounts: updatedAccounts,
    });
  };

  const handlePublishToFreeProfiles = async () => {
    if (report.availableSlots <= 0) return;
    setPublishingFree(true);
    try {
      const existing = report.matchedFreeProfiles[0];
      const payload: FreeProfile = existing
        ? {
            ...existing,
            quantity: report.availableSlots,
            email: currentAccount.email,
            password: currentAccount.password || existing.password,
            browser: currentAccount.browser || existing.browser,
            supplierId: currentSupplier.id,
            supplierName: currentSupplier.name,
            supplierAccountId: currentAccount.id,
            expirationDate:
              currentAccount.expirationDate || existing.expirationDate,
          }
        : {
            id: `fp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            serviceName: currentAccount.serviceName,
            quantity: report.availableSlots,
            email: currentAccount.email,
            password: currentAccount.password,
            browser: currentAccount.browser || "Google Chrome",
            notes: currentAccount.notes || "",
            supplierId: currentSupplier.id,
            supplierName: currentSupplier.name,
            supplierAccountId: currentAccount.id,
            expirationDate: currentAccount.expirationDate,
          };

      const ok = await saveFreeProfile(payload);
      if (ok) {
        setFeedback(
          isEn
            ? `${report.availableSlots} free slot(s) synced to Free Profiles`
            : `${report.availableSlots} cupo(s) publicado(s) en Perfiles Libres`,
        );
        setTimeout(() => setFeedback(null), 3500);
      }
    } finally {
      setPublishingFree(false);
    }
  };

  const handleConfirmReassign = async (
    client: Client,
    sub: ClientSubscription,
  ) => {
    if (!targetAccountValue) return;
    const [targetSupId, targetAccId] = targetAccountValue.split("::");
    const targetSup = suppliers.find((s) => s.id === targetSupId);
    const targetAcc = targetSup?.accounts.find((a) => a.id === targetAccId);
    if (!targetSup || !targetAcc) return;

    const subKey = `${client.id}:${sub.id}`;
    setSavingKey(subKey);

    const updatedSubs = client.subscriptions.map((s) => {
      if (s.id !== sub.id) return s;
      const nextSub: ClientSubscription = {
        ...s,
        email: targetAcc.email,
        password: targetAcc.password,
        supplierName: targetSup.name,
        isFromFreeProfile: false,
      };
      // Desvincular snapshot anterior si apuntaba al perfil libre antiguo
      delete nextSub.freeProfileId;
      delete nextSub.freeProfileSnapshot;
      return nextSub;
    });

    const ok = await saveClient({
      ...client,
      subscriptions: updatedSubs,
    });

    setSavingKey(null);
    if (ok) {
      setReassigningSubKey(null);
      setTargetAccountValue("");
      setFeedback(
        isEn
          ? `${client.name} moved to ${targetAcc.email}`
          : `${client.name} reasignado a ${targetAcc.email}`,
      );
      setTimeout(() => setFeedback(null), 3000);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/50 dark:bg-black/70 backdrop-blur-[2px] animate-fade-in overscroll-contain"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-[#22222A] flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`${badgeProps.className.replace(/\bshrink-0\b/g, "")} inline-flex items-center gap-1.5`}
                style={badgeProps.style}
              >
                <PlatformIcon
                  platform={currentAccount.serviceName}
                  className="w-3.5 h-3.5 shrink-0"
                />
                <span>{getPlatformDisplayName(currentAccount.serviceName)}</span>
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-[#94949E]">
                {currentSupplier.name}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white font-mono truncate">
              {currentAccount.email}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1F1F26] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-5">
          {/* Occupancy Summary Strip */}
          <div
            className={`p-3.5 rounded-xl border space-y-3 ${
              report.isOversold
                ? "bg-rose-50/70 dark:bg-rose-950/25 border-rose-300/70 dark:border-rose-500/30"
                : "bg-slate-50/80 dark:bg-[#1A1A20] border-slate-200 dark:border-[#2A2A34]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`p-2 rounded-xl border ${
                    report.isOversold
                      ? "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30"
                      : "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20"
                  }`}
                >
                  {report.isOversold ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : (
                    <Users className="w-4 h-4" />
                  )}
                </div>
                <div>
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                    <span>
                      {report.occupiedCount} / {report.capacity}{" "}
                      {isEn ? "profiles occupied" : "perfiles ocupados"}
                    </span>
                    {report.isOversold && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                        {isEn ? "OVERSOLD" : "SOBREVENDIDA"}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-[#94949E]">
                    {report.isOversold
                      ? isEn
                        ? `${report.occupiedCount - report.capacity} excess client(s) assigned to this account`
                        : `${report.occupiedCount - report.capacity} cliente(s) por encima de la capacidad`
                      : isEn
                        ? `${report.availableSlots} slot(s) free by capacity · ${report.freeProfilesStock} in Free Profiles stock`
                        : `${report.availableSlots} cupo(s) disponible(s) · ${report.freeProfilesStock} en stock de Perfiles Libres`}
                  </p>
                </div>
              </div>

              {/* Capacity stepper */}
              <div className="flex items-center gap-1.5 bg-white dark:bg-[#121216] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2A2A34]">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-[#94949E] mr-1">
                  {isEn ? "Capacity:" : "Cupo:"}
                </span>
                <button
                  type="button"
                  onClick={() => handleUpdateCapacity(report.capacity - 1)}
                  className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1F1F26] text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-6 text-center text-xs font-bold font-cascadia text-slate-900 dark:text-white">
                  {report.capacity}
                </span>
                <button
                  type="button"
                  onClick={() => handleUpdateCapacity(report.capacity + 1)}
                  className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1F1F26] text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Progress bar */}
            <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-[#262630] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  report.isOversold
                    ? "bg-rose-500"
                    : report.occupiedCount >= report.capacity
                      ? "bg-amber-500"
                      : "bg-emerald-500"
                }`}
                style={{ width: `${report.occupancyPct}%` }}
              />
            </div>

            {report.availableSlots > 0 &&
              report.freeProfilesStock !== report.availableSlots && (
                <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] text-slate-600 dark:text-[#94949E]">
                    {report.matchedFreeProfiles.length > 0
                      ? isEn
                        ? `Free Profiles has ${report.freeProfilesStock}, real free slots: ${report.availableSlots}`
                        : `Perfiles Libres tiene ${report.freeProfilesStock}, cupos reales: ${report.availableSlots}`
                      : isEn
                        ? `${report.availableSlots} slot(s) not yet published in Free Profiles`
                        : `${report.availableSlots} cupo(s) aún sin publicar en Perfiles Libres`}
                  </span>
                  <button
                    type="button"
                    disabled={publishingFree}
                    onClick={handlePublishToFreeProfiles}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>
                      {report.matchedFreeProfiles.length > 0
                        ? isEn
                          ? `Sync to ${report.availableSlots}`
                          : `Actualizar a ${report.availableSlots}`
                        : isEn
                          ? `Publish ${report.availableSlots} to Free Profiles`
                          : `Publicar ${report.availableSlots} en Perfiles Libres`}
                    </span>
                  </button>
                </div>
              )}
          </div>

          {feedback && (
            <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Password Audit Alert if needed */}
          {report.needsPasswordRotation && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <div className="text-xs text-amber-800 dark:text-amber-200">
                  <strong>
                    {isEn
                      ? `${report.unrotatedChurned.length} expired/inactive client(s) still know this password`
                      : `${report.unrotatedChurned.length} cliente(s) vencido(s)/inactivo(s) aún conocen esta clave`}
                  </strong>
                </div>
              </div>
              {onOpenPasswordRotation && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPasswordRotation();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{isEn ? "Rotate Password" : "Rotar clave"}</span>
                </button>
              )}
            </div>
          )}

          {/* Active Assigned Clients List */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#94949E]">
              {isEn
                ? `Active Clients on this Account (${report.activeAssigned.length})`
                : `Clientes usando esta cuenta (${report.activeAssigned.length})`}
            </h4>

            {report.activeAssigned.length === 0 ? (
              <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-[#26262E] text-xs text-slate-500 dark:text-[#94949E]">
                {isEn
                  ? "No active clients currently matched to this account."
                  : "No hay clientes activos asignados a esta cuenta actualmente."}
              </div>
            ) : (
              <div className="space-y-2">
                {report.activeAssigned.map(({ client, sub }) => {
                  const subKey = `${client.id}:${sub.id}`;
                  const isReassigning = reassigningSubKey === subKey;
                  const statusInfo = formatCutDateStatus(
                    sub.cutDate,
                    resolvedLanguage,
                  );

                  return (
                    <div
                      key={subKey}
                      className="p-3 rounded-xl border border-slate-200 dark:border-[#262630] bg-slate-50/60 dark:bg-[#18181E] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                              <User className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                              <span className="truncate">{client.name}</span>
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusInfo.badge}`}
                            >
                              {statusInfo.label}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {sub.profileName && (
                              <span>
                                {isEn ? "Profile:" : "Perfil:"}{" "}
                                <strong className="text-slate-700 dark:text-slate-200">
                                  {sub.profileName}
                                </strong>
                              </span>
                            )}
                            {sub.pin && (
                              <span className="inline-flex items-center gap-1 font-mono">
                                <Lock className="w-3 h-3" />
                                PIN: {sub.pin}
                              </span>
                            )}
                            {sub.cutDate && (
                              <span className="inline-flex items-center gap-1 font-cascadia">
                                <Calendar className="w-3 h-3" />
                                {sub.cutDate}
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (isReassigning) {
                              setReassigningSubKey(null);
                            } else {
                              setReassigningSubKey(subKey);
                              const firstSameFamily = reassignCandidates.find(
                                (c) => c.sameFamily && c.occupied < c.capacity,
                              );
                              setTargetAccountValue(
                                firstSameFamily?.key ||
                                  reassignCandidates[0]?.key ||
                                  "",
                              );
                            }
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                            isReassigning
                              ? "bg-slate-200 dark:bg-[#2A2A34] text-slate-800 dark:text-white"
                              : "bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20"
                          }`}
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                          <span>
                            {isReassigning
                              ? isEn
                                ? "Cancel"
                                : "Cancelar"
                              : isEn
                                ? "Reassign"
                                : "Reasignar"}
                          </span>
                        </button>
                      </div>

                      {isReassigning && (
                        <div className="pt-2 border-t border-slate-200 dark:border-[#262630] flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          {reassignCandidates.length === 0 ? (
                            <span className="text-[11px] text-slate-500 italic">
                              {isEn
                                ? "No other supplier accounts available."
                                : "No hay otras cuentas de proveedor disponibles."}
                            </span>
                          ) : (
                            <>
                              <select
                                value={targetAccountValue}
                                onChange={(e) =>
                                  setTargetAccountValue(e.target.value)
                                }
                                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#2D2D36] bg-white dark:bg-[#121216] text-xs text-slate-900 dark:text-white"
                              >
                                {reassignCandidates.map((cand) => {
                                  const free = cand.capacity - cand.occupied;
                                  return (
                                    <option key={cand.key} value={cand.key}>
                                      {cand.sameFamily ? "★ " : ""}
                                      {getPlatformDisplayName(
                                        cand.account.serviceName,
                                      )}{" "}
                                      · {cand.account.email} ({cand.occupied}/
                                      {cand.capacity}{" "}
                                      {free > 0
                                        ? isEn
                                          ? `· ${free} free`
                                          : `· ${free} lib.`
                                        : isEn
                                          ? "· FULL"
                                          : "· LLENA"}
                                      )
                                    </option>
                                  );
                                })}
                              </select>
                              <button
                                type="button"
                                disabled={
                                  savingKey === subKey || !targetAccountValue
                                }
                                onClick={() => handleConfirmReassign(client, sub)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>
                                  {savingKey === subKey
                                    ? isEn
                                      ? "Moving..."
                                      : "Moviendo..."
                                    : isEn
                                      ? "Move here"
                                      : "Mover aquí"}
                                </span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Churned / Inactive / Expired clients list for audit context */}
          {report.churnedOrExpired.length > 0 && (
            <div className="space-y-2 pt-1">
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                {isEn
                  ? `Expired or Inactive Clients (${report.churnedOrExpired.length})`
                  : `Clientes vencidos o inactivos vinculados (${report.churnedOrExpired.length})`}
              </h4>
              <div className="space-y-1.5">
                {report.churnedOrExpired.map((entry) => {
                  const isAlreadyRotated = !report.unrotatedChurned.some(
                    (u) => u.churnKey === entry.churnKey,
                  );
                  return (
                    <div
                      key={entry.churnKey}
                      className="px-3 py-2 rounded-xl border border-slate-200/80 dark:border-[#262630] bg-white dark:bg-[#121216] flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {entry.client.name}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-[#22222B] text-slate-600 dark:text-slate-400 shrink-0">
                          {entry.reason === "expired_sub"
                            ? isEn
                              ? "Expired"
                              : "Vencido"
                            : isEn
                              ? "Inactive"
                              : "Inactivo"}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-semibold shrink-0 ${
                          isAlreadyRotated
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {isAlreadyRotated
                          ? isEn
                            ? "Rotated"
                            : "Clave ya rotada"
                          : isEn
                            ? "Pending rotation"
                            : "Pendiente rotar clave"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
