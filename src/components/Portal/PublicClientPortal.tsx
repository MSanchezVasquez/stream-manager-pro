import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Info,
  Key,
  Lock,
  Mail,
  MessageSquare,
  Moon,
  Receipt,
  ShieldCheck,
  Sun,
  User,
  Layers,
} from "lucide-react";
import {
  Client,
  ClientSubscription,
  PublicClientPortalData,
  PublicClientPortalSub,
} from "../../types";
import {
  buildSafeSupportWhatsAppUrl,
  PublicPortalStatus,
  subscribePublicPortalByToken,
} from "../../utils/clientPortal";
import {
  formatSubscriptionPeriod,
  getDaysRemaining,
  getPlatformDisplayName,
} from "../../utils/platformHelpers";
import { getSubPaymentInfo } from "../../utils/financeHelpers";
import { groupSubscriptionsByCombo } from "../../utils/comboHelpers";
import { PlatformIcon } from "../common/PlatformIcon";
import { CircularSpinner } from "../common/LoadingSpinners";
import { DeliveryTicketModal } from "../common/DeliveryTicketModal";
import { useThemeStore } from "../../store/themeStore";

interface PublicClientPortalProps {
  token: string;
}

function toClientSubscription(
  sub: PublicClientPortalSub,
  data: PublicClientPortalData,
): ClientSubscription {
  return {
    id: sub.id,
    clientId: data.clientId,
    clientName: data.clientName,
    serviceName: sub.serviceName,
    hireDate: sub.hireDate,
    cutDate: sub.cutDate,
    periodUnit: sub.periodUnit,
    periodValue: sub.periodValue,
    periodDays: sub.periodDays,
    email: sub.email,
    password: sub.password,
    profileName: sub.profileName,
    pin: sub.pin,
    status: sub.status,
    price: sub.price,
    paymentStatus: sub.paymentStatus,
    amountPaid: sub.amountPaid,
    paymentMethod: sub.paymentMethod,
    comboGroupId: sub.comboGroupId,
    comboName: sub.comboName,
    comboTotalPrice: sub.comboTotalPrice,
  };
}

function formatUpdatedTimestamp(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("es-PE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getSubStatusPresentation(sub: PublicClientPortalSub) {
  if (sub.status === "inactive") {
    return {
      label: "Inactiva",
      textClass: "text-slate-500 dark:text-slate-400",
      icon: Info,
      daysLabel: "Servicio inactivo",
    };
  }
  const days = sub.cutDate ? getDaysRemaining(sub.cutDate) : null;
  if (days === null || Number.isNaN(days)) {
    return {
      label: "Activa",
      textClass: "text-emerald-600 dark:text-emerald-400",
      icon: CheckCircle2,
      daysLabel: "Fecha por confirmar",
    };
  }
  if (sub.status === "expired" || days < 0) {
    const absDays = Math.abs(days);
    return {
      label: "Vencida",
      textClass: "text-rose-600 dark:text-rose-400",
      icon: AlertCircle,
      daysLabel:
        absDays === 1 ? "Venció hace 1 día" : `Venció hace ${absDays} días`,
    };
  }
  if (days === 0) {
    return {
      label: "Vence hoy",
      textClass: "text-amber-600 dark:text-amber-400",
      icon: Clock,
      daysLabel: "Corte programado hoy",
    };
  }
  if (days <= 5) {
    return {
      label: `Por vencer`,
      textClass: "text-amber-600 dark:text-amber-400",
      icon: Clock,
      daysLabel: days === 1 ? "Queda 1 día" : `Quedan ${days} días`,
    };
  }
  return {
    label: "Vigente",
    textClass: "text-emerald-600 dark:text-emerald-400",
    icon: CheckCircle2,
    daysLabel: `Quedan ${days} días`,
  };
}

export const PublicClientPortal: React.FC<PublicClientPortalProps> = ({
  token,
}) => {
  const { themeMode, setThemeMode } = useThemeStore();
  const isDark =
    themeMode === "dark" ||
    (themeMode === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const [portalState, setPortalState] = useState<{
    status: PublicPortalStatus;
    data: PublicClientPortalData | null;
  }>({ status: "loading", data: null });

  const [revealedPasswords, setRevealedPasswords] = useState<
    Record<string, boolean>
  >({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [ticketModalSubs, setTicketModalSubs] = useState<
    ClientSubscription[] | null
  >(null);

  useEffect(() => {
    setPortalState({ status: "loading", data: null });
    const unsub = subscribePublicPortalByToken(token, (next) => {
      setPortalState(next);
    });
    return () => unsub();
  }, [token]);

  const handleCopy = (value: string, fieldId: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedId(fieldId);
    setTimeout(() => {
      setCopiedId((prev) => (prev === fieldId ? null : prev));
    }, 1800);
  };

  const portal = portalState.data;

  const syntheticClient: Client | null = useMemo(() => {
    if (!portal) return null;
    return {
      id: portal.clientId,
      name: portal.clientName,
      status: portal.clientStatus,
      createdAt: portal.updatedAt,
      subscriptions: portal.subscriptions.map((s) =>
        toClientSubscription(s, portal),
      ),
    };
  }, [portal]);

  const summary = useMemo(() => {
    if (!portal) {
      return {
        total: 0,
        activeCount: 0,
        soonOrExpiredCount: 0,
        pendingDebt: 0,
        nearestCutDate: "",
      };
    }
    let activeCount = 0;
    let soonOrExpiredCount = 0;
    let pendingDebt = 0;
    let nearestCutDate = "";
    let smallestDays = Infinity;

    for (const sub of portal.subscriptions) {
      if (sub.status !== "inactive") {
        activeCount += 1;
      }
      const days = sub.cutDate ? getDaysRemaining(sub.cutDate) : null;
      if (days !== null && !Number.isNaN(days)) {
        if (days <= 5) soonOrExpiredCount += 1;
        if (days >= 0 && days < smallestDays) {
          smallestDays = days;
          nearestCutDate = sub.cutDate;
        }
      }
      const mapped = toClientSubscription(sub, portal);
      const pay = getSubPaymentInfo(mapped);
      if (pay.hasDebt) {
        pendingDebt += pay.pendingAmount;
      }
    }

    return {
      total: portal.subscriptions.length,
      activeCount,
      soonOrExpiredCount,
      pendingDebt,
      nearestCutDate,
    };
  }, [portal]);

  const supportWhatsAppUrl = useMemo(() => {
    if (!portal) return null;
    return buildSafeSupportWhatsAppUrl(portal.supportPhone, portal.clientName);
  }, [portal]);

  if (portalState.status === "loading") {
    return (
      <div className="min-h-screen w-full bg-slate-50 dark:bg-[#0D0D11] flex flex-col items-center justify-center px-4">
        <CircularSpinner size={36} />
        <p className="mt-4 text-sm font-medium text-slate-600 dark:text-slate-300">
          Cargando tu consulta de suscripciones...
        </p>
      </div>
    );
  }

  if (portalState.status !== "ready" || !portal || !syntheticClient) {
    const isPermission = portalState.status === "permission_denied";
    return (
      <div className="min-h-screen w-full bg-slate-50 dark:bg-[#0D0D11] flex flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#14141A] border border-slate-200 dark:border-[#24242E] p-7 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-[#1E1E26] text-slate-500 dark:text-slate-300 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            {isPermission
              ? "Portal pendiente de activación"
              : "Enlace no disponible"}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {isPermission
              ? "El administrador aún debe habilitar el acceso de lectura pública en Firebase para este portal."
              : "Este enlace de consulta fue desactivado, expiró o no es válido. Solicita un nuevo enlace actualizado a tu proveedor."}
          </p>
        </div>
      </div>
    );
  }

  const updatedLabel = formatUpdatedTimestamp(portal.updatedAt);

  return (
    <div className="min-h-screen w-full bg-slate-50 dark:bg-[#0D0D11] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-[#1E1E26] bg-white/90 dark:bg-[#121217]/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="min-w-0 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 flex items-center justify-center font-bold text-sm shrink-0">
              {portal.businessName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white truncate">
                {portal.businessName}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Consulta personal · Solo lectura
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setThemeMode(isDark ? "light" : "dark")}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-[#24242E] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1B1B22] transition-colors cursor-pointer"
              aria-label={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
              title={isDark ? "Modo claro" : "Modo oscuro"}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {syntheticClient.subscriptions.length > 0 && (
              <button
                type="button"
                onClick={() => setTicketModalSubs(syntheticClient.subscriptions)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
              >
                <Receipt className="w-4 h-4 shrink-0" />
                <span>Comprobante</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Client Greeting & Summary Strip */}
        <section className="rounded-2xl bg-white dark:bg-[#14141A] border border-slate-200 dark:border-[#22222C] p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-100 dark:border-[#22222C]">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Portal verificado</span>
                {updatedLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Actualizado {updatedLabel}</span>
                  </>
                )}
              </div>
              <h1 className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                Hola, {portal.clientName}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Aquí puedes consultar tus suscripciones, credenciales asignadas, fechas de corte y tu comprobante al día.
              </p>
            </div>

            {supportWhatsAppUrl && (
              <a
                href={supportWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>Soporte por WhatsApp</span>
              </a>
            )}
          </div>

          <div className="pt-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Servicios activos
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                {summary.activeCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Próximo corte
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                {summary.nearestCutDate || "—"}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Por vencer / vencidos
              </p>
              <p
                className={`mt-0.5 text-lg font-bold tabular-nums ${
                  summary.soonOrExpiredCount > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-slate-900 dark:text-white"
                }`}
              >
                {summary.soonOrExpiredCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Estado de pago
              </p>
              <p
                className={`mt-0.5 text-lg font-bold tabular-nums ${
                  summary.pendingDebt > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {summary.pendingDebt > 0
                  ? `Saldo S/ ${summary.pendingDebt.toFixed(2)}`
                  : "Al día"}
              </p>
            </div>
          </div>
        </section>

        {/* Subscriptions Grid & Combos */}
        {portal.subscriptions.length === 0 ? (
          <section className="rounded-2xl bg-white dark:bg-[#14141A] border border-slate-200 dark:border-[#22222C] p-10 text-center">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
              Aún no tienes suscripciones registradas en este enlace.
            </p>
          </section>
        ) : (
          <div className="space-y-6">
            {(() => {
              const entries = groupSubscriptionsByCombo(portal.subscriptions);
              const renderSubCard = (sub: PublicClientPortalSub) => {
                const statusInfo = getSubStatusPresentation(sub);
                const StatusIcon = statusInfo.icon;
                const mappedSub = toClientSubscription(sub, portal);
                const pay = getSubPaymentInfo(mappedSub);
                const periodLabel = formatSubscriptionPeriod(
                  sub.periodUnit,
                  sub.periodValue,
                  sub.periodDays,
                  "es",
                );
                const isPassShown = !!revealedPasswords[sub.id];

                return (
                  <article
                    key={sub.id}
                    className="rounded-2xl bg-white dark:bg-[#14141A] border border-slate-200 dark:border-[#22222C] p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-4">
                      {/* Platform Title + Explicit Status */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <PlatformIcon
                            platform={sub.serviceName}
                            className="w-9 h-9 rounded-xl shrink-0"
                          />
                          <div className="min-w-0">
                            <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                              {getPlatformDisplayName(sub.serviceName)}
                            </h2>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {periodLabel}
                              {sub.hireDate ? ` · Desde ${sub.hireDate}` : ""}
                            </p>
                          </div>
                        </div>

                        <div
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${statusInfo.textClass}`}
                        >
                          <StatusIcon className="w-4 h-4 shrink-0" />
                          <span>{statusInfo.label}</span>
                        </div>
                      </div>

                      {/* Cut Date Highlight Row */}
                      <div className="flex items-center justify-between gap-2 py-2.5 border-y border-slate-100 dark:border-[#22222C] text-xs">
                        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                          <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>Fecha de corte</span>
                        </div>
                        <div className="text-right">
                          <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                            {sub.cutDate || "Sin fecha"}
                          </span>
                          <span className="mx-1.5 text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <span className={`font-medium ${statusInfo.textClass}`}>
                            {statusInfo.daysLabel}
                          </span>
                        </div>
                      </div>

                      {/* Credentials List */}
                      <div className="space-y-2.5 text-sm">
                        {sub.email && (
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 min-w-0 text-slate-600 dark:text-slate-400">
                              <Mail className="w-4 h-4 shrink-0" />
                              <span className="truncate font-mono text-xs sm:text-sm text-slate-900 dark:text-slate-100">
                                {sub.email}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopy(sub.email!, `${sub.id}-email`)}
                              className="min-h-[36px] min-w-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-[#252530] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E1E26] inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                            >
                              {copiedId === `${sub.id}-email` ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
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
                        )}

                        {portal.showPassword && sub.password ? (
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 min-w-0 text-slate-600 dark:text-slate-400">
                              <Key className="w-4 h-4 shrink-0" />
                              <span className="truncate font-mono text-xs sm:text-sm text-slate-900 dark:text-slate-100">
                                {isPassShown ? sub.password : "••••••••••"}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedPasswords((prev) => ({
                                    ...prev,
                                    [sub.id]: !prev[sub.id],
                                  }))
                                }
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-[#252530] text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-[#1E1E26] transition-colors cursor-pointer"
                                title={isPassShown ? "Ocultar clave" : "Ver clave"}
                                aria-label={
                                  isPassShown ? "Ocultar clave" : "Ver clave"
                                }
                              >
                                {isPassShown ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopy(sub.password!, `${sub.id}-pass`)
                                }
                                className="min-h-[36px] min-w-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-[#252530] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E1E26] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                {copiedId === `${sub.id}-pass` ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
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
                        ) : !portal.showPassword ? (
                          <p className="text-xs text-slate-400 dark:text-slate-500">
                            Contraseña protegida por el administrador.
                          </p>
                        ) : null}

                        {(sub.profileName || sub.pin) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex items-center gap-3 text-xs sm:text-sm text-slate-700 dark:text-slate-200 min-w-0">
                              {sub.profileName && (
                                <span className="inline-flex items-center gap-1.5 truncate">
                                  <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span className="font-semibold">
                                    {sub.profileName}
                                  </span>
                                </span>
                              )}
                              {sub.pin && (
                                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  <span className="text-slate-400">PIN:</span>
                                  <span className="font-bold">{sub.pin}</span>
                                </span>
                              )}
                            </div>

                            {sub.pin && (
                              <button
                                type="button"
                                onClick={() => handleCopy(sub.pin!, `${sub.id}-pin`)}
                                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-[#252530] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E1E26] inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                              >
                                {copiedId === `${sub.id}-pin` ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                    <span>PIN copiado</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>Copiar PIN</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Card Footer: Payment status + Receipt button */}
                    <div className="pt-3 border-t border-slate-100 dark:border-[#22222C] flex items-center justify-between gap-3">
                      <div className="text-xs">
                        {pay.price > 0 ? (
                          <span
                            className={`font-semibold tabular-nums ${
                              pay.hasDebt
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-emerald-600 dark:text-emerald-400"
                            }`}
                          >
                            {pay.hasDebt
                              ? `Saldo pendiente: S/ ${pay.pendingAmount.toFixed(2)}`
                              : `Pagado · S/ ${pay.price.toFixed(2)}`}
                          </span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">
                            Plan asignado
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setTicketModalSubs([mappedSub])}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#262632] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1D1D25] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Receipt className="w-3.5 h-3.5 shrink-0" />
                        <span>Ver comprobante</span>
                      </button>
                    </div>
                  </article>
                );
              };

              const comboEntries = entries.filter((e) => e.kind === "combo");
              const singleEntries = entries.filter((e) => e.kind === "single");

              return (
                <>
                  {comboEntries.map((entry) => {
                    if (entry.kind !== "combo") return null;
                    const mappedGroup = entry.subs.map((s) =>
                      toClientSubscription(s, portal),
                    );
                    return (
                      <section
                        key={`portal-combo-${entry.comboGroupId}`}
                        className="rounded-2xl border border-indigo-500/25 dark:border-indigo-500/30 bg-indigo-500/[0.03] dark:bg-indigo-500/[0.05] p-4 sm:p-5 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-indigo-500/15">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                              <Layers className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                                {entry.comboName}
                              </h2>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Paquete de {entry.subs.length} plataformas
                                {entry.comboTotalPrice > 0
                                  ? ` · Total S/ ${entry.comboTotalPrice.toFixed(2)}`
                                  : ""}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setTicketModalSubs(mappedGroup)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Receipt className="w-3.5 h-3.5 shrink-0" />
                            <span>Comprobante del combo</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {entry.subs.map(renderSubCard)}
                        </div>
                      </section>
                    );
                  })}

                  {singleEntries.length > 0 && (
                    <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {singleEntries.map((entry) =>
                        entry.kind === "single" ? renderSubCard(entry.sub) : null,
                      )}
                    </section>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* Usage Rules Note */}
        <section className="rounded-2xl border border-slate-200 dark:border-[#22222C] bg-white dark:bg-[#14141A] px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <p>
            Por seguridad, no cambies el correo ni la contraseña de la cuenta y utiliza únicamente tu perfil asignado.
          </p>
          <span className="whitespace-nowrap shrink-0 font-medium text-slate-700 dark:text-slate-300">
            {portal.businessName}
          </span>
        </section>
      </main>

      {/* Receipt Modal */}
      {ticketModalSubs && (
        <DeliveryTicketModal
          isOpen={!!ticketModalSubs}
          onClose={() => setTicketModalSubs(null)}
          client={syntheticClient}
          subscriptions={ticketModalSubs}
          mode="delivery"
          businessNameOverride={portal.businessName}
        />
      )}
    </div>
  );
};
