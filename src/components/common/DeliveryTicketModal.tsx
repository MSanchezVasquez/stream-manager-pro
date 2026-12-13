import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Receipt,
  Copy,
  Check,
  Download,
  Share2,
  Eye,
  EyeOff,
  Calendar,
  User,
  Key,
  Mail,
  Shield,
  MessageSquare,
  Layers,
} from "lucide-react";
import { Client, ClientSubscription } from "../../types";
import { useMessageTemplateStore } from "../../store/messageTemplateStore";
import { useTranslation } from "../../utils/translations";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";
import {
  getPlatformBadgeProps,
  getPlatformConfig,
  getPlatformDisplayName,
} from "../../utils/platformHelpers";
import {
  getPaymentMethodLabel,
  getSubPaymentInfo,
} from "../../utils/financeHelpers";
import { PlatformIcon } from "./PlatformIcon";

interface DeliveryTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  client: Client | null;
  subscriptions: ClientSubscription[];
  mode?: "delivery" | "renewal";
  businessNameOverride?: string;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
) {
  let output = text;
  while (output.length > 3 && ctx.measureText(output).width > maxWidth) {
    output = output.slice(0, -4) + "...";
  }
  ctx.fillText(output, x, y);
}

async function renderTicketCanvasBlob(params: {
  businessName: string;
  client: Client;
  subs: ClientSubscription[];
  mode: "delivery" | "renewal";
  showPassword: boolean;
  isEn: boolean;
  ticketNumber: string;
  issuedDateStr: string;
}): Promise<Blob | null> {
  const {
    businessName,
    client,
    subs,
    mode,
    showPassword,
    isEn,
    ticketNumber,
    issuedDateStr,
  } = params;

  const singleComboName = (() => {
    const ids = new Set(subs.map((s) => s.comboGroupId).filter(Boolean));
    if (ids.size === 1 && subs.length > 1 && subs.every((s) => Boolean(s.comboGroupId))) {
      return subs.find((s) => s.comboName?.trim())?.comboName?.trim() || "Combo";
    }
    return null;
  })();

  const scale = 2;
  const width = 680;
  const cardHeightBase = singleComboName ? 268 : 235;

  const perSubHeights = subs.map((sub) => {
    let h = 110;
    if (sub.email) h += 34;
    if (sub.password) h += 34;
    if (sub.profileName || sub.pin) h += 32;
    return h;
  });
  const subsTotalHeight = perSubHeights.reduce((acc, h) => acc + h + 14, 0);
  const height = cardHeightBase + subsTotalHeight + 115;

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.scale(scale, scale);

  // Outer backdrop
  ctx.fillStyle = "#0F1117";
  ctx.fillRect(0, 0, width, height);

  // Main ticket surface
  const pad = 24;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;

  roundedRectPath(ctx, pad, pad, cardW, cardH, 24);
  ctx.fillStyle = "#171923";
  ctx.fill();
  ctx.strokeStyle = "#2A2E3F";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Top emerald accent bar
  ctx.save();
  roundedRectPath(ctx, pad, pad, cardW, 72, 24);
  ctx.clip();
  const grad = ctx.createLinearGradient(pad, pad, pad + cardW, pad + 72);
  grad.addColorStop(0, "#10B981");
  grad.addColorStop(1, "#059669");
  ctx.fillStyle = grad;
  ctx.fillRect(pad, pad, cardW, 72);
  ctx.restore();

  // Square off bottom corners of header banner
  ctx.fillStyle = "#10B981";
  ctx.fillRect(pad, pad + 56, cardW, 16);

  // Header brand + badge
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 20px system-ui, -apple-system, sans-serif";
  drawTruncatedText(ctx, businessName, pad + 24, pad + 36, 360);

  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.font = "600 12px monospace";
  ctx.fillText(
    `${ticketNumber}  •  ${issuedDateStr}`,
    pad + 24,
    pad + 56,
  );

  // Mode pill on right of header
  const modeLabel =
    mode === "renewal"
      ? isEn
        ? "RENEWAL RECEIPT"
        : "COMPROBANTE RENOVACIÓN"
      : isEn
        ? "DELIVERY TICKET"
        : "TICKET DE ENTREGA";
  ctx.font = "700 11px system-ui, -apple-system, sans-serif";
  const pillW = ctx.measureText(modeLabel).width + 24;
  roundedRectPath(ctx, pad + cardW - pillW - 20, pad + 21, pillW, 28, 14);
  ctx.fillStyle = "rgba(15, 17, 23, 0.3)";
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(modeLabel, pad + cardW - pillW - 8, pad + 39);

  // Client block
  let cursorY = pad + 94;
  roundedRectPath(ctx, pad + 22, cursorY, cardW - 44, 58, 14);
  ctx.fillStyle = "#11131B";
  ctx.fill();
  ctx.strokeStyle = "#242838";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = "#94A3B8";
  ctx.font = "700 10px system-ui, -apple-system, sans-serif";
  ctx.fillText(isEn ? "CLIENT" : "CLIENTE", pad + 38, cursorY + 21);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "700 16px system-ui, -apple-system, sans-serif";
  drawTruncatedText(ctx, client.name, pad + 38, cursorY + 43, cardW - 230);

  if (client.phone) {
    ctx.fillStyle = "#34D399";
    ctx.font = "600 13px monospace";
    const phW = ctx.measureText(client.phone).width;
    ctx.fillText(client.phone, pad + cardW - 38 - phW, cursorY + 41);
  }

  cursorY += 74;

  if (singleComboName) {
    roundedRectPath(ctx, pad + 22, cursorY, cardW - 44, 28, 8);
    ctx.fillStyle = "rgba(99, 102, 241, 0.14)";
    ctx.fill();
    ctx.strokeStyle = "rgba(99, 102, 241, 0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#A5B4FC";
    ctx.font = "700 11px system-ui, -apple-system, sans-serif";
    drawTruncatedText(
      ctx,
      `${isEn ? "PACKAGE" : "COMBO"}: ${singleComboName} (${subs.length})`,
      pad + 36,
      cursorY + 18,
      cardW - 72,
    );
    cursorY += 36;
  }

  // Subscriptions list
  let grandTotal = 0;
  let grandPaid = 0;

  subs.forEach((sub, idx) => {
    const boxH = perSubHeights[idx];
    const pay = getSubPaymentInfo(sub);
    grandTotal += pay.price;
    grandPaid += pay.amountPaid;

    roundedRectPath(ctx, pad + 22, cursorY, cardW - 44, boxH, 16);
    ctx.fillStyle = "#1F2330";
    ctx.fill();
    ctx.strokeStyle = "#2E3446";
    ctx.lineWidth = 1;
    ctx.stroke();

    const platName = getPlatformDisplayName(sub.serviceName);
    const platConfig = getPlatformConfig(sub.serviceName);

    // Platform color dot + title
    ctx.beginPath();
    ctx.arc(pad + 44, cursorY + 26, 6, 0, Math.PI * 2);
    ctx.fillStyle = platConfig.color || "#10B981";
    ctx.fill();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 15px system-ui, -apple-system, sans-serif";
    drawTruncatedText(ctx, platName, pad + 58, cursorY + 31, 310);

    // Price / cut date on right
    const cutText = `${isEn ? "Cut:" : "Corte:"} ${sub.cutDate || "N/A"}`;
    ctx.fillStyle = "#34D399";
    ctx.font = "700 13px monospace";
    const cutW = ctx.measureText(cutText).width;
    ctx.fillText(cutText, pad + cardW - 40 - cutW, cursorY + 30);

    let innerY = cursorY + 56;

    if (sub.email) {
      ctx.fillStyle = "#94A3B8";
      ctx.font = "600 12px system-ui, -apple-system, sans-serif";
      ctx.fillText(isEn ? "Email:" : "Correo:", pad + 38, innerY);
      ctx.fillStyle = "#E2E8F0";
      ctx.font = "500 13px monospace";
      drawTruncatedText(ctx, sub.email, pad + 130, innerY, cardW - 190);
      innerY += 32;
    }

    if (sub.password) {
      ctx.fillStyle = "#94A3B8";
      ctx.font = "600 12px system-ui, -apple-system, sans-serif";
      ctx.fillText(isEn ? "Password:" : "Clave:", pad + 38, innerY);
      ctx.fillStyle = "#E2E8F0";
      ctx.font = "600 13px monospace";
      drawTruncatedText(
        ctx,
        showPassword ? sub.password : "••••••••••••",
        pad + 130,
        innerY,
        cardW - 190,
      );
      innerY += 32;
    }

    if (sub.profileName || sub.pin) {
      ctx.fillStyle = "#94A3B8";
      ctx.font = "600 12px system-ui, -apple-system, sans-serif";
      ctx.fillText(isEn ? "Profile:" : "Perfil:", pad + 38, innerY);
      ctx.fillStyle = "#A5B4FC";
      ctx.font = "700 13px system-ui, -apple-system, sans-serif";
      drawTruncatedText(
        ctx,
        sub.profileName || "-",
        pad + 130,
        innerY,
        240,
      );
      if (sub.pin) {
        const pinLabel = `PIN: ${sub.pin}`;
        ctx.fillStyle = "#FBBF24";
        ctx.font = "700 13px monospace";
        const pW = ctx.measureText(pinLabel).width;
        ctx.fillText(pinLabel, pad + cardW - 40 - pW, innerY);
      }
      innerY += 32;
    }

    // Bottom status bar inside subscription box
    const subPayLabel =
      pay.price > 0
        ? `S/ ${pay.price.toFixed(2)} • ${
            pay.paymentStatus === "paid"
              ? isEn
                ? "PAID"
                : "PAGADO"
              : pay.paymentStatus === "partial"
                ? isEn
                  ? `PAID S/ ${pay.amountPaid.toFixed(2)}`
                  : `ABONADO S/ ${pay.amountPaid.toFixed(2)}`
                : isEn
                  ? "PENDING"
                  : "POR COBRAR"
          }`
        : isEn
          ? "ACTIVE SERVICE"
          : "SERVICIO ACTIVO";

    ctx.fillStyle = "#94A3B8";
    ctx.font = "600 11px monospace";
    ctx.fillText(subPayLabel, pad + 38, cursorY + boxH - 14);

    cursorY += boxH + 14;
  });

  // Dashed divider
  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(pad + 22, cursorY + 8);
  ctx.lineTo(pad + cardW - 22, cursorY + 8);
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // Grand total & footer
  cursorY += 34;
  ctx.fillStyle = "#94A3B8";
  ctx.font = "600 12px system-ui, -apple-system, sans-serif";
  ctx.fillText(isEn ? "TOTAL AMOUNT" : "IMPORTE TOTAL", pad + 24, cursorY);

  const totalText = `S/ ${grandTotal.toFixed(2)}`;
  ctx.fillStyle = "#34D399";
  ctx.font = "800 20px monospace";
  const totW = ctx.measureText(totalText).width;
  ctx.fillText(totalText, pad + cardW - 24 - totW, cursorY + 2);

  cursorY += 26;
  const footerNote = isEn
    ? "Thank you for your preference. Do not change account password or share profile."
    : "Gracias por tu preferencia. No cambiar la clave ni compartir el perfil asignado.";
  ctx.fillStyle = "#64748B";
  ctx.font = "500 11px system-ui, -apple-system, sans-serif";
  drawTruncatedText(ctx, footerNote, pad + 24, cursorY, cardW - 48);

  if (grandPaid < grandTotal - 0.009) {
    const dueStr = `${isEn ? "Pending:" : "Saldo pendiente:"} S/ ${(grandTotal - grandPaid).toFixed(2)}`;
    ctx.fillStyle = "#FB7185";
    ctx.font = "700 11px monospace";
    const dW = ctx.measureText(dueStr).width;
    ctx.fillText(dueStr, pad + cardW - 24 - dW, cursorY - 1);
  }

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

export const DeliveryTicketModal: React.FC<DeliveryTicketModalProps> = ({
  isOpen,
  onClose,
  client,
  subscriptions,
  mode = "delivery",
  businessNameOverride,
}) => {
  useBodyScrollLock(isOpen);
  const { resolvedLanguage } = useTranslation();
  const isEn = resolvedLanguage === "en";
  const storeBusinessName =
    useMessageTemplateStore((s) => s.businessName)?.trim() ||
    "StreamManager Pro";
  const businessName = businessNameOverride?.trim() || storeBusinessName;

  const [showPassword, setShowPassword] = useState(true);
  const [copiedText, setCopiedText] = useState(false);
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [shareSupported] = useState(() => {
    if (typeof navigator === "undefined") return false;
    return typeof navigator.share === "function";
  });

  const ticketNumber = useMemo(() => {
    const seed = client?.id?.slice(-4).toUpperCase() || "0001";
    return `#TK-${seed}`;
  }, [client?.id]);

  const issuedDateStr = useMemo(() => {
    const d = new Date();
    return d.toLocaleDateString(isEn ? "en-US" : "es-PE", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  }, [isEn]);

  const cleanReceiptText = useMemo(() => {
    if (!client) return "";
    const title =
      mode === "renewal"
        ? isEn
          ? "RENEWAL RECEIPT"
          : "COMPROBANTE DE RENOVACIÓN"
        : isEn
          ? "DELIVERY TICKET"
          : "COMPROBANTE DE ENTREGA";

    const lines: string[] = [
      `🧾 *${title}* — ${businessName}`,
      `${ticketNumber} • ${issuedDateStr}`,
      `👤 *${isEn ? "Client" : "Cliente"}:* ${client.name}`,
    ];

    if (client.phone) {
      lines.push(`📱 *WhatsApp:* ${client.phone}`);
    }

    lines.push("────────────────────────");

    const singleComboName = (() => {
      const ids = new Set(subscriptions.map((s) => s.comboGroupId).filter(Boolean));
      if (
        ids.size === 1 &&
        subscriptions.length > 1 &&
        subscriptions.every((s) => Boolean(s.comboGroupId))
      ) {
        return (
          subscriptions.find((s) => s.comboName?.trim())?.comboName?.trim() ||
          "Combo"
        );
      }
      return null;
    })();

    if (singleComboName) {
      lines.push(
        `📦 *${isEn ? "Combo Package" : "Combo"}:* ${singleComboName} (${subscriptions.length})`,
      );
      lines.push("");
    }

    let total = 0;
    subscriptions.forEach((sub) => {
      const plat = getPlatformDisplayName(sub.serviceName);
      const pay = getSubPaymentInfo(sub);
      total += pay.price;

      lines.push(`📺 *${plat}*`);
      if (sub.cutDate) {
        lines.push(`📅 *${isEn ? "Cut date" : "Fecha de corte"}:* ${sub.cutDate}`);
      }
      if (sub.email) {
        lines.push(`📧 *${isEn ? "Email" : "Correo"}:* ${sub.email}`);
      }
      if (sub.password) {
        lines.push(
          `🔑 *${isEn ? "Password" : "Contraseña"}:* ${
            showPassword ? sub.password : "••••••••"
          }`,
        );
      }
      if (sub.profileName) {
        lines.push(`👤 *${isEn ? "Profile" : "Perfil"}:* ${sub.profileName}`);
      }
      if (sub.pin) {
        lines.push(`🔒 *PIN:* ${sub.pin}`);
      }
      if (pay.price > 0) {
        const stLabel =
          pay.paymentStatus === "paid"
            ? isEn
              ? "Paid"
              : "Pagado"
            : pay.paymentStatus === "partial"
              ? isEn
                ? `Partial (Paid S/ ${pay.amountPaid.toFixed(2)})`
                : `Abono (S/ ${pay.amountPaid.toFixed(2)})`
              : isEn
                ? "Unpaid"
                : "Por cobrar";
        lines.push(`💰 *${isEn ? "Amount" : "Importe"}:* S/ ${pay.price.toFixed(2)} (${stLabel})`);
      }
      lines.push("");
    });

    lines.push("────────────────────────");
    if (total > 0) {
      lines.push(`💵 *TOTAL:* S/ ${total.toFixed(2)}`);
    }
    lines.push(
      isEn
        ? "⚠️ Do not modify email/password or share your profile."
        : "⚠️ No modificar el correo/contraseña ni compartir tu perfil.",
    );

    return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }, [
    client,
    subscriptions,
    mode,
    isEn,
    businessName,
    ticketNumber,
    issuedDateStr,
    showPassword,
  ]);

  if (!isOpen || !client || subscriptions.length === 0) return null;

  const totalAmount = subscriptions.reduce(
    (sum, s) => sum + getSubPaymentInfo(s).price,
    0,
  );
  const totalPaid = subscriptions.reduce(
    (sum, s) => sum + getSubPaymentInfo(s).amountPaid,
    0,
  );
  const pendingBalance = Math.max(0, Number((totalAmount - totalPaid).toFixed(2)));

  const handleCopyText = () => {
    navigator.clipboard.writeText(cleanReceiptText);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  const handleDownloadPNG = async () => {
    setIsExportingImage(true);
    try {
      const blob = await renderTicketCanvasBlob({
        businessName,
        client,
        subs: subscriptions,
        mode,
        showPassword,
        isEn,
        ticketNumber,
        issuedDateStr,
      });
      if (!blob) return;

      const safeClient = (client.name || "cliente")
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, "-");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ticket-${safeClient}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setIsExportingImage(false);
    }
  };

  const handleShareImage = async () => {
    setIsExportingImage(true);
    try {
      const blob = await renderTicketCanvasBlob({
        businessName,
        client,
        subs: subscriptions,
        mode,
        showPassword,
        isEn,
        ticketNumber,
        issuedDateStr,
      });
      if (!blob) return;

      const safeClient = (client.name || "cliente")
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, "-");
      const file = new File([blob], `ticket-${safeClient}.png`, {
        type: "image/png",
      });

      if (
        typeof navigator !== "undefined" &&
        navigator.canShare &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `${businessName} - ${client.name}`,
          text: cleanReceiptText,
          files: [file],
        });
      } else {
        await handleDownloadPNG();
      }
    } catch {
      // User dismissed share sheet cleanly
    } finally {
      setIsExportingImage(false);
    }
  };

  const handleOpenWhatsAppWithText = () => {
    const cleanPhone = (client.phone || "").replace(/\D/g, "");
    const encoded = encodeURIComponent(cleanReceiptText);
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 overscroll-contain">
      <div
        className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
        onTouchMove={(e) => e.preventDefault()}
      />

      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] shadow-2xl relative z-10 flex flex-col max-h-[92vh] overflow-hidden animate-scale-in">
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1F1F23] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white font-space truncate">
                {mode === "renewal"
                  ? isEn
                    ? "Renewal Receipt"
                    : "Comprobante de Renovación"
                  : isEn
                    ? "Delivery Ticket"
                    : "Comprobante / Ticket de Entrega"}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#94949E] truncate">
                {isEn
                  ? "Download as PNG card or copy clean receipt text"
                  : "Descarga como tarjeta PNG o copia en texto limpio"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1A1A1E] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Ticket Card Preview */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4 bg-slate-50/70 dark:bg-[#0E0E12]">
          {/* Password Toggle Bar */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-[#94949E] font-medium">
              {isEn ? "Receipt preview" : "Vista previa del ticket"}
            </span>
            <button
              type="button"
              onClick={() => setShowPassword((p) => !p)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#16161C] text-slate-700 dark:text-slate-200 font-semibold inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-[#1E1E26] transition-colors cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <Eye className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>
                {showPassword
                  ? isEn
                    ? "Hide password"
                    : "Ocultar clave"
                  : isEn
                    ? "Show password"
                    : "Mostrar clave"}
              </span>
            </button>
          </div>

          {/* Visual Digital Receipt Card */}
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-[#2A2E3F] bg-white dark:bg-[#171923] shadow-lg">
            {/* Emerald Receipt Banner */}
            <div className="bg-gradient-to-r from-emerald-600 to-emerald-500 px-4 py-3.5 text-white flex items-center justify-between gap-2 flex-wrap">
              <div className="min-w-0">
                <p className="font-black text-base tracking-tight truncate">
                  {businessName}
                </p>
                <p className="text-[11px] font-cascadia text-emerald-100">
                  {ticketNumber} • {issuedDateStr}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-black/25 text-[10px] font-bold uppercase tracking-wider shrink-0">
                {mode === "renewal"
                  ? isEn
                    ? "Renewal"
                    : "Renovación"
                  : isEn
                    ? "Delivery"
                    : "Entrega"}
              </span>
            </div>

            <div className="p-4 space-y-3">
              {/* Client box */}
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-[#11131B] border border-slate-200/80 dark:border-[#242838]">
                <div className="flex items-center gap-2 min-w-0">
                  <User className="w-4 h-4 text-emerald-500 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      {isEn ? "Client" : "Cliente"}
                    </p>
                    <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                      {client.name}
                    </p>
                  </div>
                </div>
                {client.phone && (
                  <span className="text-xs font-cascadia font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                    {client.phone}
                  </span>
                )}
              </div>

              {/* Combo package banner if all ticket items share a combo */}
              {(() => {
                const ids = new Set(
                  subscriptions.map((s) => s.comboGroupId).filter(Boolean),
                );
                const isComboTicket =
                  ids.size === 1 &&
                  subscriptions.length > 1 &&
                  subscriptions.every((s) => Boolean(s.comboGroupId));
                if (!isComboTicket) return null;
                const comboName =
                  subscriptions.find((s) => s.comboName?.trim())?.comboName?.trim() ||
                  "Combo";
                return (
                  <div className="px-3 py-2 rounded-xl bg-indigo-500/10 border border-indigo-500/25 text-indigo-700 dark:text-indigo-300 flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                      <Layers className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{comboName}</span>
                    </span>
                    <span className="text-[11px] font-cascadia shrink-0">
                      {subscriptions.length} {isEn ? "services" : "servicios"}
                    </span>
                  </div>
                );
              })()}

              {/* Subscription credential blocks */}
              {subscriptions.map((sub) => {
                const platConfig = getPlatformConfig(sub.serviceName);
                const badgeProps = getPlatformBadgeProps(platConfig);
                const pay = getSubPaymentInfo(sub);

                return (
                  <div
                    key={sub.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-[#2E3446] bg-slate-50/70 dark:bg-[#1F2330] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        className={`${badgeProps.className} inline-flex items-center gap-1.5`}
                        style={badgeProps.style}
                      >
                        <PlatformIcon
                          platform={sub.serviceName}
                          className="w-3.5 h-3.5 shrink-0"
                        />
                        <span>{getPlatformDisplayName(sub.serviceName)}</span>
                      </span>

                      <span className="text-xs font-cascadia font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        <span>
                          {isEn ? "Cut:" : "Corte:"} {sub.cutDate || "N/A"}
                        </span>
                      </span>
                    </div>

                    <div className="space-y-1 text-xs">
                      {sub.email && (
                        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-cascadia truncate">
                            {sub.email}
                          </span>
                        </div>
                      )}
                      {sub.password && (
                        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                          <Key className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-cascadia font-semibold truncate">
                            {showPassword ? sub.password : "••••••••••••"}
                          </span>
                        </div>
                      )}
                      {(sub.profileName || sub.pin) && (
                        <div className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200 pt-0.5">
                          {sub.profileName && (
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <User className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                              <span className="font-semibold truncate">
                                {sub.profileName}
                              </span>
                            </span>
                          )}
                          {sub.pin && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-cascadia font-bold text-[11px] shrink-0">
                              <Shield className="w-3 h-3" />
                              PIN {sub.pin}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {pay.price > 0 && (
                      <div className="pt-1.5 border-t border-slate-200/70 dark:border-[#2E3446] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          {sub.paymentMethod
                            ? getPaymentMethodLabel(
                                sub.paymentMethod,
                                resolvedLanguage,
                              )
                            : isEn
                              ? "Payment"
                              : "Pago"}
                        </span>
                        <span className="font-cascadia font-bold text-slate-800 dark:text-slate-200">
                          S/ {pay.price.toFixed(2)} •{" "}
                          {pay.paymentStatus === "paid"
                            ? isEn
                              ? "Paid"
                              : "Pagado"
                            : pay.paymentStatus === "partial"
                              ? isEn
                                ? `Paid S/ ${pay.amountPaid.toFixed(2)}`
                                : `Abonado S/ ${pay.amountPaid.toFixed(2)}`
                              : isEn
                                ? "Unpaid"
                                : "Por cobrar"}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Dashed receipt footer */}
              <div className="pt-3 border-t border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {isEn ? "Total Amount" : "Importe Total"}
                  </p>
                  {pendingBalance > 0 && (
                    <p className="text-[11px] font-bold text-rose-500 font-cascadia">
                      {isEn ? "Pending:" : "Saldo:"} S/ {pendingBalance.toFixed(2)}
                    </p>
                  )}
                </div>
                <p className="text-lg font-black font-cascadia text-emerald-600 dark:text-emerald-400">
                  S/ {totalAmount.toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-200 dark:border-[#1F1F23] bg-white dark:bg-[#141418] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleCopyText}
              className="flex-1 sm:flex-initial px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-slate-100 hover:bg-slate-200 dark:bg-[#1E1E24] dark:hover:bg-[#272730] text-slate-800 dark:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {copiedText ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>
                {copiedText
                  ? isEn
                    ? "Copied!"
                    : "¡Copiado!"
                  : isEn
                    ? "Copy text"
                    : "Copiar texto"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleOpenWhatsAppWithText}
              className="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            {shareSupported && (
              <button
                type="button"
                disabled={isExportingImage}
                onClick={handleShareImage}
                className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{isEn ? "Share PNG" : "Compartir"}</span>
              </button>
            )}

            <button
              type="button"
              disabled={isExportingImage}
              onClick={handleDownloadPNG}
              className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-[#1A1A1A] hover:bg-black text-white dark:bg-white dark:hover:bg-slate-200 dark:text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isEn ? "Download PNG" : "Descargar PNG"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
