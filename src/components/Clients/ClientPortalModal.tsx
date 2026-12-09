import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  X,
} from "lucide-react";
import { Client } from "../../types";
import { useDataStore } from "../../store/dataStore";
import { useSettingsStore } from "../../store/settingsStore";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";
import {
  getClientPortalUrl,
  PUBLIC_PORTAL_RULES_SNIPPET,
} from "../../utils/clientPortal";
import { CircularSpinner } from "../common/LoadingSpinners";

interface ClientPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  client: Client | null;
}

export const ClientPortalModal: React.FC<ClientPortalModalProps> = ({
  isOpen,
  onClose,
  client,
}) => {
  useBodyScrollLock(isOpen);
  const { clients, enableClientPortal, disableClientPortal } = useDataStore();
  const { supportWhatsAppPhone, setSupportWhatsAppPhone } = useSettingsStore();

  // Always read freshest client state from store so toggles reflect immediately
  const liveClient =
    clients.find((c) => c.id === client?.id) || client || null;

  const [isWorking, setIsWorking] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);
  const [permissionWarning, setPermissionWarning] = useState(false);
  const [supportInput, setSupportInput] = useState(supportWhatsAppPhone || "");
  const [showPasswordOpt, setShowPasswordOpt] = useState(true);

  useEffect(() => {
    if (!isOpen || !liveClient) return;
    setShowPasswordOpt(liveClient.portalShowPassword !== false);
    setSupportInput(supportWhatsAppPhone || "");
    setPermissionWarning(false);
  }, [isOpen, liveClient?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !liveClient) return null;

  const isActive = Boolean(liveClient.portalEnabled && liveClient.portalToken);
  const portalUrl = liveClient.portalToken
    ? getClientPortalUrl(liveClient.portalToken)
    : "";

  const handleActivateOrRegenerate = async (regenerate = false) => {
    setIsWorking(true);
    setSupportWhatsAppPhone(supportInput);
    const res = await enableClientPortal(liveClient.id, {
      showPassword: showPasswordOpt,
      regenerate,
      supportPhone: supportInput,
    });
    setIsWorking(false);
    if (res.permissionDenied) {
      setPermissionWarning(true);
    } else if (res.ok) {
      setPermissionWarning(false);
    }
  };

  const handleTogglePasswordVisibility = async () => {
    const nextVal = !showPasswordOpt;
    setShowPasswordOpt(nextVal);
    if (isActive) {
      setIsWorking(true);
      const res = await enableClientPortal(liveClient.id, {
        showPassword: nextVal,
        supportPhone: supportInput,
      });
      setIsWorking(false);
      if (res.permissionDenied) {
        setPermissionWarning(true);
      }
    }
  };

  const handleSaveSupportPhone = async () => {
    setSupportWhatsAppPhone(supportInput);
    if (isActive) {
      setIsWorking(true);
      const res = await enableClientPortal(liveClient.id, {
        showPassword: showPasswordOpt,
        supportPhone: supportInput,
      });
      setIsWorking(false);
      if (res.permissionDenied) {
        setPermissionWarning(true);
      }
    }
  };

  const handleDisable = async () => {
    setIsWorking(true);
    await disableClientPortal(liveClient.id);
    setIsWorking(false);
    setPermissionWarning(false);
  };

  const handleCopyUrl = () => {
    if (!portalUrl) return;
    navigator.clipboard.writeText(portalUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const handleCopyRules = () => {
    navigator.clipboard.writeText(PUBLIC_PORTAL_RULES_SNIPPET);
    setCopiedRules(true);
    setTimeout(() => setCopiedRules(false), 2000);
  };

  const cleanClientPhone = (liveClient.phone || "").replace(/[^0-9]/g, "");
  const waShareMsg = `Hola *${liveClient.name}* 👋\n\nAquí tienes tu enlace personal de consulta (solo lectura). Puedes revisarlo cuando quieras para ver tus suscripciones activas, fecha de corte, perfil/PIN y tu comprobante actualizado:\n\n🔗 ${portalUrl}`;
  const waShareHref = cleanClientPhone
    ? `https://wa.me/${cleanClientPhone}?text=${encodeURIComponent(waShareMsg)}`
    : `https://wa.me/?text=${encodeURIComponent(waShareMsg)}`;

  return createPortal(
    <div className="fixed inset-0 z-[105] flex items-center justify-center p-4 overscroll-contain">
      <div
        className="fixed inset-0 bg-black/45 dark:bg-black/65 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-lg rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] shadow-2xl overflow-hidden animate-scale-in max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#24242C] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isActive
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
              }`}
            >
              <Link2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                Enlace público de consulta
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {liveClient.name} · Solo lectura · Se actualiza automático
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1F1F26] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {!isActive ? (
            <div className="rounded-2xl border border-slate-200 dark:border-[#25252D] bg-slate-50 dark:bg-[#181820] p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-1">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Comparte un enlace corto y seguro con {liveClient.name}
                  </p>
                  <p>
                    Tu cliente podrá revisar sus plataformas activas, fechas de corte, perfil/PIN y comprobante actualizado sin iniciar sesión y sin ver tus costos ni proveedores.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Enlace activo del cliente
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={portalUrl}
                    onClick={(e) => (e.target as HTMLInputElement).select()}
                    className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#25252D] bg-slate-50 dark:bg-[#181820] text-xs font-mono text-slate-800 dark:text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 text-xs font-bold inline-flex items-center gap-1.5 transition-opacity cursor-pointer shrink-0"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <a
                  href={portalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-[140px] py-2.5 px-3 rounded-xl border border-slate-200 dark:border-[#262630] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E1E26] inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir vista previa</span>
                </a>

                <a
                  href={waShareHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-[160px] py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Enviar por WhatsApp</span>
                </a>
              </div>
            </div>
          )}

          {/* Privacy & Support Options */}
          <div className="rounded-2xl border border-slate-200 dark:border-[#25252D] p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                {showPasswordOpt ? (
                  <Eye className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                ) : (
                  <EyeOff className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Mostrar contraseñas en el enlace
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Si lo desactivas, el cliente solo verá correo, perfil, PIN y fecha de corte.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isWorking}
                onClick={handleTogglePasswordVisibility}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                  showPasswordOpt
                    ? "bg-emerald-600"
                    : "bg-slate-300 dark:bg-slate-700"
                }`}
                aria-label="Alternar visibilidad de contraseñas"
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    showPasswordOpt ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-[#22222C]">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tu WhatsApp de soporte (opcional)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={supportInput}
                  onChange={(e) => setSupportInput(e.target.value)}
                  placeholder="Ej. +51 987 654 321"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#25252D] bg-slate-50 dark:bg-[#181820] text-xs text-slate-900 dark:text-white"
                />
                {isActive && (
                  <button
                    type="button"
                    disabled={isWorking}
                    onClick={handleSaveSupportPhone}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#25252D] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E1E26] transition-colors cursor-pointer shrink-0"
                  >
                    Aplicar
                  </button>
                )}
              </div>
            </div>
          </div>

          {permissionWarning && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-2">
              <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    Falta actualizar las reglas de Firestore para abrir el enlace en otros dispositivos
                  </p>
                  <p className="text-[11px] opacity-90">
                    Copia estas reglas actualizadas y pégalas en Firebase Console → Firestore Database → Reglas (o ejecuta el deploy de reglas).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyRules}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedRules ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Reglas copiadas</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar reglas de Firestore</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#101014] border-t border-slate-200 dark:border-[#24242C] flex flex-wrap items-center justify-between gap-2">
          {isActive ? (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isWorking}
                  onClick={() => handleActivateOrRegenerate(true)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#262630] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1D1D25] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                  title="Crea un nuevo enlace e invalida el anterior"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Regenerar</span>
                </button>
                <button
                  type="button"
                  disabled={isWorking}
                  onClick={handleDisable}
                  className="px-3 py-2 rounded-xl border border-rose-500/25 bg-rose-500/10 hover:bg-rose-500/15 text-xs font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <ShieldOff className="w-3.5 h-3.5" />
                  <span>Desactivar</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
              >
                Listo
              </button>
            </>
          ) : (
            <div className="w-full flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#262630] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1D1D25] transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isWorking}
                onClick={() => handleActivateOrRegenerate(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 text-xs font-bold inline-flex items-center gap-2 transition-opacity cursor-pointer disabled:opacity-60"
              >
                {isWorking && <CircularSpinner size={14} />}
                <Link2 className="w-3.5 h-3.5" />
                <span>Generar enlace seguro</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
