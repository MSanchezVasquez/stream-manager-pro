import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  UserCheck,
  Sparkles,
  User,
  Truck,
  Link2,
  Calendar,
  AlertTriangle,
} from "lucide-react";
import { PlatformIcon } from "../common/PlatformIcon";
import { FreeProfile } from "../../types";
import { useDataStore } from "../../store/dataStore";
import { CircularSpinner } from "../common/LoadingSpinners";
import { CustomSelect } from "../common/CustomSelect";
import { useTranslation } from "../../utils/translations";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";
import {
  findLinkedSupplierAccount,
  getAccountOccupancyReport,
} from "../../utils/supplierOccupancyHelpers";

interface AssignProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: FreeProfile;
}

export const AssignProfileModal: React.FC<AssignProfileModalProps> = ({
  isOpen,
  onClose,
  profile,
}) => {
  useBodyScrollLock(isOpen);
  const {
    clients,
    suppliers,
    freeProfiles,
    assignFreeProfileToClient,
  } = useDataStore();
  const { t, resolvedLanguage } = useTranslation();
  const isEn = resolvedLanguage === "en";

  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [cutDate, setCutDate] = useState<string>("");
  const [priceInput, setPriceInput] = useState<string>("");
  const [profileName, setProfileName] = useState<string>("");
  const [pin, setPin] = useState<string>("");
  const [isAssigning, setIsAssigning] = useState<boolean>(false);

  const linkedInfo = useMemo(() => {
    const linked = findLinkedSupplierAccount(profile, suppliers);
    if (!linked) return null;
    const report = getAccountOccupancyReport(
      linked.account,
      linked.supplier,
      clients,
      freeProfiles,
    );
    return { ...linked, report };
  }, [profile, suppliers, clients, freeProfiles]);

  if (!isOpen) return null;

  const activeClients = clients.filter((c) => c.status === "active");

  const handleAssign = async () => {
    if (!selectedClientId) {
      alert(
        isEn
          ? "Please select a client from the list"
          : "Seleccione un cliente de la lista",
      );
      return;
    }

    const parsedPrice = priceInput.trim() ? Number(priceInput) : undefined;

    setIsAssigning(true);
    try {
      const success = await assignFreeProfileToClient(
        profile,
        selectedClientId,
        {
          cutDate: cutDate || undefined,
          price:
            parsedPrice !== undefined && !isNaN(parsedPrice)
              ? parsedPrice
              : undefined,
          profileName: profileName || undefined,
          pin: pin || undefined,
        },
      );
      if (success) {
        onClose();
      } else {
        alert(
          isEn
            ? "An error occurred while assigning the profile."
            : "Ocurrió un error al asignar el perfil.",
        );
      }
    } finally {
      setIsAssigning(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/45 dark:bg-black/65 backdrop-blur-[2px] transition-all duration-300 animate-fade-in overscroll-contain"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onTouchMove={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
    >
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-2xl p-6 relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-[#E4E4E7] hover:bg-slate-100 dark:hover:bg-[#1A1A1E] transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4 min-w-0">
          <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
            <Sparkles className="w-6 h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-lg text-slate-900 dark:text-[#E4E4E7] truncate">
              {t("profiles.assignTitle")}
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#94949E] flex items-center gap-1.5 min-w-0">
              <PlatformIcon
                platform={profile.serviceName}
                className="w-4 h-4 shrink-0"
              />
              <span
                className="truncate"
                title={`${profile.serviceName} - ${profile.email}`}
              >
                {profile.serviceName} - {profile.email}
              </span>
            </p>
          </div>
        </div>

        {/* Linked Supplier Context */}
        {linkedInfo && (
          <div className="mb-4 p-3 rounded-xl bg-slate-50 dark:bg-[#101015] border border-slate-200 dark:border-[#25252D] space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#7a7a08] dark:text-[#dada28]">
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <Truck className="w-3.5 h-3.5 shrink-0" />
                <span>{linkedInfo.supplier.name}</span>
              </span>
              {linkedInfo.account.expirationDate && (
                <span className="inline-flex items-center gap-1 font-cascadia text-[11px] text-amber-600 dark:text-amber-400">
                  <Calendar className="w-3 h-3" />
                  <span>{linkedInfo.account.expirationDate}</span>
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center justify-between">
              <span>
                {isEn ? "Supplier occupancy:" : "Ocupación cuenta madre:"}{" "}
                <strong>
                  {linkedInfo.report.occupiedCount}/{linkedInfo.report.capacity}
                </strong>
              </span>
              <span
                className={`font-bold ${
                  linkedInfo.report.availableSlots === 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {linkedInfo.report.availableSlots}{" "}
                {isEn ? "real slot(s) left" : "cupo(s) real(es)"}
              </span>
            </div>
            {linkedInfo.report.availableSlots === 0 && (
              <div className="pt-1 flex items-center gap-1.5 text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isEn
                    ? "This supplier account is already at full capacity."
                    : "Esta cuenta de proveedor ya alcanzó su capacidad máxima."}
                </span>
              </div>
            )}
          </div>
        )}

        <div className="space-y-3.5 mb-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-[#94949E] mb-1.5">
              {t("profiles.selectClient")}
            </label>
            <CustomSelect
              value={selectedClientId}
              onChange={setSelectedClientId}
              placeholder={t("profiles.chooseClientPlaceholder")}
              searchable
              searchPlaceholder={
                isEn ? "Search client..." : "Buscar cliente..."
              }
              icon={<User className="w-3.5 h-3.5 text-slate-400" />}
              options={activeClients.map((c) => ({
                value: c.id,
                label: c.name,
                description: `${c.subscriptions.length} ${t("inline.services")}`,
                icon: <User className="w-3.5 h-3.5 text-amber-500" />,
              }))}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1">
                {isEn ? "Cut date (optional)" : "Fecha de corte (opcional)"}
              </label>
              <input
                type="date"
                value={cutDate}
                onChange={(e) => setCutDate(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1">
                {isEn ? "Price (optional)" : "Precio (opcional)"}
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder="0.00"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1">
                {isEn ? "Profile (optional)" : "Perfil (opcional)"}
              </label>
              <input
                type="text"
                placeholder={isEn ? "e.g. Profile 2" : "Ej. Perfil 2"}
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1">
                {isEn ? "PIN (optional)" : "PIN (opcional)"}
              </label>
              <input
                type="text"
                placeholder="1234"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs font-mono"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300">
            💡 {t("profiles.assignNotice", { count: profile.quantity })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] text-slate-600 dark:text-[#94949E] text-xs font-semibold hover:bg-slate-100 dark:hover:bg-[#1A1A1E] transition-colors cursor-pointer"
          >
            {t("profiles.cancel")}
          </button>
          <button
            onClick={handleAssign}
            disabled={isAssigning}
            className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow-lg shadow-amber-600/20 transition-all flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            {isAssigning ? (
              <CircularSpinner size={16} className="text-white" />
            ) : (
              <UserCheck className="w-4 h-4" />
            )}
            <span>{t("profiles.confirmAssign")}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
