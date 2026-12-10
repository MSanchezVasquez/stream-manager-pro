import React, { useMemo, useState } from "react";
import { PlatformSelect } from "../common/PlatformSelect";
import { CustomSelect } from "../common/CustomSelect";
import { useDataStore } from "../../store/dataStore";
import {
  getPlatformConfig,
  getPlatformBadgeProps,
  getPlatformDisplayName,
  getDaysRemaining,
} from "../../utils/platformHelpers";
import {
  findLinkedSupplierAccount,
  getAccountOccupancyReport,
  getPlatformFamily,
  AccountOccupancyReport,
} from "../../utils/supplierOccupancyHelpers";
import { PlatformIcon } from "../common/PlatformIcon";
import { CircularSpinner } from "../common/LoadingSpinners";
import {
  Sparkles,
  Mail,
  Key,
  Compass,
  UserCheck,
  Plus,
  Minus,
  Pencil,
  X,
  Trash2,
  Copy,
  Check,
  Search,
  Eye,
  EyeOff,
  Truck,
  Calendar,
  Link2,
  Unlink,
  RefreshCw,
  AlertTriangle,
  Users,
} from "lucide-react";
import {
  FreeProfile,
  StreamingPlatform,
  Supplier,
  SupplierAccount,
} from "../../types";
import { AssignProfileModal } from "./AssignProfileModal";
import { AddFromSupplierModal } from "./AddFromSupplierModal";
import { useTranslation } from "../../utils/translations";

interface ResolvedLinkInfo {
  supplier: Supplier;
  account: SupplierAccount;
  report: AccountOccupancyReport;
}

export const FreeProfilesList: React.FC = () => {
  const {
    freeProfiles,
    suppliers,
    clients,
    saveFreeProfile,
    deleteFreeProfile,
    syncFreeProfilesFromSuppliers,
  } = useDataStore();
  const { t, resolvedLanguage } = useTranslation();
  const isEn = resolvedLanguage === "en";

  const [search, setSearch] = useState("");
  const [supplierFilter, setSupplierFilter] = useState<string>("all");
  const [selectedProfileForAssign, setSelectedProfileForAssign] =
    useState<FreeProfile | null>(null);
  const [showPasswords, setShowPasswords] = useState<Record<string, boolean>>(
    {},
  );
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Sync state
  const [isSyncingSuppliers, setIsSyncingSuppliers] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Edit & Link modal state
  const [profileToEdit, setProfileToEdit] = useState<FreeProfile | null>(null);
  const [editQuantityValue, setEditQuantityValue] = useState<number>(1);
  const [editEmail, setEditEmail] = useState<string>("");
  const [editPassword, setEditPassword] = useState<string>("");
  const [editBrowser, setEditBrowser] = useState<string>("");
  const [editSupplierAccountId, setEditSupplierAccountId] =
    useState<string>("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Profile deletion modal
  const [profileToDelete, setProfileToDelete] = useState<FreeProfile | null>(
    null,
  );
  const [isDeleting, setIsDeleting] = useState(false);

  // Import from supplier modal state
  const [isImportFromSupplierModalOpen, setIsImportFromSupplierModalOpen] =
    useState(false);

  // New profile modal state
  const [isNewProfileModalOpen, setIsNewProfileModalOpen] = useState(false);
  const [newService, setNewService] =
    useState<StreamingPlatform>("Prime Video");
  const [newQuantity, setNewQuantity] = useState<number>(1);
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newBrowser, setNewBrowser] = useState("Google Chrome");
  const [selectedSupplierMeta, setSelectedSupplierMeta] = useState<{
    supplierId?: string;
    supplierName?: string;
    supplierAccountId?: string;
    expirationDate?: string;
  } | null>(null);

  const allSupplierAccounts = useMemo(() => {
    return suppliers.flatMap((s) =>
      (s.accounts || []).map((a) => ({
        ...a,
        supplierId: s.id,
        supplierName: s.name,
        report: getAccountOccupancyReport(a, s, clients, freeProfiles),
      })),
    );
  }, [suppliers, clients, freeProfiles]);

  // Live resolution map: freeProfile.id -> ResolvedLinkInfo | null
  const linkInfoByProfileId = useMemo(() => {
    const map = new Map<string, ResolvedLinkInfo | null>();
    for (const prof of freeProfiles) {
      const linked = findLinkedSupplierAccount(prof, suppliers);
      if (!linked) {
        map.set(prof.id, null);
      } else {
        const report = getAccountOccupancyReport(
          linked.account,
          linked.supplier,
          clients,
          freeProfiles,
        );
        map.set(prof.id, {
          supplier: linked.supplier,
          account: linked.account,
          report,
        });
      }
    }
    return map;
  }, [freeProfiles, suppliers, clients]);

  const linkStats = useMemo(() => {
    let linkedCount = 0;
    let unlinkedCount = 0;
    let mismatchCount = 0;
    for (const prof of freeProfiles) {
      const info = linkInfoByProfileId.get(prof.id);
      if (info) {
        linkedCount++;
        if (prof.quantity > info.report.availableSlots) {
          mismatchCount++;
        }
      } else {
        unlinkedCount++;
      }
    }
    return { linkedCount, unlinkedCount, mismatchCount };
  }, [freeProfiles, linkInfoByProfileId]);

  // Auto-detect matching supplier account when adding manually
  const autoDetectedSupplierForNew = useMemo(() => {
    if (selectedSupplierMeta?.supplierAccountId) return null;
    const emailNorm = newEmail.trim().toLowerCase();
    if (!emailNorm) return null;
    const targetFamily = getPlatformFamily(newService);
    return (
      allSupplierAccounts.find(
        (acc) =>
          acc.email.trim().toLowerCase() === emailNorm &&
          getPlatformFamily(acc.serviceName) === targetFamily,
      ) || null
    );
  }, [
    allSupplierAccounts,
    newEmail,
    newService,
    selectedSupplierMeta?.supplierAccountId,
  ]);

  const openEditModal = (prof: FreeProfile) => {
    const resolved = linkInfoByProfileId.get(prof.id);
    setProfileToEdit(prof);
    setEditQuantityValue(prof.quantity || 1);
    setEditEmail(prof.email || "");
    setEditPassword(prof.password || "");
    setEditBrowser(prof.browser || "Google Chrome");
    setEditSupplierAccountId(
      resolved?.account.id || prof.supplierAccountId || "",
    );
  };

  const handleEditSupplierSelect = (accId: string) => {
    setEditSupplierAccountId(accId);
    if (!accId) return;
    const acc = allSupplierAccounts.find((a) => a.id === accId);
    if (!acc) return;
    setEditEmail(acc.email);
    setEditPassword(acc.password || editPassword);
    if (acc.browser) setEditBrowser(acc.browser);
    if (acc.report.availableSlots > 0) {
      setEditQuantityValue(acc.report.availableSlots);
    }
  };

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileToEdit) return;
    const finalQty = Math.max(1, Math.floor(Number(editQuantityValue) || 1));
    setIsSavingEdit(true);
    try {
      const selectedAcc = editSupplierAccountId
        ? allSupplierAccounts.find((a) => a.id === editSupplierAccountId)
        : undefined;

      const updated: FreeProfile = {
        ...profileToEdit,
        quantity: finalQty,
        email: editEmail.trim(),
        password: editPassword,
        browser: editBrowser.trim() || "Google Chrome",
        supplierId: selectedAcc ? selectedAcc.supplierId : "",
        supplierName: selectedAcc ? selectedAcc.supplierName : "",
        supplierAccountId: selectedAcc ? selectedAcc.id : "",
        expirationDate: selectedAcc
          ? selectedAcc.expirationDate || profileToEdit.expirationDate
          : profileToEdit.expirationDate,
      };

      await saveFreeProfile(updated);
      setProfileToEdit(null);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleQuickQuantityChange = async (
    prof: FreeProfile,
    delta: number,
    e?: React.MouseEvent,
  ) => {
    e?.stopPropagation();
    const current = prof.quantity || 1;
    const next = Math.max(1, current + delta);
    if (next === current) return;
    await saveFreeProfile({
      ...prof,
      quantity: next,
    });
  };

  const handleQuickAdjustToRealSlots = async (
    prof: FreeProfile,
    realSlots: number,
  ) => {
    if (realSlots <= 0) {
      setProfileToDelete(prof);
      return;
    }
    await saveFreeProfile({
      ...prof,
      quantity: realSlots,
    });
  };

  const handleSyncWithSuppliers = async () => {
    setIsSyncingSuppliers(true);
    setSyncMessage(null);
    try {
      const res = await syncFreeProfilesFromSuppliers();
      const totalChanges = res.created + res.updated + res.removed;
      if (totalChanges === 0) {
        setSyncMessage(
          isEn
            ? "Everything is already synchronized with your supplier accounts."
            : "Todo ya está sincronizado con tus cuentas de proveedores.",
        );
      } else {
        const parts: string[] = [];
        if (res.created > 0) {
          parts.push(
            isEn ? `${res.created} added` : `${res.created} creado(s)`,
          );
        }
        if (res.updated > 0) {
          parts.push(
            isEn ? `${res.updated} updated` : `${res.updated} actualizado(s)`,
          );
        }
        if (res.linked > 0) {
          parts.push(
            isEn ? `${res.linked} linked` : `${res.linked} vinculado(s)`,
          );
        }
        if (res.removed > 0) {
          parts.push(
            isEn
              ? `${res.removed} full account(s) cleared`
              : `${res.removed} lleno(s) retirado(s)`,
          );
        }
        setSyncMessage(
          isEn
            ? `Synced with suppliers: ${parts.join(" · ")}`
            : `Sincronizado con proveedores: ${parts.join(" · ")}`,
        );
      }
      setTimeout(() => setSyncMessage(null), 5000);
    } finally {
      setIsSyncingSuppliers(false);
    }
  };

  const togglePassword = (id: string) => {
    setShowPasswords((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(id);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const confirmDeleteProfile = async () => {
    if (!profileToDelete) return;
    const targetId = profileToDelete.id;
    setIsDeleting(true);
    try {
      await deleteFreeProfile(targetId);
      setProfileToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleAddProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail || !newPassword) {
      alert(
        isEn
          ? "Please complete email and password"
          : "Por favor complete correo y contraseña",
      );
      return;
    }

    const newProf: FreeProfile = {
      id: `fp-${Date.now()}`,
      serviceName: newService,
      quantity: newQuantity,
      email: newEmail.trim(),
      password: newPassword,
      browser: newBrowser,
      supplierId: selectedSupplierMeta?.supplierId,
      supplierName: selectedSupplierMeta?.supplierName,
      supplierAccountId: selectedSupplierMeta?.supplierAccountId,
      expirationDate: selectedSupplierMeta?.expirationDate,
    };

    setIsNewProfileModalOpen(false);
    setNewEmail("");
    setNewPassword("");
    setSelectedSupplierMeta(null);

    saveFreeProfile(newProf).then((success) => {
      if (!success) {
        alert(
          isEn
            ? "Could not save free profile. Check your connection and try again."
            : "No se pudo guardar el perfil libre. Verifica tu conexión e inténtalo de nuevo.",
        );
      }
    });
  };

  const filteredProfiles = useMemo(() => {
    return freeProfiles.filter((p) => {
      const resolved = linkInfoByProfileId.get(p.id);
      if (supplierFilter === "unlinked" && resolved) return false;
      if (
        supplierFilter !== "all" &&
        supplierFilter !== "unlinked" &&
        resolved?.supplier.id !== supplierFilter &&
        p.supplierId !== supplierFilter
      ) {
        return false;
      }

      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        p.serviceName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        (p.browser && p.browser.toLowerCase().includes(q)) ||
        (p.supplierName && p.supplierName.toLowerCase().includes(q)) ||
        (resolved?.supplier.name &&
          resolved.supplier.name.toLowerCase().includes(q))
      );
    });
  }, [freeProfiles, linkInfoByProfileId, supplierFilter, search]);

  const selectedEditAccount = useMemo(
    () =>
      editSupplierAccountId
        ? allSupplierAccounts.find((a) => a.id === editSupplierAccountId) ||
          null
        : null,
    [allSupplierAccounts, editSupplierAccountId],
  );

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-sm space-y-3.5">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-slate-900 dark:text-[#E4E4E7] truncate">
                {t("profiles.title")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94949E] truncate">
                {t("profiles.subtitle")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <div className="relative flex-1 min-w-[150px] sm:w-52">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#94949E]" />
              <input
                type="text"
                placeholder={
                  isEn
                    ? "Search email, platform, supplier..."
                    : "Buscar correo, plataforma, proveedor..."
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#1A1A1E] text-slate-900 dark:text-[#E4E4E7] focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {suppliers.length > 0 && (
              <div className="min-w-[160px]">
                <CustomSelect
                  value={supplierFilter}
                  onChange={setSupplierFilter}
                  size="sm"
                  options={[
                    {
                      value: "all",
                      label: isEn ? "All suppliers" : "Todos los proveedores",
                      icon: <Truck className="w-3.5 h-3.5 text-slate-400" />,
                    },
                    {
                      value: "unlinked",
                      label: isEn
                        ? `Unlinked (${linkStats.unlinkedCount})`
                        : `Sin vincular (${linkStats.unlinkedCount})`,
                      icon: <Unlink className="w-3.5 h-3.5 text-amber-500" />,
                    },
                    ...suppliers.map((s) => ({
                      value: s.id,
                      label: s.name,
                      icon: (
                        <Truck className="w-3.5 h-3.5 text-[#8a8a08] dark:text-[#dada28]" />
                      ),
                    })),
                  ]}
                />
              </div>
            )}

            {allSupplierAccounts.length > 0 && (
              <button
                type="button"
                onClick={handleSyncWithSuppliers}
                disabled={isSyncingSuppliers}
                title={
                  isEn
                    ? "Sync free slots and credentials from supplier accounts"
                    : "Sincronizar cupos libres y credenciales desde tus cuentas de proveedores"
                }
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all shrink-0 cursor-pointer"
              >
                {isSyncingSuppliers ? (
                  <CircularSpinner size={14} className="text-white" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="whitespace-nowrap">
                  {isEn ? "Sync with Suppliers" : "Sincronizar Proveedores"}
                </span>
              </button>
            )}

            <button
              onClick={() => setIsImportFromSupplierModalOpen(true)}
              className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-purple-600/20 transition-all shrink-0 cursor-pointer"
            >
              <Truck className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">
                {t("profiles.addFromSupplier")}
              </span>
            </button>

            <button
              onClick={() => {
                setSelectedSupplierMeta(null);
                setNewQuantity(1);
                setIsNewProfileModalOpen(true);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-amber-600/20 transition-all shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">{t("profiles.add")}</span>
            </button>
          </div>
        </div>

        {/* Supplier Linkage Summary Bar */}
        {(freeProfiles.length > 0 || syncMessage) && (
          <div className="pt-3 border-t border-slate-100 dark:border-[#1F1F23] flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 font-semibold">
                <Link2 className="w-3 h-3" />
                {isEn
                  ? `${linkStats.linkedCount} linked to supplier`
                  : `${linkStats.linkedCount} vinculado(s) a proveedor`}
              </span>
              {linkStats.unlinkedCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSupplierFilter((prev) =>
                      prev === "unlinked" ? "all" : "unlinked",
                    )
                  }
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/25 font-semibold transition-colors cursor-pointer"
                >
                  <Unlink className="w-3 h-3" />
                  {isEn
                    ? `${linkStats.unlinkedCount} unlinked`
                    : `${linkStats.unlinkedCount} sin vincular`}
                </button>
              )}
              {linkStats.mismatchCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25 font-semibold">
                  <AlertTriangle className="w-3 h-3" />
                  {isEn
                    ? `${linkStats.mismatchCount} exceed supplier capacity`
                    : `${linkStats.mismatchCount} supera(n) cupos del proveedor`}
                </span>
              )}
            </div>

            {syncMessage && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-semibold animate-fade-in">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{syncMessage}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Grid */}
      {filteredProfiles.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-sm">
          <Sparkles className="w-12 h-12 text-[#94949E] mx-auto mb-3 opacity-50" />
          <p className="text-sm font-semibold text-slate-700 dark:text-[#E4E4E7]">
            {t("profiles.noProfiles")}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProfiles.map((prof) => {
            const platConfig = getPlatformConfig(prof.serviceName);
            const badgeProps = getPlatformBadgeProps(platConfig);
            const isPassVisible = !!showPasswords[prof.id];
            const linkedInfo = linkInfoByProfileId.get(prof.id) || null;
            const liveExpiration =
              linkedInfo?.account.expirationDate || prof.expirationDate;
            const expDays = liveExpiration
              ? getDaysRemaining(liveExpiration)
              : null;
            const isExpired = expDays !== null && expDays < 0;
            const isStockOverRealSlots =
              linkedInfo && prof.quantity > linkedInfo.report.availableSlots;

            return (
              <div
                key={prof.id}
                className={`p-4 rounded-xl border bg-white dark:bg-[#141418] shadow-sm transition-all space-y-3 relative group min-w-0 overflow-hidden ${
                  isStockOverRealSlots
                    ? "border-rose-300 dark:border-rose-500/40 hover:border-rose-400"
                    : "border-slate-200 dark:border-[#1F1F23] hover:border-[#2D2D33]"
                }`}
              >
                {/* Platform Badge & Quantity Stepper */}
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0 flex-1 mr-1">
                    <span
                      className={`${badgeProps.className.replace("shrink-0", "")} max-w-full inline-flex`}
                      style={badgeProps.style}
                    >
                      <PlatformIcon
                        platform={prof.serviceName}
                        className="w-3.5 h-3.5 shrink-0"
                      />
                      <span className="truncate">
                        {getPlatformDisplayName(prof.serviceName)}
                      </span>
                    </span>
                  </div>

                  {/* Quantity Stepper & Quick Editor */}
                  <div className="flex items-center gap-1 bg-amber-500/10 border border-amber-500/20 rounded-lg p-0.5 shadow-2xs shrink-0">
                    <button
                      type="button"
                      onClick={(e) => handleQuickQuantityChange(prof, -1, e)}
                      disabled={prof.quantity <= 1}
                      className="w-5 h-5 flex items-center justify-center rounded text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      title={
                        isEn ? "Decrease quantity by 1" : "Restar 1 perfil libre"
                      }
                    >
                      <Minus className="w-3 h-3" />
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(prof)}
                      className="px-1.5 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer font-cascadia"
                      title={
                        isEn
                          ? "Click to edit & link supplier account"
                          : "Clic para editar y vincular cuenta de proveedor"
                      }
                    >
                      <span className="whitespace-nowrap">
                        {t("profiles.available", { count: prof.quantity })}
                      </span>
                      <Pencil className="w-2.5 h-2.5 opacity-60 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleQuickQuantityChange(prof, 1, e)}
                      className="w-5 h-5 flex items-center justify-center rounded text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer"
                      title={
                        isEn ? "Increase quantity by 1" : "Sumar 1 perfil libre"
                      }
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Email */}
                <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#0F0F12] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#2D2D33] min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <Mail className="w-3.5 h-3.5 text-[#94949E] shrink-0" />
                    <span
                      className="font-mono text-[11px] text-slate-800 dark:text-[#E4E4E7] truncate select-all"
                      title={prof.email}
                    >
                      {prof.email}
                    </span>
                  </div>
                  <button
                    onClick={() =>
                      copyToClipboard(prof.email, `fpemail-${prof.id}`)
                    }
                    className="text-slate-400 hover:text-amber-500 p-0.5 shrink-0 cursor-pointer transition-colors"
                    title={isEn ? "Copy email" : "Copiar correo"}
                  >
                    {copiedField === `fpemail-${prof.id}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* Password */}
                <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#0F0F12] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#2D2D33] min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <Key className="w-3.5 h-3.5 text-[#94949E] shrink-0" />
                    <span
                      className="font-mono text-[11px] text-slate-800 dark:text-[#E4E4E7] truncate select-all"
                      title={isPassVisible ? prof.password : undefined}
                    >
                      {isPassVisible ? prof.password : "••••••••••••"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => togglePassword(prof.id)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 cursor-pointer transition-colors"
                      title={
                        isPassVisible
                          ? isEn
                            ? "Hide password"
                            : "Ocultar contraseña"
                          : isEn
                            ? "Show password"
                            : "Ver contraseña"
                      }
                    >
                      {isPassVisible ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      onClick={() =>
                        copyToClipboard(prof.password, `fppass-${prof.id}`)
                      }
                      className="text-slate-400 hover:text-amber-500 p-0.5 cursor-pointer transition-colors"
                      title={isEn ? "Copy password" : "Copiar contraseña"}
                    >
                      {copiedField === `fppass-${prof.id}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Browser */}
                {prof.browser && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 min-w-0">
                    <Compass className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    <span className="truncate">
                      {t("suppliers.browser")}:{" "}
                      <strong className="text-slate-700 dark:text-slate-300 font-medium">
                        {prof.browser}
                      </strong>
                    </span>
                  </div>
                )}

                {/* Linked Supplier Status & Live Occupancy */}
                {linkedInfo ? (
                  <div className="p-2.5 rounded-lg bg-slate-50/90 dark:bg-[#101015] border border-slate-200/80 dark:border-[#24242C] space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between gap-1.5 flex-wrap">
                      <span
                        title={
                          isEn
                            ? "Linked and synchronized with supplier account"
                            : "Vinculado y sincronizado con cuenta del proveedor"
                        }
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#c9c918]/15 text-[#7a7a08] dark:text-[#dada28] border border-[#c9c918]/30 max-w-full min-w-0"
                      >
                        <Link2 className="w-2.5 h-2.5 shrink-0" />
                        <Truck className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate max-w-[135px]">
                          {linkedInfo.supplier.name}
                        </span>
                      </span>

                      {liveExpiration && (
                        <span
                          className={`inline-flex items-center gap-1 font-cascadia text-[10px] shrink-0 ${
                            isExpired
                              ? "text-rose-600 dark:text-rose-400 font-bold"
                              : "text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          <Calendar className="w-2.5 h-2.5 shrink-0" />
                          <span>{liveExpiration}</span>
                          {expDays !== null && (
                            <span
                              className={`px-1 rounded text-[9px] font-bold ${
                                isExpired
                                  ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                                  : expDays <= 5
                                    ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                                    : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              }`}
                            >
                              {isExpired
                                ? isEn
                                  ? "Expired"
                                  : "Vencida"
                                : `${expDays}d`}
                            </span>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 font-medium">
                        <Users className="w-3 h-3 text-indigo-500 shrink-0" />
                        <span>
                          {linkedInfo.report.occupiedCount}/
                          {linkedInfo.report.capacity}{" "}
                          {isEn ? "used" : "ocupados"}
                        </span>
                      </span>
                      <span
                        className={`font-bold ${
                          linkedInfo.report.isOversold ||
                          linkedInfo.report.availableSlots === 0
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {linkedInfo.report.availableSlots}{" "}
                        {isEn ? "real slot(s) free" : "cupo(s) real(es)"}
                      </span>
                    </div>

                    {isStockOverRealSlots && (
                      <div className="pt-1 flex items-center justify-between gap-2 border-t border-rose-500/20 text-[10px] text-rose-600 dark:text-rose-400">
                        <span className="inline-flex items-center gap-1 font-semibold truncate">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {linkedInfo.report.availableSlots === 0
                              ? isEn
                                ? "Supplier account full (0 free)"
                                : "Cuenta llena (0 cupos reales)"
                              : isEn
                                ? `Stock (${prof.quantity}) > real (${linkedInfo.report.availableSlots})`
                                : `Stock (${prof.quantity}) > real (${linkedInfo.report.availableSlots})`}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleQuickAdjustToRealSlots(
                              prof,
                              linkedInfo.report.availableSlots,
                            )
                          }
                          className="px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 font-bold shrink-0 cursor-pointer"
                        >
                          {linkedInfo.report.availableSlots === 0
                            ? isEn
                              ? "Remove"
                              : "Retirar"
                            : isEn
                              ? `Set ${linkedInfo.report.availableSlots}`
                              : `Ajustar a ${linkedInfo.report.availableSlots}`}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="px-2.5 py-2 rounded-lg bg-amber-500/5 border border-dashed border-amber-500/30 flex items-center justify-between gap-2 text-[10px]">
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-medium truncate">
                      <Unlink className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {isEn
                          ? "Not linked to supplier account"
                          : "Sin cuenta de proveedor vinculada"}
                      </span>
                    </span>
                    {allSupplierAccounts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => openEditModal(prof)}
                        className="px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 font-bold shrink-0 cursor-pointer"
                      >
                        {isEn ? "Link" : "Vincular"}
                      </button>
                    )}
                  </div>
                )}

                {/* Actions */}
                <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 min-w-0">
                  <button
                    onClick={() => setSelectedProfileForAssign(prof)}
                    className="flex-1 min-w-0 py-1.5 px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500 text-amber-600 dark:text-amber-400 hover:text-white border border-amber-500/20 text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {t("profiles.assignToClient")}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(prof)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 hover:bg-amber-500/10 transition-colors cursor-pointer shrink-0"
                    title={
                      isEn
                        ? "Edit & link supplier account"
                        : "Editar y vincular proveedor"
                    }
                  >
                    <Pencil className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => setProfileToDelete(prof)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0"
                    title={t("profiles.deleteTitle")}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Assign Modal */}
      {selectedProfileForAssign && (
        <AssignProfileModal
          isOpen={!!selectedProfileForAssign}
          onClose={() => setSelectedProfileForAssign(null)}
          profile={selectedProfileForAssign}
        />
      )}

      {/* Add New Profile Modal */}
      {isNewProfileModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/15 dark:bg-black/35 backdrop-brightness-[0.75] transition-all duration-300 animate-fade-in"
            onClick={() => setIsNewProfileModalOpen(false)}
          />
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] shadow-2xl p-6 relative z-10 animate-scale-in max-h-[90vh] overflow-y-auto">
            <h3 className="font-bold text-lg text-slate-900 dark:text-[#E4E4E7] mb-4">
              {t("profiles.addNewTitle")}
            </h3>

            <form onSubmit={handleAddProfile} className="space-y-4">
              {/* Optional Autofill & Link from Supplier Account */}
              {allSupplierAccounts.length > 0 && (
                <div className="p-3 rounded-xl bg-[#c9c918]/10 border border-[#c9c918]/30 space-y-1.5">
                  <label className="block text-[11px] font-semibold text-[#7a7a08] dark:text-[#dada28] flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{t("profiles.importFromSupplierAccount")}</span>
                  </label>
                  <CustomSelect
                    value={selectedSupplierMeta?.supplierAccountId || ""}
                    onChange={(accId) => {
                      if (!accId) {
                        setSelectedSupplierMeta(null);
                        return;
                      }
                      const found = allSupplierAccounts.find(
                        (a) => a.id === accId,
                      );
                      if (found) {
                        setNewService(found.serviceName);
                        setNewEmail(found.email);
                        setNewPassword(found.password);
                        setNewBrowser(found.browser || "Google Chrome");
                        setNewQuantity(
                          Math.max(1, found.report.availableSlots),
                        );
                        setSelectedSupplierMeta({
                          supplierId: found.supplierId,
                          supplierName: found.supplierName,
                          supplierAccountId: found.id,
                          expirationDate: found.expirationDate,
                        });
                      }
                    }}
                    placeholder={t("profiles.selectSupplierAccount")}
                    searchable
                    searchPlaceholder={
                      isEn ? "Search account..." : "Buscar cuenta..."
                    }
                    icon={<Truck className="w-3.5 h-3.5 text-slate-400" />}
                    options={[
                      { value: "", label: t("profiles.selectSupplierAccount") },
                      ...allSupplierAccounts.map((a) => ({
                        value: a.id,
                        label: `${getPlatformDisplayName(a.serviceName)} - ${a.email}`,
                        description: isEn
                          ? `${a.supplierName} · ${a.report.occupiedCount}/${a.report.capacity} used · ${a.report.availableSlots} free`
                          : `${a.supplierName} · ${a.report.occupiedCount}/${a.report.capacity} ocupados · ${a.report.availableSlots} libre(s)`,
                        icon: (
                          <PlatformIcon
                            platform={a.serviceName}
                            className="w-3.5 h-3.5 shrink-0"
                          />
                        ),
                      })),
                    ]}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t("profiles.platform")}
                </label>
                <PlatformSelect value={newService} onChange={setNewService} />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t("profiles.quantity")}
                </label>
                <input
                  type="number"
                  min={1}
                  value={newQuantity || ""}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === "") {
                      setNewQuantity("" as unknown as number);
                      return;
                    }
                    const val = parseInt(raw, 10);
                    if (!isNaN(val)) {
                      setNewQuantity(val);
                    }
                  }}
                  onBlur={() => {
                    if (
                      !newQuantity ||
                      (typeof newQuantity === "number" && newQuantity < 1)
                    ) {
                      setNewQuantity(1);
                    }
                  }}
                  onFocus={(e) => e.target.select()}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t("profiles.email")}
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="correo@ejemplo.com"
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-xs font-mono"
                />
                {autoDetectedSupplierForNew && (
                  <p className="mt-1 text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium">
                    <Link2 className="w-3 h-3 shrink-0" />
                    <span>
                      {isEn
                        ? `Matches supplier "${autoDetectedSupplierForNew.supplierName}" — will auto-link on save.`
                        : `Coincide con proveedor "${autoDetectedSupplierForNew.supplierName}" — se vinculará al guardar.`}
                    </span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t("profiles.password")}
                </label>
                <input
                  type="text"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t("clientModal.password")}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t("profiles.browser")}
                </label>
                <input
                  type="text"
                  value={newBrowser}
                  onChange={(e) => setNewBrowser(e.target.value)}
                  placeholder="Google Chrome / Opera / Brave"
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsNewProfileModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  {t("profiles.cancel")}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow-lg shadow-amber-600/20 cursor-pointer"
                >
                  {t("profiles.save")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit & Link Supplier Modal */}
      {profileToEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/15 dark:bg-black/35 backdrop-brightness-[0.75] transition-all duration-300 animate-fade-in"
            onClick={() => !isSavingEdit && setProfileToEdit(null)}
          />
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] shadow-2xl p-6 relative z-10 animate-scale-in max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setProfileToEdit(null)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-[#E4E4E7] hover:bg-slate-100 dark:hover:bg-[#1A1A1E] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Pencil className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-[#E4E4E7]">
                  {isEn
                    ? "Edit & Link Free Profile"
                    : "Editar y Vincular Perfil Libre"}
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#94949E]">
                  {getPlatformDisplayName(profileToEdit.serviceName)}
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveEditModal} className="space-y-4">
              {/* Supplier Account Linker */}
              <div className="p-3 rounded-xl bg-[#c9c918]/10 border border-[#c9c918]/30 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-[#7a7a08] dark:text-[#dada28] flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>
                      {isEn
                        ? "Linked supplier account"
                        : "Cuenta de proveedor vinculada"}
                    </span>
                  </label>
                  {editSupplierAccountId && (
                    <button
                      type="button"
                      onClick={() => setEditSupplierAccountId("")}
                      className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      {isEn ? "Unlink" : "Desvincular"}
                    </button>
                  )}
                </div>

                {allSupplierAccounts.length > 0 ? (
                  <CustomSelect
                    value={editSupplierAccountId}
                    onChange={handleEditSupplierSelect}
                    placeholder={
                      isEn
                        ? "Select supplier account..."
                        : "Seleccionar cuenta de proveedor..."
                    }
                    searchable
                    searchPlaceholder={
                      isEn ? "Search account..." : "Buscar cuenta..."
                    }
                    icon={<Truck className="w-3.5 h-3.5 text-slate-400" />}
                    options={[
                      {
                        value: "",
                        label: isEn
                          ? "No linked supplier account"
                          : "Sin cuenta vinculada",
                      },
                      ...allSupplierAccounts.map((a) => ({
                        value: a.id,
                        label: `${getPlatformDisplayName(a.serviceName)} - ${a.email}`,
                        description: isEn
                          ? `${a.supplierName} · ${a.report.occupiedCount}/${a.report.capacity} used · ${a.report.availableSlots} free`
                          : `${a.supplierName} · ${a.report.occupiedCount}/${a.report.capacity} ocupados · ${a.report.availableSlots} libre(s)`,
                        icon: (
                          <PlatformIcon
                            platform={a.serviceName}
                            className="w-3.5 h-3.5 shrink-0"
                          />
                        ),
                      })),
                    ]}
                  />
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isEn
                      ? "You have no supplier accounts registered yet."
                      : "Aún no tienes cuentas de proveedores registradas."}
                  </p>
                )}

                {selectedEditAccount && (
                  <div className="flex items-center justify-between gap-2 pt-1 text-[10px] text-slate-600 dark:text-slate-300">
                    <span>
                      {isEn ? "Real occupancy:" : "Ocupación real:"}{" "}
                      <strong>
                        {selectedEditAccount.report.occupiedCount}/
                        {selectedEditAccount.report.capacity}
                      </strong>{" "}
                      (
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        {selectedEditAccount.report.availableSlots}{" "}
                        {isEn ? "free" : "libre(s)"}
                      </strong>
                      )
                    </span>
                    {selectedEditAccount.report.availableSlots > 0 &&
                      editQuantityValue !==
                        selectedEditAccount.report.availableSlots && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditQuantityValue(
                              selectedEditAccount.report.availableSlots,
                            )
                          }
                          className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-bold cursor-pointer"
                        >
                          {isEn
                            ? `Use ${selectedEditAccount.report.availableSlots}`
                            : `Usar ${selectedEditAccount.report.availableSlots}`}
                        </button>
                      )}
                  </div>
                )}
              </div>

              {/* Quantity Stepper */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  {isEn
                    ? "Available profile count:"
                    : "Cantidad de perfiles disponibles:"}
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditQuantityValue((prev) => Math.max(1, prev - 1))
                    }
                    disabled={editQuantityValue <= 1}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#181820] hover:bg-slate-100 dark:hover:bg-[#202028] disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>

                  <input
                    type="number"
                    min={1}
                    required
                    value={editQuantityValue}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setEditQuantityValue(isNaN(val) ? 1 : Math.max(1, val));
                    }}
                    className="flex-1 p-2.5 text-center font-cascadia font-bold text-lg rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#0F0F12] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />

                  <button
                    type="button"
                    onClick={() => setEditQuantityValue((prev) => prev + 1)}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#181820] hover:bg-slate-100 dark:hover:bg-[#202028] transition-colors text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Email & Password & Browser */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t("profiles.email")}
                  </label>
                  <input
                    type="email"
                    required
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t("profiles.password")}
                  </label>
                  <input
                    type="text"
                    required
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t("profiles.browser")}
                  </label>
                  <input
                    type="text"
                    value={editBrowser}
                    onChange={(e) => setEditBrowser(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#22222A]">
                <button
                  type="button"
                  onClick={() => setProfileToEdit(null)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1A1A1E] transition-colors cursor-pointer"
                >
                  {isEn ? "Cancel" : "Cancelar"}
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-5 py-2 text-xs font-semibold rounded-xl bg-amber-500 hover:bg-amber-600 text-white shadow-md shadow-amber-500/20 transition-all cursor-pointer flex items-center gap-1.5"
                >
                  {isSavingEdit && <CircularSpinner size={12} />}
                  <span>{isEn ? "Save Changes" : "Guardar Cambios"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Profile Confirmation Modal */}
      {profileToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/15 dark:bg-black/35 backdrop-brightness-[0.75] transition-all duration-300 animate-fade-in"
            onClick={() => !isDeleting && setProfileToDelete(null)}
          />
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] shadow-2xl p-6 relative z-10 animate-scale-in">
            <div className="w-12 h-12 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center mb-4 mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-center text-slate-900 dark:text-[#E4E4E7] mb-2">
              {t("profiles.deleteTitle")}
            </h3>
            <p className="text-xs text-center text-slate-500 dark:text-[#94949E] mb-6">
              {t("profiles.deleteDesc")} ({profileToDelete.serviceName} -{" "}
              {profileToDelete.email})
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setProfileToDelete(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D35] text-slate-700 dark:text-slate-300 font-semibold text-xs hover:bg-slate-100 dark:hover:bg-[#1F1F26] transition-colors cursor-pointer"
              >
                {t("profiles.cancel")}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDeleteProfile}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-xs shadow-md shadow-red-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {isDeleting && (
                  <CircularSpinner size={16} className="text-white" />
                )}
                {t("deleteModal.delete")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import from Supplier Modal */}
      {isImportFromSupplierModalOpen && (
        <AddFromSupplierModal
          isOpen={isImportFromSupplierModalOpen}
          onClose={() => setIsImportFromSupplierModalOpen(false)}
        />
      )}
    </div>
  );
};
