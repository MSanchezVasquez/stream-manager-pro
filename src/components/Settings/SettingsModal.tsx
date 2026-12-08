import React, { useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import gsap from "gsap";
import {
  X,
  ChevronDown,
  Check,
  CalendarDays,
  Languages,
  Palette,
  KeyRound,
  Lock,
  BellRing,
  Clock,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { useThemeStore } from "../../store/themeStore";
import { useSettingsStore, WeekStart } from "../../store/settingsStore";
import { useAuthStore } from "../../store/authStore";
import { useDataStore } from "../../store/dataStore";
import { LANGUAGES } from "../../utils/languages";
import { useTranslation } from "../../utils/translations";
import { LanguageFlag } from "../common/LanguageFlag";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";
import {
  BrowserNotificationPermission,
  buildDailySummaryMetrics,
  buildDailySummaryNotification,
  getBrowserNotificationPermission,
  isStandalonePWA,
  requestBrowserNotificationPermission,
  triggerLocalPushNotification,
} from "../../utils/dailyNotificationScheduler";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenVaultModal?: () => void;
  onOpenSetPasswordModal?: () => void;
}

const ACCENT = "#1A1A1A";

function RadioRow({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 py-2 text-left text-sm text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-[#1F1F26] rounded-xl px-2 -mx-2 transition-colors cursor-pointer"
    >
      <div
        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
          selected
            ? "border-[#1A1A1A] dark:border-white"
            : "border-slate-300 dark:border-slate-600"
        }`}
      >
        {selected && (
          <div className="w-2.5 h-2.5 rounded-full bg-[#1A1A1A] dark:bg-white" />
        )}
      </div>
      <span className={selected ? "font-semibold" : "font-normal"}>
        {label}
      </span>
    </button>
  );
}

function SettingsCard({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ElementType;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#25252D] bg-slate-50 dark:bg-[#181820] p-4">
      <div className="flex items-center gap-2 mb-3">
        <Icon className="w-4 h-4 shrink-0" style={{ color: ACCENT }} />
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
          {title}
        </h4>
      </div>
      {children}
    </div>
  );
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  onOpenVaultModal,
  onOpenSetPasswordModal,
}) => {
  useBodyScrollLock(isOpen);
  const { user, hasGoogleProvider, hasPasswordProvider } = useAuthStore();
  const { themeMode, setThemeMode } = useThemeStore();
  const {
    t,
    resolvedLanguage,
    isAutoDetect,
    detectedBrowserLanguage,
    setLanguage,
    setAutoDetectLanguage,
  } = useTranslation();
  const {
    weekStartsOn,
    setWeekStartsOn,
    dailySummaryEnabled,
    dailySummaryTime,
    setDailySummaryEnabled,
    setDailySummaryTime,
  } = useSettingsStore();
  const { clients, suppliers } = useDataStore();

  const [showLangDropdown, setShowLangDropdown] = useState(false);
  const [notifPermission, setNotifPermission] =
    useState<BrowserNotificationPermission>("default");
  const [testFeedback, setTestFeedback] = useState<string | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setShowLangDropdown(false);
    setNotifPermission(getBrowserNotificationPermission());
    setTestFeedback(null);

    if (overlayRef.current) {
      gsap.fromTo(
        overlayRef.current,
        { opacity: 0 },
        { opacity: 1, duration: 0.2, ease: "power2.out" },
      );
    }
    if (modalRef.current) {
      gsap.fromTo(
        modalRef.current,
        { scale: 0.94, opacity: 0, y: 12 },
        { scale: 1, opacity: 1, y: 0, duration: 0.28, ease: "back.out(1.5)" },
      );
    }

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const isEn = resolvedLanguage === "en";
  const dailyMetrics = buildDailySummaryMetrics(clients, suppliers);
  const standalonePwa = isStandalonePWA();

  const handleToggleDailySummary = async () => {
    if (!dailySummaryEnabled) {
      const currentPerm = getBrowserNotificationPermission();
      if (currentPerm === "default") {
        const requested = await requestBrowserNotificationPermission();
        setNotifPermission(requested);
        if (requested !== "granted") {
          setTestFeedback(
            isEn
              ? "Allow notifications in your browser to activate daily reminders."
              : "Acepta el permiso de notificaciones para activar el resumen diario.",
          );
          return;
        }
      } else if (currentPerm === "denied") {
        setNotifPermission("denied");
        setTestFeedback(
          isEn
            ? "Notifications are blocked in browser settings."
            : "Las notificaciones están bloqueadas en la configuración del navegador.",
        );
        return;
      } else if (currentPerm === "unsupported") {
        setNotifPermission("unsupported");
        setTestFeedback(
          isEn
            ? "On iOS, install the app to Home Screen to enable notifications."
            : "En iOS, instala la app en tu pantalla de inicio para recibir notificaciones.",
        );
        return;
      }
      setDailySummaryEnabled(true);
      setTestFeedback(null);
    } else {
      setDailySummaryEnabled(false);
    }
  };

  const handleSendTestSummary = async () => {
    let perm = getBrowserNotificationPermission();
    if (perm === "default") {
      perm = await requestBrowserNotificationPermission();
    }
    setNotifPermission(perm);

    if (perm !== "granted") {
      setTestFeedback(
        isEn
          ? "Permission not granted. Check browser notification settings."
          : "Permiso no concedido. Revisa los permisos del navegador.",
      );
      return;
    }

    const { title, body } = buildDailySummaryNotification(
      dailyMetrics,
      resolvedLanguage,
    );
    const sent = await triggerLocalPushNotification(title, body);
    setTestFeedback(
      sent
        ? isEn
          ? "Test notification sent!"
          : "¡Notificación de prueba enviada!"
        : isEn
          ? "Could not display notification in this environment."
          : "No se pudo mostrar la notificación en este entorno.",
    );
  };

  const currentLang =
    LANGUAGES.find((l) => l.code === resolvedLanguage) || LANGUAGES[0];

  return ReactDOM.createPortal(
    <div className="fixed inset-0 z-9999 flex items-center justify-center p-4 overscroll-contain">
      {/* Fondo suave, claro y con visibilidad (Estilo Sofascore) */}
      <div
        ref={overlayRef}
        onClick={onClose}
        onTouchMove={(e) => e.preventDefault()}
        className="fixed inset-0 bg-black/15 dark:bg-black/35 backdrop-brightness-[0.75] transition-all duration-300 animate-fade-in"
      />

      <div
        ref={modalRef}
        className="relative z-10 w-full max-w-2xl max-h-[85vh] overflow-y-auto bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] rounded-2xl shadow-2xl scrollbar-thin animate-scale-in"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-5 border-b border-slate-100 dark:border-[#25252D] bg-white/95 dark:bg-[#141418]/95 backdrop-blur-sm">
          <h3 className="text-xl font-bold text-slate-900 dark:text-white">
            {t("settings.title")}
          </h3>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1F1F26] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Grid de tarjetas de ajustes */}
        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Idioma */}
          <SettingsCard icon={Languages} title={t("settings.language")}>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowLangDropdown((o) => !o)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#0F0F12] border border-slate-200 dark:border-[#2D2D33] text-sm text-slate-900 dark:text-white cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <LanguageFlag code={currentLang.code} size={22} className="shrink-0" />
                  <span>{currentLang.name}</span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${showLangDropdown ? "rotate-180" : ""}`}
                />
              </button>

              {showLangDropdown && (
                <div className="absolute z-20 mt-1.5 w-full rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#0F0F12] shadow-xl py-1">
                  {LANGUAGES.map((lang) => {
                    const isSelected = lang.code === resolvedLanguage;
                    return (
                      <button
                        key={lang.code}
                        onClick={() => {
                          setLanguage(lang.code);
                          setShowLangDropdown(false);
                        }}
                        className={`w-full px-3 py-2 text-sm flex items-center justify-between transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-semibold"
                            : "text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-[#1F1F26]"
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <LanguageFlag code={lang.code} size={22} className="shrink-0" />
                          <span>{lang.name}</span>
                        </span>
                        {isSelected && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              onClick={() => setAutoDetectLanguage(!isAutoDetect)}
              className={`mt-3 w-full py-1.5 px-3.5 rounded-full border text-xs font-medium text-center transition-all cursor-pointer ${
                isAutoDetect
                  ? "border-[#1A1A1A] text-[#1A1A1A] dark:border-white dark:text-white font-semibold bg-slate-100/60 dark:bg-white/10"
                  : "border-slate-300 dark:border-[#2D2D35] text-slate-600 dark:text-[#94949E]"
              }`}
            >
              {isAutoDetect
                ? `${t("profile.autoDetect")} (${t("profile.detected")}: ${detectedBrowserLanguage === "es" ? "Español" : "English (US)"})`
                : t("profile.autoDetect")}
            </button>
          </SettingsCard>

          {/* Tema */}
          <SettingsCard icon={Palette} title={t("settings.theme")}>
            <RadioRow
              label={t("profile.themeSystem")}
              selected={themeMode === "system"}
              onClick={(e) => setThemeMode("system", e)}
            />
            <RadioRow
              label={t("profile.themeLight")}
              selected={themeMode === "light"}
              onClick={(e) => setThemeMode("light", e)}
            />
            <RadioRow
              label={t("profile.themeDark")}
              selected={themeMode === "dark"}
              onClick={(e) => setThemeMode("dark", e)}
            />
          </SettingsCard>

          {/* Primer día de la semana */}
          <SettingsCard icon={CalendarDays} title={t("settings.weekStart")}>
            <RadioRow
              label={t("settings.monday")}
              selected={weekStartsOn === "monday"}
              onClick={() => setWeekStartsOn("monday" as WeekStart)}
            />
            <RadioRow
              label={t("settings.sunday")}
              selected={weekStartsOn === "sunday"}
              onClick={() => setWeekStartsOn("sunday" as WeekStart)}
            />
            <p className="mt-2 text-[11px] text-slate-500 dark:text-[#94949E] leading-relaxed">
              {t("settings.langDesc")}
            </p>
          </SettingsCard>

          {/* Seguridad y Contraseña */}
          {user && onOpenSetPasswordModal && (
            <SettingsCard
              icon={KeyRound}
              title={
                hasGoogleProvider() && !hasPasswordProvider()
                  ? t("settings.createPassword")
                  : "Seguridad y Contraseña"
              }
            >
              <div className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-[#94949E] leading-relaxed">
                  {hasGoogleProvider() && !hasPasswordProvider()
                    ? t("settings.createPasswordDesc")
                    : `Para cambiar tu contraseña de forma segura, te enviaremos un código de verificación a tu Gmail (${user.email}).`}
                </p>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSetPasswordModal();
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#1A1A1A] hover:bg-black active:bg-black text-white dark:bg-white dark:hover:bg-slate-200 dark:active:bg-slate-300 dark:text-slate-950 font-bold text-xs shadow-md shadow-black/20 dark:shadow-white/10 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 text-white dark:text-slate-950" />
                  <span>
                    {hasGoogleProvider() && !hasPasswordProvider()
                      ? t("settings.createPasswordBtn")
                      : "Cambiar Contraseña"}
                  </span>
                </button>
              </div>
            </SettingsCard>
          )}

          {/* Bóveda y Cifrado (Vault) */}
          {onOpenVaultModal && (
            <SettingsCard icon={Lock} title={t("settings.vault")}>
              <div className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-[#94949E] leading-relaxed">
                  {t("settings.vaultDesc")}
                </p>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenVaultModal();
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#202028] dark:hover:bg-[#282832] text-slate-800 dark:text-white font-bold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer border border-slate-200 dark:border-[#2D2D35]"
                >
                  <Lock className="w-3.5 h-3.5 text-indigo-500" />
                  <span>{t("settings.openVault")}</span>
                </button>
              </div>
            </SettingsCard>
          )}

          {/* Resumen Diario PWA (Notificaciones Locales) */}
          <div className="sm:col-span-2 rounded-2xl border border-slate-200 dark:border-[#25252D] bg-slate-50 dark:bg-[#181820] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <BellRing className="w-4 h-4 shrink-0 text-emerald-500" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {isEn
                    ? "Daily Summary Push Reminder (PWA)"
                    : "Resumen Diario en el Celular (PWA)"}
                </h4>
              </div>

              <button
                type="button"
                onClick={handleToggleDailySummary}
                aria-pressed={dailySummaryEnabled}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                  dailySummaryEnabled
                    ? "bg-emerald-600"
                    : "bg-slate-300 dark:bg-[#2D2D36]"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition duration-200 ${
                    dailySummaryEnabled ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-[#94949E] leading-relaxed">
              {isEn
                ? "Triggers a local notification once per day after your chosen hour showing accounts due today, expired services, and pending payments."
                : "Envía una notificación local una vez al día desde la hora elegida indicando cuántas cuentas vencen hoy, cuáles ya vencieron y cuántos cobros están pendientes."}
            </p>

            {/* Preview strip of today's counts */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-xl bg-white dark:bg-[#111116] border border-slate-200/80 dark:border-[#25252D]">
                <p className="text-sm font-black font-cascadia text-amber-600 dark:text-amber-400">
                  {dailyMetrics.clientsDueToday}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-[#94949E] truncate">
                  {isEn ? "Due today" : "Vencen hoy"}
                </p>
              </div>
              <div className="p-2 rounded-xl bg-white dark:bg-[#111116] border border-slate-200/80 dark:border-[#25252D]">
                <p className="text-sm font-black font-cascadia text-rose-600 dark:text-rose-400">
                  {dailyMetrics.clientsExpired}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-[#94949E] truncate">
                  {isEn ? "Expired" : "Vencidos"}
                </p>
              </div>
              <div className="p-2 rounded-xl bg-white dark:bg-[#111116] border border-slate-200/80 dark:border-[#25252D]">
                <p className="text-sm font-black font-cascadia text-indigo-600 dark:text-indigo-400">
                  {dailyMetrics.pendingCount}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-[#94949E] truncate">
                  {isEn ? "Unpaid" : "Por cobrar"}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#0F0F12] border border-slate-200 dark:border-[#2D2D35] text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>{isEn ? "Time:" : "Hora:"}</span>
                  <input
                    type="time"
                    value={dailySummaryTime}
                    onChange={(e) => setDailySummaryTime(e.target.value)}
                    className="bg-transparent font-cascadia font-bold text-slate-900 dark:text-white focus:outline-none cursor-pointer"
                  />
                </label>

                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                    notifPermission === "granted"
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                      : notifPermission === "denied" ||
                          notifPermission === "unsupported"
                        ? "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25"
                        : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25"
                  }`}
                >
                  {notifPermission === "granted" ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : (
                    <AlertTriangle className="w-3 h-3" />
                  )}
                  <span>
                    {notifPermission === "granted"
                      ? isEn
                        ? "Allowed"
                        : "Permiso activo"
                      : notifPermission === "denied"
                        ? isEn
                          ? "Blocked"
                          : "Bloqueado"
                        : notifPermission === "unsupported"
                          ? isEn
                            ? "Install PWA first"
                            : "Instalar PWA primero"
                          : isEn
                            ? "Permission pending"
                            : "Permiso pendiente"}
                  </span>
                </span>
              </div>

              <button
                type="button"
                onClick={handleSendTestSummary}
                className="px-3.5 py-2 rounded-xl bg-[#1A1A1A] hover:bg-black text-white dark:bg-white dark:hover:bg-slate-200 dark:text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>
                  {isEn ? "Send test notification" : "Probar notificación"}
                </span>
              </button>
            </div>

            {!standalonePwa && (
              <p className="text-[11px] text-slate-500 dark:text-[#8E8E98] leading-snug">
                {isEn
                  ? "Tip: Install this PWA to your mobile home screen so reminders appear smoothly like native notifications."
                  : "Tip: En Android/iOS, instala la app en tu pantalla de inicio para recibir estos avisos como notificación móvil."}
              </p>
            )}

            {testFeedback && (
              <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                {testFeedback}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
