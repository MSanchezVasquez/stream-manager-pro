import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  KeyRound,
  RefreshCw,
  Check,
  ExternalLink,
  Copy,
  ShieldAlert,
  Sparkles,
  User,
} from "lucide-react";
import { Client, ClientSubscription, Supplier, SupplierAccount } from "../../types";
import { useDataStore } from "../../store/dataStore";
import { useTranslation } from "../../utils/translations";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";
import { getPlatformDisplayName } from "../../utils/platformHelpers";
import { getTodayISODate } from "../../utils/financeHelpers";
import {
  generateStrongPassword,
  getAccountOccupancyReport,
} from "../../utils/supplierOccupancyHelpers";

interface PasswordRotationModalProps {
  isOpen: boolean;
  onClose: () => void;
  supplier: Supplier;
  account: SupplierAccount;
}

export const PasswordRotationModal: React.FC<PasswordRotationModalProps> = ({
  isOpen,
  onClose,
  supplier,
  account,
}) => {
  useBodyScrollLock(isOpen);
  const { resolvedLanguage } = useTranslation();
  const isEn = resolvedLanguage === "en";

  const { clients, suppliers, freeProfiles, saveSupplier, saveClient } =
    useDataStore();

  const currentSupplier =
    suppliers.find((s) => s.id === supplier.id) || supplier;
  const currentAccount =
    currentSupplier.accounts.find((a) => a.id === account.id) || account;

  const [step, setStep] = useState<"rotate" | "notify">("rotate");
  const [newPassword, setNewPassword] = useState("");
  const [savedPassword, setSavedPassword] = useState("");
  const [markChurnedAsRotated, setMarkChurnedAsRotated] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [includeExpiredActive, setIncludeExpiredActive] = useState(false);
  const [sentKeys, setSentKeys] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep("rotate");
      setNewPassword(generateStrongPassword(10));
      setSavedPassword("");
      setMarkChurnedAsRotated(true);
      setIncludeExpiredActive(false);
      setSentKeys({});
    }
  }, [isOpen, account.id]);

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

  const notifyTargets = useMemo(() => {
    return includeExpiredActive
      ? report.activeAssigned
      : report.activeUpToDateAssigned;
  }, [includeExpiredActive, report]);

  if (!isOpen) return null;

  const todayISO = getTodayISODate();
  const platformLabel = getPlatformDisplayName(currentAccount.serviceName);

  const buildPasswordMessage = (client: Client, sub: ClientSubscription) => {
    const pwd = savedPassword || currentAccount.password;
    const profilePart = sub.profileName
      ? `\n👤 *${isEn ? "Profile" : "Perfil"}:* ${sub.profileName}`
      : "";
    if (isEn) {
      return `Hello *${client.name}* 👋\n\nFor security, we have updated the password for your *${platformLabel}* account.\n\n📧 *Email:* ${currentAccount.email}\n🔑 *New password:* ${pwd}${profilePart}\n\nThank you for your preference! ✨`;
    }
    return `Hola *${client.name}* 👋\n\nPor seguridad, hemos actualizado la contraseña de tu cuenta de *${platformLabel}*.\n\n📧 *Correo:* ${currentAccount.email}\n🔑 *Nueva contraseña:* ${pwd}${profilePart}\n\n¡Muchas gracias por tu preferencia! ✨`;
  };

  const handleSaveRotation = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPassword.trim();
    if (!trimmed) return;
    setIsSaving(true);

    const nextRotatedIds = markChurnedAsRotated
      ? Array.from(
          new Set([
            ...(currentAccount.rotatedOutSubIds || []),
            ...report.churnedOrExpired.map((c) => c.churnKey),
          ]),
        )
      : currentAccount.rotatedOutSubIds;

    const updatedAccounts = currentSupplier.accounts.map((a) =>
      a.id === currentAccount.id
        ? {
            ...a,
            password: trimmed,
            passwordRotatedAt: new Date().toISOString(),
            ...(nextRotatedIds ? { rotatedOutSubIds: nextRotatedIds } : {}),
          }
        : a,
    );

    const ok = await saveSupplier({
      ...currentSupplier,
      accounts: updatedAccounts,
    });

    setIsSaving(false);
    if (ok) {
      setSavedPassword(trimmed);
      setStep("notify");
    }
  };

  const markClientAsNotified = (client: Client, sub: ClientSubscription) => {
    const key = `${client.id}:${sub.id}`;
    setSentKeys((prev) => ({ ...prev, [key]: true }));
    const updatedSubs = client.subscriptions.map((s) =>
      s.id === sub.id ? { ...s, lastNotifiedAt: todayISO } : s,
    );
    saveClient({
      ...client,
      subscriptions: updatedSubs,
    });
  };

  const handleCopyMessage = (client: Client, sub: ClientSubscription) => {
    const key = `${client.id}:${sub.id}`;
    navigator.clipboard.writeText(buildPasswordMessage(client, sub));
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center p-3 sm:p-4 bg-black/50 dark:bg-black/70 backdrop-blur-[2px] animate-fade-in overscroll-contain"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-[#22222A] flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {step === "rotate"
                  ? isEn
                    ? "Rotate Account Password"
                    : "Rotar contraseña de cuenta"
                  : isEn
                    ? "Notify Active Clients"
                    : "Avisar nueva clave a clientes"}
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#94949E] font-mono truncate">
                {platformLabel} · {currentAccount.email}
              </p>
            </div>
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
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {step === "rotate" ? (
            <form onSubmit={handleSaveRotation} className="space-y-4">
              {report.unrotatedChurned.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>
                      {isEn
                        ? `${report.unrotatedChurned.length} expired/inactive access detected:`
                        : `${report.unrotatedChurned.length} acceso(s) vencido(s) o inactivo(s) detectado(s):`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {report.unrotatedChurned.map((entry) => (
                      <span
                        key={entry.churnKey}
                        className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#141418] border border-amber-500/20 text-[11px] font-medium text-slate-700 dark:text-slate-300"
                      >
                        {entry.client.name} (
                        {entry.reason === "expired_sub"
                          ? isEn
                            ? "Expired"
                            : "Vencido"
                          : isEn
                            ? "Inactive"
                            : "Inactivo"}
                        )
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-[#94949E]">
                    {isEn ? "Current password" : "Contraseña actual"}
                  </label>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {currentAccount.password}
                  </span>
                </div>

                <label className="block text-xs font-semibold text-slate-700 dark:text-[#94949E] mb-1.5 mt-3">
                  {isEn ? "New Password" : "Nueva contraseña"}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-50 dark:bg-[#1A1A1E] text-slate-900 dark:text-white text-sm font-mono font-bold focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setNewPassword(generateStrongPassword(10))}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-slate-100 dark:bg-[#1E1E26] hover:bg-slate-200 dark:hover:bg-[#282832] text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{isEn ? "Generate" : "Generar"}</span>
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-xs text-indigo-700 dark:text-indigo-300 flex items-start gap-2">
                <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {isEn
                    ? `Saving will automatically sync the new password to ${report.activeAssigned.length} active client(s) and ${report.freeProfilesStock} free profile(s).`
                    : `Al guardar se sincronizará automáticamente con ${report.activeAssigned.length} cliente(s) activo(s) y ${report.freeProfilesStock} perfil(es) libre(s).`}
                </span>
              </div>

              {report.churnedOrExpired.length > 0 && (
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={markChurnedAsRotated}
                    onChange={(e) => setMarkChurnedAsRotated(e.target.checked)}
                    className="rounded border-slate-300 text-amber-500 focus:ring-0"
                  />
                  <span>
                    {isEn
                      ? "Clear rotation warning for current expired/inactive clients"
                      : "Limpiar alerta de cambio de clave para los vencidos/inactivos actuales"}
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-[#22222A]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] text-slate-600 dark:text-[#94949E] text-xs font-semibold hover:bg-slate-100 dark:hover:bg-[#1A1A1E] cursor-pointer"
                >
                  {isEn ? "Cancel" : "Cancelar"}
                </button>
                <button
                  type="submit"
                  disabled={isSaving || !newPassword.trim()}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold shadow-md shadow-amber-500/20 flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {isSaving
                      ? isEn
                        ? "Updating..."
                        : "Actualizando..."
                      : isEn
                        ? "Save & Continue to WhatsApp"
                        : "Guardar y avisar por WhatsApp"}
                  </span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>
                    {isEn
                      ? "Password updated and synced! New password:"
                      : "¡Contraseña actualizada y sincronizada! Nueva clave:"}
                  </span>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#121216] border border-emerald-500/30 font-mono text-xs font-bold text-slate-900 dark:text-white">
                  {savedPassword}
                </span>
              </div>

              {report.activeAssigned.length >
                report.activeUpToDateAssigned.length && (
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeExpiredActive}
                    onChange={(e) => setIncludeExpiredActive(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-500 focus:ring-0"
                  />
                  <span>
                    {isEn
                      ? `Also show expired active clients (${report.activeAssigned.length - report.activeUpToDateAssigned.length})`
                      : `Mostrar también clientes activos con suscripción vencida (${report.activeAssigned.length - report.activeUpToDateAssigned.length})`}
                  </span>
                </label>
              )}

              {notifyTargets.length === 0 ? (
                <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-[#26262E] text-xs text-slate-500 dark:text-[#94949E]">
                  {isEn
                    ? "No active up-to-date clients to notify on this account."
                    : "No hay clientes activos al día para notificar en esta cuenta."}
                </div>
              ) : (
                <div className="space-y-2">
                  {notifyTargets.map(({ client, sub, isExpired }) => {
                    const key = `${client.id}:${sub.id}`;
                    const wasSent = Boolean(sentKeys[key]);
                    const cleanPhone = client.phone
                      ? client.phone.replace(/[^0-9]/g, "")
                      : "";
                    const waUrl = cleanPhone
                      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                          buildPasswordMessage(client, sub),
                        )}`
                      : `https://wa.me/?text=${encodeURIComponent(
                          buildPasswordMessage(client, sub),
                        )}`;

                    return (
                      <div
                        key={key}
                        className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 transition-colors ${
                          wasSent
                            ? "bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-300/60 dark:border-emerald-500/30"
                            : "bg-slate-50/70 dark:bg-[#18181E] border-slate-200 dark:border-[#262630]"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {client.name}
                            </span>
                            {sub.profileName && (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                ({sub.profileName})
                              </span>
                            )}
                            {isExpired && (
                              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-600 dark:text-red-400">
                                {isEn ? "Expired" : "Vencido"}
                              </span>
                            )}
                            {wasSent && (
                              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                                {isEn ? "Sent" : "Avisado"}
                              </span>
                            )}
                          </div>
                          {client.phone && (
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                              {client.phone}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(client, sub)}
                            className="p-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#22222A] cursor-pointer"
                            title={isEn ? "Copy message" : "Copiar mensaje"}
                          >
                            {copiedKey === key ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>

                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => markClientAsNotified(client, sub)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                              wasSent
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
                                : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm shadow-emerald-600/20"
                            }`}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>
                              {wasSent
                                ? isEn
                                  ? "Send again"
                                  : "Reenviar"
                                : "WhatsApp"}
                            </span>
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-end pt-3 border-t border-slate-200 dark:border-[#22222A]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-bold cursor-pointer"
                >
                  {isEn ? "Done" : "Listo"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
