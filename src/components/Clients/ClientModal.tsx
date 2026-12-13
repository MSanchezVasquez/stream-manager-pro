import React, { useState, useEffect, useRef } from "react";
import { DatePicker } from "../common/DatePicker";
import { createPortal } from "react-dom";
import {
  X,
  Plus,
  Trash2,
  Tv,
  User,
  Key,
  Mail,
  Shield,
  Smartphone,
  AlertTriangle,
  Sparkles,
  AlertCircle,
  Clock,
  CheckCircle2,
  UserX,
  RefreshCw,
  Receipt,
  Link2,
  Layers,
  Unlink2,
} from "lucide-react";
import {
  Client,
  ClientSubscription,
  ComboPackage,
  PaymentMethod,
  PaymentStatus,
} from "../../types";
import {
  useDataStore,
  isSubscriptionFromFreeProfile,
} from "../../store/dataStore";
import { ComboPackagesModal } from "./ComboPackagesModal";
import {
  allocateComboPrice,
  formatComboCatalogSummary,
  groupSubscriptionsByCombo,
} from "../../utils/comboHelpers";
import {
  PAYMENT_METHODS,
  getSubPaymentInfo,
  getTodayISODate,
} from "../../utils/financeHelpers";
import { CircularSpinner } from "../common/LoadingSpinners";
import { PlatformSelect } from "../common/PlatformSelect";
import { CustomSelect } from "../common/CustomSelect";
import {
  getClientAccountHealth,
  addDaysToDateString,
  addPeriodToDateString,
  getDaysDifference,
  getDaysRemaining,
  formatSubscriptionPeriod,
} from "../../utils/platformHelpers";
import { useTranslation } from "../../utils/translations";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";

interface ClientModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialClient?: Client | null;
  onSavedShowTicket?: (savedClient: Client) => void;
  onOpenPortal?: (client: Client) => void;
}

function getTodayFormatted(): string {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

function getFutureDateFormatted(daysAhead: number = 30): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export const ClientModal: React.FC<ClientModalProps> = ({
  isOpen,
  onClose,
  initialClient,
  onSavedShowTicket,
  onOpenPortal,
}) => {
  const { t, resolvedLanguage } = useTranslation();
  const isEn = resolvedLanguage === "en";
  const {
    clients,
    freeProfiles,
    combos,
    saveClient,
    deleteClient,
    saveTransaction,
  } = useDataStore();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState<"active" | "inactive">("active");
  const [subscriptions, setSubscriptions] = useState<ClientSubscription[]>([]);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [duplicateClient, setDuplicateClient] = useState<Client | null>(null);
  const [confirmDuplicateAnyway, setConfirmDuplicateAnyway] = useState(false);
  const [registerCashOnSave, setRegisterCashOnSave] = useState(true);
  const [showComboPicker, setShowComboPicker] = useState(false);
  const [isCombosCatalogOpen, setIsCombosCatalogOpen] = useState(false);

  const initialCutDatesRef = useRef<Record<string, string>>({});
  const [renewalBaseMap, setRenewalBaseMap] = useState<
    Record<string, "today" | "cutDate">
  >({});
  const [periodInputStrings, setPeriodInputStrings] = useState<
    Record<string, string>
  >({});

  // Cliente "activo" del formulario. Empieza siendo initialClient, pero
  // puede cambiar internamente (ej. al elegir "Editar cliente existente"
  // en el aviso de duplicado) sin depender de que el componente padre
  // vuelva a renderizar el modal con un initialClient distinto.
  const [activeClient, setActiveClient] = useState<Client | null | undefined>(
    initialClient,
  );

  // Bloquear el scroll de la página de fondo en todas las pantallas cuando el modal está abierto
  useBodyScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    setActiveClient(initialClient);
  }, [initialClient, isOpen]);

  useEffect(() => {
    setDuplicateClient(null);
    setConfirmDuplicateAnyway(false);
    setPeriodInputStrings({});

    if (activeClient) {
      setName(activeClient.name);
      setPhone(activeClient.phone || "");
      setStatus(activeClient.status);
      setRegisterCashOnSave(false);
      const cuts: Record<string, string> = {};
      const subs = (activeClient.subscriptions || []).map((s) => {
        cuts[s.id] = s.cutDate;
        return {
          ...s,
          paymentStatus: s.paymentStatus || "paid",
          paymentMethod: s.paymentMethod || "yape",
          periodUnit: s.periodUnit || "months",
          periodValue:
            s.periodValue ||
            (s.periodUnit === "days"
              ? s.periodDays || 30
              : s.periodUnit === "years"
                ? 1
                : 1),
          periodDays:
            s.periodDays ||
            (s.hireDate && s.cutDate
              ? getDaysDifference(s.hireDate, s.cutDate)
              : 30),
        };
      });
      initialCutDatesRef.current = cuts;
      setSubscriptions(subs);
    } else {
      setName("");
      setPhone("");
      setStatus("active");
      setRegisterCashOnSave(true);
      initialCutDatesRef.current = {};
      setSubscriptions([
        {
          id: crypto.randomUUID(),
          clientId: "",
          clientName: "",
          serviceName: "" as any,
          hireDate: getTodayFormatted(),
          cutDate: getFutureDateFormatted(30),
          periodUnit: "months",
          periodValue: 1,
          periodDays: 30,
          email: "",
          password: "",
          profileName: "",
          pin: "",
          status: "active",
          price: undefined,
          paymentStatus: "paid",
          paymentMethod: "yape",
        },
      ]);
    }
  }, [activeClient]);

  if (!isOpen) return null;

  const handleAddSubscription = () => {
    setRegisterCashOnSave(true);
    setSubscriptions([
      ...subscriptions,
      {
        id: crypto.randomUUID(),
        clientId: activeClient?.id || "",
        clientName: name || "Cliente",
        serviceName: "" as any,
        hireDate: getTodayFormatted(),
        cutDate: getFutureDateFormatted(30),
        periodUnit: "months",
        periodValue: 1,
        periodDays: 30,
        email: "",
        password: "",
        profileName: "",
        pin: "",
        status: "active",
        price: undefined,
        paymentStatus: "paid",
        paymentMethod: "yape",
      },
    ]);
  };

  const handleApplyCombo = (combo: ComboPackage) => {
    setRegisterCashOnSave(true);
    setShowComboPicker(false);

    const todayStr = getTodayFormatted();
    const newCutDate = addPeriodToDateString(
      todayStr,
      combo.periodValue || 1,
      combo.periodUnit || "months",
    );
    const totalDays = getDaysDifference(todayStr, newCutDate);
    const comboGroupId = `cg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const memberPrices = allocateComboPrice(combo.price, combo.services.length);

    const newSubs: ClientSubscription[] = combo.services.map((serviceName, idx) => ({
      id: crypto.randomUUID(),
      clientId: activeClient?.id || "",
      clientName: name || "Cliente",
      serviceName,
      hireDate: todayStr,
      cutDate: newCutDate,
      periodUnit: combo.periodUnit || "months",
      periodValue: combo.periodValue || 1,
      periodDays: totalDays > 0 ? totalDays : 30,
      email: "",
      password: "",
      profileName: "",
      pin: "",
      status: "active",
      price: memberPrices[idx] ?? 0,
      paymentStatus: "paid",
      amountPaid: memberPrices[idx] ?? 0,
      paymentMethod: "yape",
      comboId: combo.id,
      comboGroupId,
      comboName: combo.name,
      comboTotalPrice: combo.price,
      ...(combo.regularPrice ? { comboRegularPrice: combo.regularPrice } : {}),
    }));

    setSubscriptions((prev) => {
      // Si solo existía una fila vacía inicial sin plataforma ni correo ni precio, reemplazarla
      const isSingleBlankRow =
        prev.length === 1 &&
        !prev[0].serviceName &&
        !prev[0].email &&
        !prev[0].price;
      return isSingleBlankRow ? newSubs : [...prev, ...newSubs];
    });
  };

  const handleGroupUngroupedAsCombo = () => {
    const ungrouped = subscriptions.filter((s) => !s.comboGroupId);
    if (ungrouped.length < 2) return;
    const comboGroupId = `cg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const sumPrices = Number(
      ungrouped.reduce((acc, s) => acc + (Number(s.price) || 0), 0).toFixed(2),
    );
    const defaultName = isEn
      ? `Custom Combo (${ungrouped.length})`
      : `Combo Personalizado (${ungrouped.length})`;
    const ungroupedIds = new Set(ungrouped.map((u) => u.id));

    setSubscriptions((prev) =>
      prev.map((s) =>
        ungroupedIds.has(s.id)
          ? {
              ...s,
              comboGroupId,
              comboName: defaultName,
              comboTotalPrice: sumPrices,
            }
          : s,
      ),
    );
  };

  const handleUpdateComboGroupTotal = (comboGroupId: string, newTotalStr: string) => {
    const parsed = parseFloat(newTotalStr);
    const newTotal = isNaN(parsed) ? 0 : Math.max(0, parsed);
    const members = subscriptions.filter((s) => s.comboGroupId === comboGroupId);
    if (members.length === 0) return;

    const weights = members.map((m) => Number(m.price) || 0);
    const allocated = allocateComboPrice(newTotal, members.length, weights);

    let idx = 0;
    setSubscriptions((prev) =>
      prev.map((s) => {
        if (s.comboGroupId !== comboGroupId) return s;
        const nextPrice = allocated[idx] ?? 0;
        idx += 1;
        return {
          ...s,
          price: nextPrice,
          comboTotalPrice: newTotal,
          ...(s.paymentStatus === "paid" ? { amountPaid: nextPrice } : {}),
        };
      }),
    );
  };

  const handleUpdateComboGroupName = (comboGroupId: string, newName: string) => {
    setSubscriptions((prev) =>
      prev.map((s) =>
        s.comboGroupId === comboGroupId ? { ...s, comboName: newName } : s,
      ),
    );
  };

  const handleUngroupCombo = (comboGroupId: string) => {
    setSubscriptions((prev) =>
      prev.map((s) => {
        if (s.comboGroupId !== comboGroupId) return s;
        const next = { ...s };
        delete next.comboGroupId;
        delete next.comboId;
        delete next.comboName;
        delete next.comboTotalPrice;
        delete next.comboRegularPrice;
        return next;
      }),
    );
  };

  const handleRemoveSubscription = (subId: string) => {
    setSubscriptions((prev) => {
      const target = prev.find((s) => s.id === subId);
      const remaining = prev.filter((s) => s.id !== subId);
      if (!target?.comboGroupId) return remaining;
      const sameGroupRemaining = remaining.filter(
        (s) => s.comboGroupId === target.comboGroupId,
      );
      if (sameGroupRemaining.length <= 1) {
        return remaining.map((s) => {
          if (s.comboGroupId !== target.comboGroupId) return s;
          const next = { ...s };
          delete next.comboGroupId;
          delete next.comboId;
          delete next.comboName;
          delete next.comboTotalPrice;
          delete next.comboRegularPrice;
          return next;
        });
      }
      const nextSum = Number(
        sameGroupRemaining
          .reduce((acc, s) => acc + (Number(s.price) || 0), 0)
          .toFixed(2),
      );
      return remaining.map((s) =>
        s.comboGroupId === target.comboGroupId
          ? { ...s, comboTotalPrice: nextSum }
          : s,
      );
    });
  };

  const handleUpdateSubscription = (
    subId: string,
    field: keyof ClientSubscription,
    value: any,
  ) => {
    setSubscriptions((prev) => {
      const updated = prev.map((s) =>
        s.id === subId ? { ...s, [field]: value } : s,
      );
      if (field !== "price") return updated;
      const target = updated.find((s) => s.id === subId);
      if (!target?.comboGroupId) return updated;
      const groupSum = Number(
        updated
          .filter((s) => s.comboGroupId === target.comboGroupId)
          .reduce((acc, s) => acc + (Number(s.price) || 0), 0)
          .toFixed(2),
      );
      return updated.map((s) =>
        s.comboGroupId === target.comboGroupId
          ? { ...s, comboTotalPrice: groupSum }
          : s,
      );
    });
  };

  const handlePeriodChange = (
    subId: string,
    value: number,
    unit: "days" | "months" | "years",
    forcedBase?: "today" | "cutDate",
  ) => {
    const validVal = Math.max(1, value);
    setPeriodInputStrings((prev) => ({
      ...prev,
      [subId]: String(validVal),
    }));
    setSubscriptions((prev) =>
      prev.map((s) => {
        if (s.id !== subId) return s;

        // Base de cálculo para renovación:
        // NUNCA usamos hireDate (fecha de contratación inicial).
        // Si el corte inicial está activo (> 0 días restantes), se puede extender ese corte o renovar desde hoy.
        // Si el corte inicial ya está vencido (<= 0 días) o no existe, SIEMPRE se renueva a partir de HOY.
        const originalCut = initialCutDatesRef.current[subId] || s.cutDate;
        const isOriginalCutActive = originalCut
          ? getDaysRemaining(originalCut) > 0
          : false;
        const chosenBase =
          forcedBase ||
          renewalBaseMap[subId] ||
          (isOriginalCutActive ? "cutDate" : "today");

        const baseDateStr =
          chosenBase === "cutDate" && originalCut
            ? originalCut
            : getTodayFormatted();

        const newCutDate = addPeriodToDateString(baseDateStr, validVal, unit);
        const totalDays = getDaysDifference(getTodayFormatted(), newCutDate);

        return {
          ...s,
          periodUnit: unit,
          periodValue: validVal,
          periodDays: totalDays > 0 ? totalDays : 30,
          cutDate: newCutDate,
        };
      }),
    );
  };

  const handleHireDateChange = (subId: string, newHireDate: string) => {
    setSubscriptions((prev) =>
      prev.map((s) => {
        if (s.id !== subId) return s;
        // Solo actualizamos la fecha de contratación; NO modificamos la fecha de corte
        return {
          ...s,
          hireDate: newHireDate,
        };
      }),
    );
  };

  const handleCutDateChange = (subId: string, newCutDate: string) => {
    setSubscriptions((prev) =>
      prev.map((s) => {
        if (s.id !== subId) return s;
        const diff = getDaysDifference(getTodayFormatted(), newCutDate);
        return {
          ...s,
          cutDate: newCutDate,
          periodDays: diff > 0 ? diff : 30,
        };
      }),
    );
  };

  // Detecta en vivo si ya existe otro cliente con el mismo nombre, para
  // evitar crear registros duplicados (ej. añadir un servicio nuevo desde
  // "Añadir Cliente" en vez de editar el cliente que ya existía).
  useEffect(() => {
    setConfirmDuplicateAnyway(false);

    if (activeClient || !name.trim()) {
      setDuplicateClient(null);
      return;
    }

    const match = clients.find(
      (c) => c.name.trim().toLowerCase() === name.trim().toLowerCase(),
    );
    setDuplicateClient(match || null);
  }, [name, clients, activeClient]);

  const performSave = (openTicketAfter = false) => {
    const clientId = activeClient?.id || crypto.randomUUID();
    const todayISO = getTodayISODate();

    const updatedSubscriptions = subscriptions.map((s) => {
      const priceNum =
        s.price !== undefined && s.price !== null && !isNaN(Number(s.price))
          ? Number(s.price)
          : 0;
      const pStatus: PaymentStatus = s.paymentStatus || "paid";
      const pMethod: PaymentMethod = s.paymentMethod || "yape";
      const amountPaid =
        pStatus === "paid"
          ? priceNum
          : pStatus === "pending"
            ? 0
            : Math.max(0, Number(s.amountPaid) || 0);

      return {
        ...s,
        clientId,
        clientName: name,
        periodUnit: s.periodUnit || "months",
        periodValue:
          s.periodValue ||
          (s.periodUnit === "days"
            ? s.periodDays || 30
            : s.periodUnit === "years"
              ? 1
              : 1),
        periodDays:
          s.periodDays ||
          (s.hireDate && s.cutDate
            ? getDaysDifference(s.hireDate, s.cutDate)
            : 30),
        price: priceNum,
        paymentStatus: pStatus,
        amountPaid,
        paymentMethod: pMethod,
        ...(amountPaid > 0 ? { lastPaidAt: s.lastPaidAt || todayISO } : {}),
      };
    });

    const clientToSave: Client = {
      id: clientId,
      name,
      phone,
      status,
      createdAt: activeClient?.createdAt || new Date().toISOString(),
      subscriptions: updatedSubscriptions,
    };

    onClose();
    if (openTicketAfter && onSavedShowTicket && updatedSubscriptions.length > 0) {
      onSavedShowTicket(clientToSave);
    }

    saveClient(clientToSave).then((success) => {
      if (!success) {
        alert(
          "No se pudo guardar el cliente. Verifica tu conexión e inténtalo de nuevo.",
        );
        return;
      }

      if (registerCashOnSave) {
        const previousSubs = activeClient?.subscriptions || [];
        updatedSubscriptions.forEach((savedSub) => {
          const prevSub = previousSubs.find((ps) => ps.id === savedSub.id);
          const prevPaid = prevSub ? getSubPaymentInfo(prevSub).amountPaid : 0;
          const newPaid = getSubPaymentInfo(savedSub).amountPaid;
          const delta = prevSub
            ? Math.max(0, Number((newPaid - prevPaid).toFixed(2)))
            : newPaid;

          if (delta > 0) {
            saveTransaction({
              id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              type: "income",
              category: prevSub ? "debt_collection" : "client_payment",
              amount: delta,
              date: todayISO,
              createdAt: new Date().toISOString(),
              paymentMethod: savedSub.paymentMethod || "yape",
              description: `${savedSub.serviceName} — ${name}`,
              clientId,
              clientName: name,
              subscriptionId: savedSub.id,
              serviceName: savedSub.serviceName,
            }).catch((err) =>
              console.error("Error logging client cash transaction:", err),
            );
          }
        });
      }
    });
  };

  const validateBeforeSave = (): boolean => {
    if (!name.trim()) {
      alert("Por favor ingrese el nombre del cliente");
      return false;
    }
    const hasEmptyPlatform = subscriptions.some(
      (s) => !s.serviceName || s.serviceName.trim() === "",
    );
    if (hasEmptyPlatform) {
      alert("Por favor selecciona una plataforma de streaming para cada servicio contratado.");
      return false;
    }
    if (duplicateClient && !confirmDuplicateAnyway) {
      return false;
    }
    return true;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateBeforeSave()) return;
    performSave(false);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/15 dark:bg-black/35 backdrop-brightness-[0.75] transition-all duration-300 animate-fade-in"
        onClick={onClose}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.preventDefault()}
      />

      <div className="fixed inset-0 z-10 flex pointer-events-none items-end sm:items-stretch sm:justify-end sm:pl-10">
        <div className="pointer-events-auto w-full sm:w-screen sm:max-w-xl bg-white dark:bg-[#141418] rounded-t-3xl sm:rounded-none border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-[#25252D] shadow-2xl flex flex-col max-h-[82vh] sm:max-h-full sm:h-full client-drawer-motion overflow-hidden">
          {/* Mobile Drag Indicator Handle (only on mobile screens like Samsung A55) */}
          <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0 bg-slate-50/80 dark:bg-[#101014]/80">
            <div className="w-12 h-1.5 rounded-full bg-slate-300 dark:bg-[#2D2D35]" />
          </div>

          {/* Header */}
          <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-slate-200 dark:border-[#25252D] flex items-center justify-between bg-slate-50/80 dark:bg-[#101014]/80 backdrop-blur-md shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-indigo-600/10 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-lg text-slate-900 dark:text-[#E4E4E7]">
                    {activeClient
                      ? t("clientModal.editTitle")
                      : t("clientModal.newTitle")}
                  </h3>
                  {activeClient &&
                    (() => {
                      const health = getClientAccountHealth(
                        activeClient,
                        resolvedLanguage,
                      );
                      return (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${health.badgeClass} select-none shadow-xs`}
                          title={health.tooltip}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${health.dotClass} shrink-0`}
                          />
                          {health.level === "expired" && (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-600 dark:text-red-400" />
                          )}
                          {(health.level === "near_expiration" ||
                            health.level === "expiring_today") && (
                            <Clock className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                          )}
                          {health.level === "healthy" && (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          )}
                          <span>{health.label}</span>
                        </span>
                      );
                    })()}
                </div>
                <p className="text-xs text-slate-500 dark:text-[#94949E]">
                  {activeClient
                    ? `${t("clientModal.editTitle")}: ${activeClient.name}`
                    : t("clientModal.newTitle")}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {activeClient && (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="p-2 rounded-xl text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                  title={
                    activeClient.status === "active"
                      ? t("clients.cardDeactivateTooltip")
                      : t("clients.cardDeleteTooltip")
                  }
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-[#1F1F26] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Form Content */}
          <form
            onSubmit={handleSubmit}
            className="flex-1 flex flex-col min-h-0"
          >
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-12 sm:pb-16 space-y-4 sm:space-y-6 scrollbar-none [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              {/* General info */}
              <div className="space-y-4 p-4 rounded-2xl bg-slate-50 dark:bg-[#181820] border border-slate-200 dark:border-[#25252D]">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#94949E]">
                  {t("clientModal.personalInfo")}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#C4C4CE] mb-1">
                      {t("clientModal.name")}
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={t("clientModal.namePlaceholder")}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-[#E4E4E7] text-xs outline-none focus:outline-none focus:border-indigo-500 focus:ring-0 transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#C4C4CE] mb-1">
                      {t("clientModal.phone")}
                    </label>
                    <div className="relative">
                      <Smartphone className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#94949E]" />
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder={t("clientModal.phonePlaceholder")}
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-[#E4E4E7] text-xs outline-none focus:outline-none focus:border-indigo-500 focus:ring-0 transition-colors"
                      />
                    </div>
                  </div>
                </div>

                {duplicateClient && (
                  <div className="p-3 rounded-xl border border-amber-400/40 bg-amber-500/10 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0 space-y-2">
                      {confirmDuplicateAnyway ? (
                        <p className="text-xs text-amber-800 dark:text-amber-300">
                          {resolvedLanguage === "en"
                            ? `Ok, a new client will be created even if the name matches ${duplicateClient.name}.`
                            : `Ok, se creará un cliente nuevo aunque el nombre se repita con ${duplicateClient.name}.`}
                        </p>
                      ) : (
                        <>
                          <p className="text-xs text-amber-800 dark:text-amber-300">
                            {t("clientModal.duplicateMsg")}{" "}
                            <span className="font-bold">
                              {duplicateClient.name}
                            </span>
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setActiveClient(duplicateClient)}
                              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-semibold transition-colors"
                            >
                              {t("clientModal.editExisting")}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDuplicateAnyway(true)}
                              className="px-2.5 py-1 rounded-lg bg-transparent border border-amber-400/50 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 text-[11px] font-semibold transition-colors"
                            >
                              {t("clientModal.continueCreating")}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#C4C4CE] mb-1">
                    {t("clientModal.status")}
                  </label>
                  <CustomSelect<"active" | "inactive">
                    value={status}
                    onChange={(val) => setStatus(val)}
                    options={[
                      {
                        value: "active",
                        label: t("clientModal.active"),
                        dotColor: "bg-emerald-500",
                        icon: (
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                        ),
                      },
                      {
                        value: "inactive",
                        label: t("clientModal.inactive"),
                        dotColor: "bg-rose-500",
                        icon: (
                          <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                        ),
                      },
                    ]}
                  />
                </div>
              </div>

              {/* Subscriptions List */}
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Tv className="w-4 h-4 text-purple-500" />
                    {t("clientModal.services")} ({subscriptions.length})
                  </h4>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {subscriptions.filter((s) => !s.comboGroupId).length >= 2 && (
                      <button
                        type="button"
                        onClick={handleGroupUngroupedAsCombo}
                        className="px-2.5 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                        title={
                          isEn
                            ? "Group standalone services into a single combo"
                            : "Agrupar los servicios sueltos en un combo"
                        }
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>{isEn ? "Group as combo" : "Agrupar combo"}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowComboPicker((v) => !v)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        showComboPicker
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-indigo-500/10 hover:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/25"
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>{isEn ? "Add Combo" : "Agregar Combo"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleAddSubscription}
                      className="px-3 py-1.5 rounded-xl bg-slate-900/5 hover:bg-slate-900/10 dark:bg-white/10 dark:hover:bg-white/15 text-slate-900 dark:text-white border border-slate-300/80 dark:border-white/15 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t("clientModal.addService")}</span>
                    </button>
                  </div>
                </div>

                {/* Quick Combo Picker Drawer */}
                {showComboPicker && (
                  <div className="p-3.5 rounded-xl border border-indigo-500/30 bg-indigo-500/5 dark:bg-indigo-500/10 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5" />
                        <span>
                          {isEn
                            ? "Select a combo package to apply"
                            : "Selecciona un combo para aplicar al cliente"}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsCombosCatalogOpen(true)}
                        className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        {isEn ? "Manage packages" : "Gestionar paquetes"}
                      </button>
                    </div>

                    {combos.length === 0 ? (
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-[#141418] p-3 rounded-lg border border-slate-200 dark:border-[#25252D]">
                        <span>
                          {isEn
                            ? "You haven't created any reusable combo packages yet."
                            : "Aún no tienes paquetes reutilizables creados."}
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsCombosCatalogOpen(true)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                        >
                          {isEn ? "Create first combo" : "Crear paquete"}
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {combos.map((combo) => (
                          <button
                            key={combo.id}
                            type="button"
                            onClick={() => handleApplyCombo(combo)}
                            className="p-2.5 rounded-xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#2A2A35] hover:border-indigo-500 text-left transition-all cursor-pointer"
                          >
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {combo.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-[#94949E] font-cascadia mt-0.5 truncate">
                              {formatComboCatalogSummary(combo, isEn)}
                            </p>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Combo Group Summaries inside Editor */}
                {groupSubscriptionsByCombo(subscriptions)
                  .filter((g) => g.kind === "combo")
                  .map((group) => {
                    if (group.kind !== "combo") return null;
                    return (
                      <div
                        key={`editor-group-${group.comboGroupId}`}
                        className="p-3 rounded-xl border border-indigo-500/25 bg-indigo-500/[0.04] dark:bg-indigo-500/[0.07] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <Layers className="w-4 h-4 text-indigo-500 shrink-0" />
                            <input
                              type="text"
                              value={group.comboName}
                              onChange={(e) =>
                                handleUpdateComboGroupName(
                                  group.comboGroupId,
                                  e.target.value,
                                )
                              }
                              className="bg-transparent border-b border-transparent focus:border-indigo-500 text-xs font-bold text-slate-900 dark:text-white outline-none min-w-0 flex-1"
                              placeholder="Nombre del combo"
                            />
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                              {group.subs.length} {isEn ? "services" : "servicios"}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="flex items-center gap-1 text-xs">
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {isEn ? "Total S/" : "Total S/"}
                              </span>
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                value={group.comboTotalPrice || ""}
                                onChange={(e) =>
                                  handleUpdateComboGroupTotal(
                                    group.comboGroupId,
                                    e.target.value,
                                  )
                                }
                                onFocus={(e) => e.target.select()}
                                className="w-20 px-2 py-1 rounded-lg border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-right font-cascadia font-bold text-xs text-emerald-600 dark:text-emerald-400 outline-none focus:border-indigo-500"
                              />
                            </div>

                            <button
                              type="button"
                              onClick={() => handleUngroupCombo(group.comboGroupId)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-500/10 transition-colors cursor-pointer"
                              title={
                                isEn ? "Ungroup combo services" : "Desagrupar combo"
                              }
                            >
                              <Unlink2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                <div className="space-y-4">
                  {subscriptions.map((sub, index) => (
                    <div
                      key={sub.id}
                      className={`p-4 rounded-2xl border bg-slate-50/70 dark:bg-[#181820] space-y-3 relative ${
                        sub.comboGroupId
                          ? "border-indigo-500/30 dark:border-indigo-500/30"
                          : "border-slate-200 dark:border-[#25252D]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {t("clientModal.serviceNumber")}{index + 1}
                          </span>
                          {sub.comboGroupId && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
                              <Layers className="w-2.5 h-2.5" />
                              <span>{sub.comboName || "Combo"}</span>
                            </span>
                          )}
                          {isSubscriptionFromFreeProfile(sub, freeProfiles) && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20"
                              title={t("clientModal.freeProfileNotice")}
                            >
                              <Sparkles className="w-2.5 h-2.5 text-amber-500" />
                              <span>{t("clientModal.freeProfileTag")}</span>
                            </span>
                          )}
                        </div>
                        {subscriptions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSubscription(sub.id)}
                            className="text-red-500 hover:text-red-600 p-1.5 rounded-lg hover:bg-red-500/10 transition-colors"
                            title={t("clientModal.removeService")}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1">
                            {t("clientModal.platform")}
                          </label>
                          <PlatformSelect
                            value={sub.serviceName}
                            onChange={(platform) =>
                              handleUpdateSubscription(
                                sub.id,
                                "serviceName",
                                platform,
                              )
                            }
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1">
                            {t("clientModal.subPrice")}
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={
                              sub.price === undefined || sub.price === null
                                ? ""
                                : sub.price
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              handleUpdateSubscription(
                                sub.id,
                                "price",
                                val === "" ? undefined : parseFloat(val),
                              );
                            }}
                            onFocus={(e) => e.target.select()}
                            placeholder="0.00"
                            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-[#E4E4E7] text-xs font-cascadia focus:border-indigo-500 outline-none transition-colors shadow-sm"
                          />
                        </div>

                        {/* Subscription Period: Días / Meses / Años Selector */}
                        <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-100/80 dark:bg-[#121217] border border-slate-200/80 dark:border-[#25252E] space-y-2.5">
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <label className="text-[11px] font-semibold text-slate-700 dark:text-[#E4E4E7] flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-indigo-500" />
                              <span>{t("clientModal.period")}</span>
                            </label>

                            {/* Segmented Control: Días | Meses | Años */}
                            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200 dark:bg-[#1B1B22] border border-slate-300/70 dark:border-[#2A2A35]">
                              {(
                                [
                                  { id: "days", label: t("clientModal.periodDays") },
                                  { id: "months", label: t("clientModal.periodMonths") },
                                  { id: "years", label: t("clientModal.periodYears") },
                                ] as const
                              ).map((tab) => {
                                const currentUnit = sub.periodUnit || "months";
                                const isActive = currentUnit === tab.id;
                                return (
                                  <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => {
                                      const defaultVal =
                                        tab.id === "days"
                                          ? 30
                                          : 1;
                                      handlePeriodChange(
                                        sub.id,
                                        defaultVal,
                                        tab.id,
                                      );
                                    }}
                                    className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                                      isActive
                                        ? "bg-[#1A1A1A] text-white dark:bg-white dark:text-slate-950 shadow-xs font-bold"
                                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                    }`}
                                  >
                                    {tab.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                            <div className="relative w-32 shrink-0">
                              <input
                                type="number"
                                min="1"
                                value={
                                  periodInputStrings[sub.id] !== undefined
                                    ? periodInputStrings[sub.id]
                                    : String(
                                        sub.periodValue ||
                                          (sub.periodUnit === "days"
                                            ? sub.periodDays || 30
                                            : 1),
                                      )
                                }
                                onChange={(e) => {
                                  const rawVal = e.target.value;
                                  setPeriodInputStrings((prev) => ({
                                    ...prev,
                                    [sub.id]: rawVal,
                                  }));
                                  if (rawVal === "") return;
                                  const val = parseInt(rawVal, 10);
                                  if (!isNaN(val) && val > 0) {
                                    handlePeriodChange(
                                      sub.id,
                                      val,
                                      sub.periodUnit || "months",
                                    );
                                  }
                                }}
                                onBlur={() => {
                                  const rawVal = periodInputStrings[sub.id];
                                  if (rawVal !== undefined) {
                                    const val = parseInt(rawVal, 10);
                                    const fallback =
                                      !isNaN(val) && val > 0
                                        ? val
                                        : sub.periodUnit === "days"
                                          ? 30
                                          : 1;
                                    setPeriodInputStrings((prev) => ({
                                      ...prev,
                                      [sub.id]: String(fallback),
                                    }));
                                    handlePeriodChange(
                                      sub.id,
                                      fallback,
                                      sub.periodUnit || "months",
                                    );
                                  }
                                }}
                                onFocus={(e) => e.target.select()}
                                className="w-full pl-3 pr-14 py-1.5 rounded-lg border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-[#E4E4E7] text-xs font-cascadia font-bold focus:border-indigo-500 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 select-none">
                                {sub.periodUnit === "days"
                                  ? resolvedLanguage === "en"
                                    ? sub.periodValue === 1 ? "day" : "days"
                                    : sub.periodValue === 1 ? "día" : "días"
                                  : sub.periodUnit === "years"
                                    ? resolvedLanguage === "en"
                                      ? sub.periodValue === 1 ? "year" : "years"
                                      : sub.periodValue === 1 ? "año" : "años"
                                    : resolvedLanguage === "en"
                                      ? sub.periodValue === 1 ? "month" : "months"
                                      : sub.periodValue === 1 ? "mes" : "meses"}
                              </span>
                            </div>

                            {/* Dynamic quick presets */}
                            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 no-scrollbar flex-1">
                              {(sub.periodUnit === "days"
                                ? [7, 15, 30, 60, 90]
                                : sub.periodUnit === "years"
                                  ? [1, 2, 3]
                                  : [1, 2, 3, 6, 12]
                              ).map((preset) => {
                                const currentVal =
                                  sub.periodValue ||
                                  (sub.periodUnit === "days" ? 30 : 1);
                                const isSelected = currentVal === preset;
                                const isEn = resolvedLanguage === "en";
                                const label =
                                  sub.periodUnit === "days"
                                    ? `${preset}d`
                                    : sub.periodUnit === "years"
                                      ? `${preset} ${isEn ? (preset === 1 ? "yr" : "yrs") : (preset === 1 ? "año" : "años")}`
                                      : `${preset} ${isEn ? (preset === 1 ? "mo" : "mos") : (preset === 1 ? "mes" : "meses")}`;
                                return (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() =>
                                      handlePeriodChange(
                                        sub.id,
                                        preset,
                                        sub.periodUnit || "months",
                                      )
                                    }
                                    className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold transition-all shrink-0 cursor-pointer ${
                                      isSelected
                                        ? "bg-[#1A1A1A] text-white dark:bg-white dark:text-slate-950 shadow-xs font-bold"
                                        : "bg-white dark:bg-[#0F0F12] border border-slate-200 dark:border-[#2D2D33] text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-500"
                                    }`}
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>

                            <span className="text-[11px] font-bold font-cascadia text-slate-900 dark:text-white whitespace-nowrap hidden sm:inline ml-auto">
                              {formatSubscriptionPeriod(
                                sub.periodUnit || "months",
                                sub.periodValue ||
                                  (sub.periodUnit === "days" ? 30 : 1),
                                sub.periodDays,
                                resolvedLanguage,
                              )}
                            </span>
                          </div>

                          {/* Base information for renewal */}
                          {(() => {
                            const originalCut =
                              initialCutDatesRef.current[sub.id] || sub.cutDate;
                            const isOriginalCutActive = originalCut
                              ? getDaysRemaining(originalCut) > 0
                              : false;
                            const currentBase =
                              renewalBaseMap[sub.id] ||
                              (isOriginalCutActive ? "cutDate" : "today");

                            if (originalCut) {
                              return (
                                <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-200/60 dark:border-[#25252E] flex-wrap gap-2">
                                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                                    <RefreshCw className="w-3 h-3 text-indigo-500" />
                                    {t("clientModal.renewFrom")}
                                  </span>
                                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#2D2D33] p-0.5 bg-white dark:bg-[#0F0F12]">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenewalBaseMap((prev) => ({
                                          ...prev,
                                          [sub.id]: "cutDate",
                                        }));
                                        handlePeriodChange(
                                          sub.id,
                                          sub.periodValue ||
                                            (sub.periodUnit === "days"
                                              ? 30
                                              : 1),
                                          sub.periodUnit || "months",
                                          "cutDate",
                                        );
                                      }}
                                      className={`px-2.5 py-0.5 rounded text-[10px] font-semibold transition-all cursor-pointer ${
                                        currentBase === "cutDate"
                                          ? "bg-[#1A1A1A] text-white dark:bg-white dark:text-slate-950 font-bold shadow-xs"
                                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                      }`}
                                    >
                                      {t("clientModal.currentCut")} ({originalCut})
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenewalBaseMap((prev) => ({
                                          ...prev,
                                          [sub.id]: "today",
                                        }));
                                        handlePeriodChange(
                                          sub.id,
                                          sub.periodValue ||
                                            (sub.periodUnit === "days"
                                              ? 30
                                              : 1),
                                          sub.periodUnit || "months",
                                          "today",
                                        );
                                      }}
                                      className={`px-2.5 py-0.5 rounded text-[10px] font-semibold transition-all cursor-pointer ${
                                        currentBase === "today"
                                          ? "bg-[#1A1A1A] text-white dark:bg-white dark:text-slate-950 font-bold shadow-xs"
                                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                      }`}
                                    >
                                      {t("clientModal.today")} ({getTodayFormatted()})
                                    </button>
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-200/60 dark:border-[#25252E] flex-wrap gap-2 text-emerald-600 dark:text-emerald-400">
                                <span className="flex items-center gap-1.5 font-medium">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                                  {t("clientModal.calculatedFromToday", { date: getTodayFormatted() })}
                                </span>
                              </div>
                            );
                          })()}
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1">
                            {t("clientModal.hireDate")}
                          </label>
                          <DatePicker
                            value={sub.hireDate}
                            onChange={(v) => handleHireDateChange(sub.id, v)}
                            placeholder="DD/MM/YYYY"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#94949E]">
                              {t("clientModal.cutDate")}
                            </label>
                            <span className="text-[10px] font-medium text-indigo-500 font-cascadia">
                              {(() => {
                                const days = getDaysRemaining(sub.cutDate);
                                if (days === 999) return "";
                                if (days < 0)
                                  return resolvedLanguage === "en"
                                    ? `Expired (${Math.abs(days)}d)`
                                    : `Vencido (${Math.abs(days)}d)`;
                                if (days === 0) return t("clients.expiresToday");
                                return `${days} ${t("clients.daysRemaining")}`;
                              })()}
                            </span>
                          </div>
                          <DatePicker
                            value={sub.cutDate}
                            onChange={(v) => handleCutDateChange(sub.id, v)}
                            placeholder="DD/MM/YYYY"
                            valueClassName="font-semibold text-amber-600 dark:text-amber-400"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-[#2D2D35]">
                        <div>
                          <label className=" text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1 flex items-center gap-1">
                            <Mail className="w-3 h-3 text-[#94949E]" />
                            {t("clientModal.emailUser")}
                          </label>
                          <input
                            type="email"
                            value={sub.email || ""}
                            onChange={(e) =>
                              handleUpdateSubscription(
                                sub.id,
                                "email",
                                e.target.value,
                              )
                            }
                            placeholder={t("clientModal.emailPlaceholder")}
                            className="w-full p-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-[#E4E4E7] text-xs font-mono outline-none focus:outline-none focus:border-indigo-500 focus:ring-0 transition-colors"
                          />
                        </div>

                        <div>
                          <label className=" text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1 flex items-center gap-1">
                            <Key className="w-3 h-3 text-[#94949E]" />
                            {t("clientModal.password")}
                          </label>
                          <input
                            type="text"
                            value={sub.password || ""}
                            onChange={(e) =>
                              handleUpdateSubscription(
                                sub.id,
                                "password",
                                e.target.value,
                              )
                            }
                            placeholder={t("clientModal.passPlaceholder")}
                            className="w-full p-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-[#E4E4E7] text-xs font-mono outline-none focus:outline-none focus:border-indigo-500 focus:ring-0 transition-colors"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1">
                            {t("clientModal.profile")}
                          </label>
                          <input
                            type="text"
                            value={sub.profileName || ""}
                            onChange={(e) =>
                              handleUpdateSubscription(
                                sub.id,
                                "profileName",
                                e.target.value,
                              )
                            }
                            placeholder={t("clientModal.profilePlaceholder")}
                            className="w-full p-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-[#E4E4E7] text-xs outline-none focus:outline-none focus:border-indigo-500 focus:ring-0 transition-colors"
                          />
                        </div>

                        <div>
                          <label className=" text-[11px] font-semibold text-slate-600 dark:text-[#94949E] mb-1 flex items-center gap-1">
                            <Shield className="w-3 h-3 text-[#94949E]" />
                            {t("clientModal.pin")}
                          </label>
                          <input
                            type="text"
                            value={sub.pin || ""}
                            onChange={(e) =>
                              handleUpdateSubscription(
                                sub.id,
                                "pin",
                                e.target.value,
                              )
                            }
                            placeholder={t("clientModal.pinPlaceholder")}
                            className="w-full p-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-[#E4E4E7] text-xs font-mono outline-none focus:outline-none focus:border-indigo-500 focus:ring-0 transition-colors"
                          />
                        </div>
                      </div>

                      {/* Estado de Pago y Método */}
                      <div className="pt-2.5 border-t border-slate-200 dark:border-[#2D2D35] space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-[#94949E]">
                            {resolvedLanguage === "en"
                              ? "Payment Status"
                              : "Estado de Cobro"}
                          </span>

                          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-[#121217] border border-slate-300/60 dark:border-[#2A2A35]">
                            {(
                              [
                                {
                                  id: "paid",
                                  es: "Pagado",
                                  en: "Paid",
                                },
                                {
                                  id: "pending",
                                  es: "Por cobrar",
                                  en: "Unpaid",
                                },
                                {
                                  id: "partial",
                                  es: "Abono",
                                  en: "Partial",
                                },
                              ] as const
                            ).map((st) => {
                              const currentSt = sub.paymentStatus || "paid";
                              const isActive = currentSt === st.id;
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  onClick={() => {
                                    handleUpdateSubscription(
                                      sub.id,
                                      "paymentStatus",
                                      st.id,
                                    );
                                    if (st.id === "paid" || st.id === "partial") {
                                      setRegisterCashOnSave(true);
                                    }
                                  }}
                                  className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                                    isActive
                                      ? st.id === "pending"
                                        ? "bg-rose-600 text-white shadow-xs"
                                        : st.id === "partial"
                                          ? "bg-amber-500 text-white shadow-xs"
                                          : "bg-emerald-600 text-white shadow-xs"
                                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                  }`}
                                >
                                  {resolvedLanguage === "en" ? st.en : st.es}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {(sub.paymentStatus || "paid") !== "pending" && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500 dark:text-[#94949E] mb-1">
                                {resolvedLanguage === "en"
                                  ? "Payment Method"
                                  : "Método de pago"}
                              </label>
                              <select
                                value={sub.paymentMethod || "yape"}
                                onChange={(e) =>
                                  handleUpdateSubscription(
                                    sub.id,
                                    "paymentMethod",
                                    e.target.value as PaymentMethod,
                                  )
                                }
                                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-[#E4E4E7] text-xs font-semibold focus:outline-none focus:border-indigo-500 cursor-pointer"
                              >
                                {PAYMENT_METHODS.map((pm) => (
                                  <option key={pm.id} value={pm.id}>
                                    {resolvedLanguage === "en"
                                      ? pm.labelEn
                                      : pm.labelEs}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {sub.paymentStatus === "partial" && (
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-[#94949E] mb-1">
                                  {resolvedLanguage === "en"
                                    ? "Paid Amount (S/)"
                                    : "Monto abonado (S/)"}
                                </label>
                                <input
                                  type="number"
                                  step="0.1"
                                  min="0"
                                  value={sub.amountPaid ?? ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    handleUpdateSubscription(
                                      sub.id,
                                      "amountPaid",
                                      val === "" ? 0 : parseFloat(val),
                                    );
                                  }}
                                  placeholder="0.00"
                                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-[#E4E4E7] text-xs font-cascadia font-bold focus:outline-none focus:border-amber-500"
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Toggle registrar cobros en Caja Histórica */}
                <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-emerald-500/5 border border-emerald-500/20 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={registerCashOnSave}
                    onChange={(e) => setRegisterCashOnSave(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-0"
                  />
                  <span>
                    {resolvedLanguage === "en"
                      ? "Log paid amounts in Historical Cash Ledger"
                      : "Registrar los montos cobrados en Caja Histórica"}
                  </span>
                </label>
              </div>
            </div>

            {/* Sticky Actions Footer */}
            <div className="px-4 py-3 sm:px-6 sm:py-4 bg-slate-50 dark:bg-[#101014] border-t border-slate-200 dark:border-[#25252D] flex flex-wrap items-center justify-end gap-2 sm:gap-2.5 shrink-0">
              {activeClient && onOpenPortal && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenPortal(activeClient);
                  }}
                  className="mr-auto px-3 py-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Enlace público de consulta para este cliente"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Enlace cliente</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] text-slate-600 dark:text-slate-300 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-[#1F1F26] transition-colors cursor-pointer"
              >
                {t("clientModal.cancel")}
              </button>

              {onSavedShowTicket && subscriptions.length > 0 && (
                <button
                  type="button"
                  disabled={
                    isSaving || (!!duplicateClient && !confirmDuplicateAnyway)
                  }
                  onClick={() => {
                    if (!validateBeforeSave()) return;
                    performSave(true);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-bold transition-all flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                  title={
                    resolvedLanguage === "en"
                      ? "Save and generate delivery ticket"
                      : "Guardar y generar comprobante / ticket"
                  }
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>
                    {resolvedLanguage === "en" ? "Save & Ticket" : "Guardar y Ticket"}
                  </span>
                </button>
              )}

              <button
                type="submit"
                disabled={
                  isSaving || (!!duplicateClient && !confirmDuplicateAnyway)
                }
                title={
                  duplicateClient && !confirmDuplicateAnyway
                    ? resolvedLanguage === "en"
                      ? "Resolve duplicate client notice to continue"
                      : "Resuelve el aviso de cliente duplicado para continuar"
                    : undefined
                }
                className="px-5 py-2 rounded-xl bg-[#1A1A1A] hover:bg-black active:bg-black text-white dark:bg-white dark:hover:bg-slate-200 dark:active:bg-slate-300 dark:text-slate-950 text-xs font-bold shadow-md shadow-black/20 dark:shadow-white/10 transition-all flex items-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {isSaving && (
                  <CircularSpinner size={16} className="text-white dark:text-slate-950" />
                )}
                {activeClient
                  ? t("clientModal.saveChanges")
                  : t("clientModal.createClient")}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Delete / Deactivate Confirmation Overlay */}
      {showDeleteConfirm && activeClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/20 dark:bg-black/40 backdrop-brightness-[0.75] transition-all duration-300 animate-fade-in"
            onClick={() => !isDeleting && setShowDeleteConfirm(false)}
          />
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] shadow-2xl p-6 relative z-10 animate-scale-in">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center mb-4 mx-auto ${
                activeClient.status === "active"
                  ? "bg-amber-500/10 text-amber-500"
                  : "bg-red-500/10 text-red-500"
              }`}
            >
              {activeClient.status === "active" ? (
                <UserX className="w-6 h-6" />
              ) : (
                <Trash2 className="w-6 h-6" />
              )}
            </div>
            <h3 className="text-lg font-bold text-center text-slate-900 dark:text-[#E4E4E7] mb-2 font-space">
              {activeClient.status === "active"
                ? t("deleteModal.deactivateTitle")
                : t("deleteModal.deleteTitle")}
            </h3>
            <p className="text-sm text-center text-slate-500 dark:text-[#94949E] mb-4 leading-relaxed">
              {activeClient.status === "active"
                ? t("deleteModal.deactivateDesc", { name: activeClient.name })
                : t("deleteModal.deleteDesc", { name: activeClient.name })}
            </p>

            {activeClient.status !== "active" &&
              activeClient.subscriptions.some((sub) =>
                isSubscriptionFromFreeProfile(sub, freeProfiles),
              ) && (
                <div className="mb-5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5 text-left">
                  <Sparkles className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block text-amber-700 dark:text-amber-300 mb-0.5">
                      {t("deleteModal.inventoryRestoreTitle")}
                    </span>
                    <span>
                      {t("deleteModal.inventoryRestoreDesc")}
                    </span>
                  </div>
                </div>
              )}
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D35] text-slate-700 dark:text-slate-300 font-semibold text-xs hover:bg-slate-100 dark:hover:bg-[#1F1F26] transition-colors cursor-pointer"
              >
                {t("deleteModal.cancel")}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setShowDeleteConfirm(false);
                  onClose();

                  const action =
                    activeClient.status === "active"
                      ? saveClient({ ...activeClient, status: "inactive" })
                      : deleteClient(activeClient.id);

                  action.then((success) => {
                    if (!success) {
                      console.error("Action could not be completed.");
                    }
                  });
                }}
                className={`flex-1 py-2.5 rounded-xl text-white font-semibold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  activeClient.status === "active"
                    ? "bg-amber-600 hover:bg-amber-500 shadow-amber-600/20"
                    : "bg-red-600 hover:bg-red-500 shadow-red-600/20"
                }`}
              >
                {isDeleting && (
                  <CircularSpinner size={16} className="text-white" />
                )}
                {activeClient.status === "active"
                  ? t("deleteModal.moveToInactive")
                  : t("deleteModal.delete")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Combo Catalog Manager & Quick Selector */}
      <ComboPackagesModal
        isOpen={isCombosCatalogOpen}
        onClose={() => setIsCombosCatalogOpen(false)}
        onApplyCombo={handleApplyCombo}
      />
    </div>,
    document.body,
  );
};
