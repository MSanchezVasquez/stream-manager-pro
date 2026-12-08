import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  MessageSquare,
  ExternalLink,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  SkipForward,
  AlertTriangle,
  CheckCircle2,
  User,
} from "lucide-react";
import { Client, ClientSubscription } from "../../types";
import { useTranslation } from "../../utils/translations";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";
import {
  useMessageTemplateStore,
  TemplateType,
} from "../../store/messageTemplateStore";
import {
  formatCutDateStatus,
  getDaysRemaining,
  getPlatformDisplayName,
} from "../../utils/platformHelpers";

export interface WhatsAppQueueItem {
  id: string;
  client: Client;
  sub: ClientSubscription;
}

interface WhatsAppQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: WhatsAppQueueItem[];
  onMarkNotified: (client: Client, sub: ClientSubscription) => void;
}

export const WhatsAppQueueModal: React.FC<WhatsAppQueueModalProps> = ({
  isOpen,
  onClose,
  items,
  onMarkNotified,
}) => {
  useBodyScrollLock(isOpen);
  const { resolvedLanguage } = useTranslation();
  const isEn = resolvedLanguage === "en";
  const { formatMessage } = useMessageTemplateStore();

  const [queueSnapshot, setQueueSnapshot] = useState<WhatsAppQueueItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [completedIds, setCompletedIds] = useState<Record<string, boolean>>({});
  const [selectedType, setSelectedType] = useState<TemplateType>("reminder");
  const [messageText, setMessageText] = useState("");
  const [copied, setCopied] = useState(false);
  const [isFinished, setIsFinished] = useState(false);

  // Congelar la cola al abrir para que marcar "Avisado hoy" no desplace los índices en medio del envío
  useEffect(() => {
    if (isOpen) {
      setQueueSnapshot(items);
      setCurrentIndex(0);
      setCompletedIds({});
      setIsFinished(false);
    }
  }, [isOpen]);

  const currentItem = queueSnapshot[currentIndex];

  useEffect(() => {
    if (!currentItem) return;
    const days = currentItem.sub.cutDate
      ? getDaysRemaining(currentItem.sub.cutDate)
      : 0;
    setSelectedType(days < 0 ? "expired" : "reminder");
  }, [currentItem?.id]);

  const generatedMessage = useMemo(() => {
    if (!currentItem) return "";
    return formatMessage(selectedType, {
      clientName: currentItem.client.name,
      serviceName:
        getPlatformDisplayName(currentItem.sub.serviceName) ||
        currentItem.sub.serviceName,
      cutDate: currentItem.sub.cutDate,
      email: currentItem.sub.email,
      password: currentItem.sub.password,
      profileName: currentItem.sub.profileName,
      pin: currentItem.sub.pin,
      price: currentItem.sub.price,
      phone: currentItem.client.phone,
      lang: resolvedLanguage as "es" | "en",
    });
  }, [currentItem, selectedType, formatMessage, resolvedLanguage]);

  useEffect(() => {
    setMessageText(generatedMessage);
  }, [generatedMessage]);

  if (!isOpen || queueSnapshot.length === 0) return null;

  const totalCount = queueSnapshot.length;
  const completedCount = Object.keys(completedIds).length;
  const progressPct = Math.round(((currentIndex + 1) / totalCount) * 100);

  const cleanPhone = currentItem?.client.phone
    ? currentItem.client.phone.replace(/[^0-9]/g, "")
    : "";
  const waUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`
    : `https://wa.me/?text=${encodeURIComponent(messageText)}`;

  const advanceOrFinish = () => {
    if (currentIndex + 1 < totalCount) {
      setCurrentIndex((i) => i + 1);
    } else {
      setIsFinished(true);
    }
  };

  const handleOpenAndNext = () => {
    if (!currentItem) return;
    setCompletedIds((prev) => ({ ...prev, [currentItem.id]: true }));
    onMarkNotified(currentItem.client, currentItem.sub);
    // Pequeño timeout para que el navegador lance primero el enlace externo con el texto actual
    setTimeout(() => {
      advanceOrFinish();
    }, 120);
  };

  const handleCopy = () => {
    if (!currentItem) return;
    navigator.clipboard.writeText(messageText);
    setCopied(true);
    setCompletedIds((prev) => ({ ...prev, [currentItem.id]: true }));
    onMarkNotified(currentItem.client, currentItem.sub);
    setTimeout(() => setCopied(false), 1800);
  };

  const statusInfo = currentItem
    ? formatCutDateStatus(currentItem.sub.cutDate, resolvedLanguage)
    : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center p-3 sm:p-4 bg-black/50 dark:bg-black/70 backdrop-blur-[2px] animate-fade-in overscroll-contain"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-[#22222A] space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {isEn ? "WhatsApp Reminder Queue" : "Cola de recordatorios WhatsApp"}
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#94949E]">
                  {isFinished
                    ? isEn
                      ? `${completedCount} of ${totalCount} notified`
                      : `${completedCount} de ${totalCount} avisados`
                    : isEn
                      ? `Recipient ${currentIndex + 1} of ${totalCount} · ${completedCount} sent`
                      : `Cliente ${currentIndex + 1} de ${totalCount} · ${completedCount} enviados`}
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

          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#24242C] overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${isFinished ? 100 : progressPct}%` }}
            />
          </div>
        </div>

        {/* Body */}
        {isFinished ? (
          <div className="p-6 sm:p-8 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center border border-emerald-500/30">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h4 className="text-base font-bold text-slate-900 dark:text-white">
                {isEn ? "Queue Completed!" : "¡Cola de envíos finalizada!"}
              </h4>
              <p className="text-xs text-slate-500 dark:text-[#94949E] mt-1">
                {isEn
                  ? `${completedCount} client(s) marked as "Notified today".`
                  : `${completedCount} cliente(s) fueron marcados automáticamente como "Avisado hoy".`}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsFinished(false);
                  setCurrentIndex(0);
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26] cursor-pointer"
              >
                {isEn ? "Review queue" : "Revisar cola"}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                {isEn ? "Close" : "Listo"}
              </button>
            </div>
          </div>
        ) : (
          currentItem && (
            <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
              {/* Current Client Identity */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#1A1A20] border border-slate-200 dark:border-[#2A2A34] flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <User className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {currentItem.client.name}
                    </span>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      · {getPlatformDisplayName(currentItem.sub.serviceName)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-500 dark:text-slate-400">
                    {currentItem.client.phone ? (
                      <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                        {currentItem.client.phone}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                        <AlertTriangle className="w-3 h-3" />
                        {isEn ? "No phone saved" : "Sin teléfono registrado"}
                      </span>
                    )}
                    {currentItem.sub.profileName && (
                      <span>· {currentItem.sub.profileName}</span>
                    )}
                  </div>
                </div>

                {statusInfo && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${statusInfo.badge}`}
                  >
                    {statusInfo.label}
                  </span>
                )}
              </div>

              {/* Template selector */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "reminder", label: isEn ? "Reminder" : "Recordatorio" },
                    { id: "expired", label: isEn ? "Expired" : "Vencido" },
                    { id: "renewal", label: isEn ? "Renewal" : "Renovación" },
                  ] as { id: TemplateType; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedType(opt.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                      selectedType === opt.id
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 dark:bg-[#1F1F25] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#282832]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Message Editor */}
              <textarea
                rows={7}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-[#25252D] bg-slate-50 dark:bg-[#18181E] text-slate-900 dark:text-[#E4E4E7] text-xs font-mono outline-none focus:border-slate-400 dark:focus:border-[#383844] resize-y leading-relaxed"
              />

              {/* Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-[#22222A]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                    className="p-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] text-slate-600 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-[#1F1F26] cursor-pointer"
                    title={isEn ? "Previous" : "Anterior"}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={advanceOrFinish}
                    className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1F1F26] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    <span>{isEn ? "Skip" : "Saltar"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D33] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1F1F26] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">
                      {copied ? (isEn ? "Copied" : "Copiado") : isEn ? "Copy" : "Copiar"}
                    </span>
                  </button>
                </div>

                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleOpenAndNext}
                  className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-600/20 transition-all cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>
                    {currentIndex + 1 < totalCount
                      ? isEn
                        ? "Open WhatsApp & Next"
                        : "Abrir WhatsApp y Siguiente"
                      : isEn
                        ? "Open WhatsApp & Finish"
                        : "Abrir WhatsApp y Finalizar"}
                  </span>
                  {currentIndex + 1 < totalCount && (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                  )}
                </a>
              </div>
            </div>
          )
        )}
      </div>
    </div>,
    document.body,
  );
};
