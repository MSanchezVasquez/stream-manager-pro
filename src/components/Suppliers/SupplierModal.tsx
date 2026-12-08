import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { DatePicker } from "../common/DatePicker";
import { PlatformSelect } from "../common/PlatformSelect";
import { CustomSelect } from "../common/CustomSelect";
import {
  X,
  Truck,
  Tv,
  Mail,
  Key,
  Calendar,
  Compass,
  Globe,
  Sparkles,
} from "lucide-react";
import {
  Supplier,
  SupplierAccount,
  StreamingPlatform,
  PaymentMethod,
} from "../../types";
import { useDataStore } from "../../store/dataStore";
import { useTranslation } from "../../utils/translations";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";
import { PAYMENT_METHODS, getTodayISODate } from "../../utils/financeHelpers";
import { getDefaultPlatformCapacity } from "../../utils/supplierOccupancyHelpers";

interface SupplierModalProps {
  isOpen: boolean;
  onClose: () => void;
  supplier: Supplier;
  accountToEdit?: SupplierAccount | null;
}

export const SupplierModal: React.FC<SupplierModalProps> = ({
  isOpen,
  onClose,
  supplier,
  accountToEdit,
}) => {
  useBodyScrollLock(isOpen);
  const { saveSupplier, saveTransaction } = useDataStore();
  const { t, resolvedLanguage } = useTranslation();

  const [serviceName, setServiceName] = useState<StreamingPlatform>("DGO");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [expirationDate, setExpirationDate] = useState("");
  const [browser, setBrowser] = useState("Google Chrome");
  const [webmailUrl, setWebmailUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [costStr, setCostStr] = useState("");
  const [maxProfilesStr, setMaxProfilesStr] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("yape");
  const [registerExpense, setRegisterExpense] = useState(true);

  useEffect(() => {
    if (accountToEdit) {
      setServiceName(accountToEdit.serviceName);
      setEmail(accountToEdit.email);
      setPassword(accountToEdit.password);
      setExpirationDate(accountToEdit.expirationDate || "");
      setBrowser(accountToEdit.browser || "Google Chrome");
      setWebmailUrl(accountToEdit.webmailUrl || "");
      setNotes(accountToEdit.notes || "");
      setCostStr(
        accountToEdit.cost !== undefined ? String(accountToEdit.cost) : "",
      );
      setMaxProfilesStr(
        accountToEdit.maxProfiles !== undefined
          ? String(accountToEdit.maxProfiles)
          : "",
      );
      setPaymentMethod("yape");
      setRegisterExpense(false);
    } else {
      setServiceName("DGO");
      setEmail("");
      setPassword("");
      setExpirationDate("");
      setBrowser("Google Chrome");
      setWebmailUrl("");
      setNotes("");
      setCostStr("");
      setMaxProfilesStr("");
      setPaymentMethod("yape");
      setRegisterExpense(true);
    }
  }, [accountToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      alert("Por favor complete correo y contraseña");
      return;
    }

    const parsedCost = parseFloat(costStr);
    const validCost =
      !isNaN(parsedCost) && parsedCost > 0
        ? Number(parsedCost.toFixed(2))
        : undefined;

    const parsedMax = parseInt(maxProfilesStr, 10);
    const validMaxProfiles =
      !isNaN(parsedMax) && parsedMax >= 1 ? parsedMax : undefined;

    const passwordChanged = Boolean(
      accountToEdit && accountToEdit.password !== password,
    );

    const newAcc: SupplierAccount = {
      ...(accountToEdit ? accountToEdit : {}),
      id: accountToEdit ? accountToEdit.id : `sup-acc-${Date.now()}`,
      supplierId: supplier.id,
      supplierName: supplier.name,
      serviceName,
      email,
      password,
      expirationDate,
      browser,
      webmailUrl,
      notes,
      status: accountToEdit?.status || "active",
      ...(validCost !== undefined
        ? { cost: validCost }
        : accountToEdit?.cost !== undefined
          ? { cost: accountToEdit.cost }
          : {}),
      ...(validMaxProfiles !== undefined ? { maxProfiles: validMaxProfiles } : {}),
      ...(passwordChanged
        ? { passwordRotatedAt: new Date().toISOString() }
        : {}),
    };
    if (validMaxProfiles === undefined) {
      delete newAcc.maxProfiles;
    }

    let updatedAccounts = [...supplier.accounts];
    if (accountToEdit) {
      updatedAccounts = updatedAccounts.map((a) =>
        a.id === accountToEdit.id ? newAcc : a,
      );
    } else {
      updatedAccounts.push(newAcc);
    }

    const updatedSupplier: Supplier = {
      ...supplier,
      accounts: updatedAccounts,
    };

    onClose();

    const success = await saveSupplier(updatedSupplier);
    if (!success) {
      alert(
        "No se pudo guardar la cuenta del proveedor. Verifica tu conexión e inténtalo de nuevo.",
      );
      return;
    }

    if (registerExpense && validCost && validCost > 0) {
      saveTransaction({
        id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: "expense",
        category: "supplier_payment",
        amount: validCost,
        date: getTodayISODate(),
        createdAt: new Date().toISOString(),
        paymentMethod,
        description: `${serviceName} — ${supplier.name} (${email})`,
        supplierId: supplier.id,
        supplierName: supplier.name,
        supplierAccountId: newAcc.id,
        serviceName,
      }).catch((err) =>
        console.error("Error logging supplier expense transaction:", err),
      );
    }
  };

  if (!isOpen) return null;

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
      <div className="w-full max-w-lg rounded-xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-2xl p-6 relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-[#E4E4E7] hover:bg-slate-100 dark:hover:bg-[#1A1A1E] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-6">
          <div className="p-2.5 rounded-xl bg-[#c9c918]/15 text-[#7a7a08] dark:text-[#dada28] border border-[#c9c918]/30">
            <Truck className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-lg text-slate-900 dark:text-[#E4E4E7]">
              {accountToEdit
                ? t("suppliers.modalTitleEdit")
                : t("suppliers.modalTitleAdd")}
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#94949E]">
              {t("suppliers.modalSupplier")}:{" "}
              <strong className="text-[#7a7a08] dark:text-[#dada28]">
                {supplier.name}
              </strong>
            </p>
            {accountToEdit && (
              <p className="text-[11px] text-[#7a7a08] dark:text-[#dada28] mt-1 flex items-center gap-1 font-medium">
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>
                  {resolvedLanguage === "en"
                    ? "Changes will automatically update linked free profiles and clients."
                    : "Los cambios se actualizarán automáticamente en perfiles libres y clientes vinculados."}
                </span>
              </p>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-[#94949E] mb-1">
              {t("suppliers.platform")}
            </label>
            <PlatformSelect value={serviceName} onChange={setServiceName} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className=" text-xs font-semibold text-slate-700 dark:text-[#94949E] mb-1 flex items-center gap-1">
                <Mail className="w-3.5 h-3.5 text-[#94949E]" />
                {t("suppliers.email")}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="correo@ejemplo.com"
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#1A1A1E] text-slate-900 dark:text-[#E4E4E7] text-xs font-mono"
              />
            </div>

            <div>
              <label className=" text-xs font-semibold text-slate-700 dark:text-[#94949E] mb-1 flex items-center gap-1">
                <Key className="w-3.5 h-3.5 text-[#94949E]" />
                {t("suppliers.password")}
              </label>
              <input
                type="text"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("clientModal.password")}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#1A1A1E] text-slate-900 dark:text-[#E4E4E7] text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className=" text-xs font-semibold text-slate-700 dark:text-[#94949E] mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-[#94949E]" />
                {t("suppliers.expirationDate")}
              </label>
              <DatePicker value={expirationDate} onChange={setExpirationDate} />
            </div>

            <div>
              <label className=" text-xs font-semibold text-slate-700 dark:text-[#94949E] mb-1 flex items-center gap-1">
                <Compass className="w-3.5 h-3.5 text-[#94949E]" />
                {t("suppliers.recommendedBrowser")}
              </label>
              <CustomSelect
                value={browser}
                onChange={setBrowser}
                options={[
                  { value: "Google Chrome", label: "Google Chrome" },
                  { value: "Opera", label: "Opera" },
                  { value: "Opera GX", label: "Opera GX" },
                  { value: "Brave", label: "Brave" },
                  { value: "Firefox", label: "Firefox" },
                  { value: "Navegador Edge", label: "Navegador Edge" },
                ]}
                icon={<Compass className="w-3.5 h-3.5 text-slate-400" />}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className=" text-xs font-semibold text-slate-700 dark:text-[#94949E] mb-1 flex items-center gap-1">
                <Globe className="w-3.5 h-3.5 text-[#94949E]" />
                {t("suppliers.webmailUrl")}
              </label>
              <input
                type="text"
                placeholder="https://webmail..."
                value={webmailUrl}
                onChange={(e) => setWebmailUrl(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#1A1A1E] text-slate-900 dark:text-[#E4E4E7] text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#94949E] mb-1">
                {resolvedLanguage === "en" ? "Profile Capacity" : "Capacidad (perfiles)"}
              </label>
              <input
                type="number"
                min="1"
                max="50"
                value={maxProfilesStr}
                onChange={(e) => setMaxProfilesStr(e.target.value)}
                placeholder={String(getDefaultPlatformCapacity(serviceName))}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#1A1A1E] text-slate-900 dark:text-[#E4E4E7] text-xs font-cascadia font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#94949E] mb-1">
                {resolvedLanguage === "en"
                  ? "Purchase Cost (S/ optional)"
                  : "Costo de compra (S/ opcional)"}
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 font-cascadia">
                  S/
                </span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={costStr}
                  onChange={(e) => setCostStr(e.target.value)}
                  placeholder="0.00"
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#1A1A1E] text-slate-900 dark:text-[#E4E4E7] text-xs font-cascadia font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#94949E] mb-1">
                {resolvedLanguage === "en" ? "Payment Method" : "Método de pago"}
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#1A1A1E] text-slate-900 dark:text-[#E4E4E7] text-xs font-semibold cursor-pointer"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm.id} value={pm.id}>
                    {resolvedLanguage === "en" ? pm.labelEn : pm.labelEs}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {parseFloat(costStr) > 0 && (
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={registerExpense}
                onChange={(e) => setRegisterExpense(e.target.checked)}
                className="rounded border-slate-300 text-[#c9c918] focus:ring-0"
              />
              <span>
                {resolvedLanguage === "en"
                  ? "Log expense in Historical Cash Ledger"
                  : "Registrar este costo como egreso en Caja Histórica"}
              </span>
            </label>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-[#1F1F23]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] text-slate-600 dark:text-[#94949E] text-xs font-semibold hover:bg-slate-100 dark:hover:bg-[#1A1A1E] transition-colors cursor-pointer"
            >
              {t("suppliers.cancel")}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#c9c918] hover:bg-[#b5b514] active:bg-[#a1a110] text-slate-950 text-xs font-bold shadow-lg shadow-[#c9c918]/25 transition-all cursor-pointer"
            >
              {t("suppliers.saveAccount")}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
