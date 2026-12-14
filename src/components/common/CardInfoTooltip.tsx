import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface CardInfoTooltipProps {
  title: string;
  description: string;
  accentColorClass?: string;
  children: React.ReactNode;
}

interface TooltipCoords {
  top: number;
  left: number;
  width: number;
  arrowLeft: number;
  placement: "top" | "bottom";
}

export const CardInfoTooltip: React.FC<CardInfoTooltipProps> = ({
  title,
  description,
  accentColorClass = "bg-indigo-500",
  children,
}) => {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);

  const computeCoords = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.min(264, window.innerWidth - 24);
    const placement: "top" | "bottom" = rect.top >= 140 ? "top" : "bottom";
    const top = placement === "top" ? rect.top - 10 : rect.bottom + 10;
    const idealLeft = rect.left + rect.width / 2 - width / 2;
    const left = Math.min(
      Math.max(12, idealLeft),
      window.innerWidth - width - 12,
    );
    const arrowLeft = Math.min(
      Math.max(14, rect.left + rect.width / 2 - left - 5),
      width - 24,
    );

    setCoords({ top, left, width, arrowLeft, placement });
  }, []);

  const handleOpen = () => {
    computeCoords();
    setIsOpen(true);
  };

  const handleClose = () => {
    setIsOpen(false);
  };

  useEffect(() => {
    if (!isOpen) return;
    const onScrollOrResize = () => {
      setIsOpen(false);
    };
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [isOpen]);

  return (
    <span
      ref={triggerRef}
      onMouseEnter={handleOpen}
      onMouseLeave={handleClose}
      onFocus={handleOpen}
      onBlur={handleClose}
      className="inline-flex shrink-0 cursor-help"
      aria-label={`${title}: ${description}`}
    >
      {children}

      {isOpen &&
        coords &&
        createPortal(
          <div
            role="tooltip"
            style={{
              top: coords.top,
              left: coords.left,
              width: coords.width,
            }}
            className={`fixed z-[160] pointer-events-none animate-fade-in ${
              coords.placement === "top" ? "-translate-y-full" : ""
            }`}
          >
            <div className="relative rounded-xl bg-white/95 dark:bg-[#191922]/95 backdrop-blur-md border border-slate-200 dark:border-[#2E2E3A] shadow-xl shadow-slate-900/10 dark:shadow-black/60 p-3 text-left">
              {/* Pointer Arrow */}
              <span
                style={{ left: coords.arrowLeft }}
                className={`absolute w-2.5 h-2.5 rotate-45 bg-white dark:bg-[#191922] border-slate-200 dark:border-[#2E2E3A] ${
                  coords.placement === "top"
                    ? "-bottom-[6px] border-r border-b"
                    : "-top-[6px] border-l border-t"
                }`}
              />

              <div className="flex items-center gap-1.5 mb-1">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${accentColorClass}`}
                />
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-900 dark:text-white font-space">
                  {title}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-[#B4B4C0]">
                {description}
              </p>
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
};
