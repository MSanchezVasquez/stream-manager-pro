import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Plus,
  Layers,
  Pencil,
  Trash2,
  Check,
  Clock,
  Tag,
} from "lucide-react";
import { ComboPackage, StreamingPlatform } from "../../types";
import { useDataStore } from "../../store/dataStore";
import { useTranslation } from "../../utils/translations";
import { useBodyScrollLock } from "../../utils/useBodyScrollLock";
import {
  ALL_STREAMING_PLATFORMS,
  getPlatformDisplayName,
} from "../../utils/platformHelpers";
import {
  formatComboCatalogSummary,
  getComboSavingsPercent,
} from "../../utils/comboHelpers";
import { PlatformIcon } from "../common/PlatformIcon";

interface ComboPackagesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyCombo?: (combo: ComboPackage) => void;
}

export const ComboPackagesModal: React.FC<ComboPackagesModalProps> = ({
  isOpen,
  onClose,
  onApplyCombo,
}) => {
  useBodyScrollLock(isOpen);
  const { combos, saveCombo, deleteCombo } = useDataStore();
  const { resolvedLanguage } = useTranslation();
  const isEn = resolvedLanguage === "en";

  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const [name, setName] = useState("");
  const [services, setServices] = useState<StreamingPlatform[]>([
    "Netflix Premium",
    "Disney+ Estándar",
  ]);
  const [priceStr, setPriceStr] = useState("22.00");
  const [regularPriceStr, setRegularPriceStr] = useState("");
  const [periodValueStr, setPeriodValueStr] = useState("1");
  const [periodUnit, setPeriodUnit] = useState<"days" | "months" | "years">(
    "months",
  );
  const [notes, setNotes] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setIsFormOpen(false);
    setEditingId(null);
    setErrorMsg("");
    setConfirmDeleteId(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const openCreateForm = () => {
    setEditingId(null);
    setName("");
    setServices(["Netflix Premium", "Disney+ Estándar"]);
    setPriceStr("");
    setRegularPriceStr("");
    setPeriodValueStr("1");
    setPeriodUnit("months");
    setNotes("");
    setErrorMsg("");
    setIsFormOpen(true);
  };

  const openEditForm = (combo: ComboPackage) => {
    setEditingId(combo.id);
    setName(combo.name);
    setServices([...combo.services]);
    setPriceStr(String(combo.price));
    setRegularPriceStr(
      combo.regularPrice && combo.regularPrice > 0
        ? String(combo.regularPrice)
        : "",
    );
    setPeriodValueStr(String(combo.periodValue || 1));
    setPeriodUnit(combo.periodUnit || "months");
    setNotes(combo.notes || "");
    setErrorMsg("");
    setIsFormOpen(true);
  };

  const togglePlatform = (platform: StreamingPlatform) => {
    setServices((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform],
    );
    setErrorMsg("");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg(
        isEn
          ? "Enter a name for the package."
          : "Ingresa un nombre para el combo o paquete.",
      );
      return;
    }
    if (services.length < 2) {
      setErrorMsg(
        isEn
          ? "Select at least 2 platforms for a combo."
          : "Selecciona al menos 2 plataformas para armar un combo.",
      );
      return;
    }
    const price = Math.max(0, parseFloat(priceStr) || 0);
    if (price <= 0) {
      setErrorMsg(
        isEn
          ? "Enter a valid package price greater than 0."
          : "Ingresa un precio válido mayor a 0 para el combo.",
      );
      return;
    }
    const regularPrice = parseFloat(regularPriceStr);
    const periodValue = Math.max(1, parseInt(periodValueStr, 10) || 1);

    const comboPayload: ComboPackage = {
      id: editingId || `combo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmedName,
      services,
      price: Number(price.toFixed(2)),
      ...(regularPrice > price ? { regularPrice: Number(regularPrice.toFixed(2)) } : {}),
      periodUnit,
      periodValue,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      createdAt:
        combos.find((c) => c.id === editingId)?.createdAt ||
        new Date().toISOString(),
    };

    setIsFormOpen(false);
    setEditingId(null);
    await saveCombo(comboPayload);
  };

  const previewPrice = Math.max(0, parseFloat(priceStr) || 0);
  const previewRegular = Math.max(0, parseFloat(regularPriceStr) || 0);
  const previewSavings = getComboSavingsPercent(previewPrice, previewRegular);

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 overscroll-contain">
      <div
        className="fixed inset-0 bg-black/50 dark:bg-black/70 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
        onTouchMove={(e) => e.preventDefault()}
      />

      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#25252D] shadow-2xl relative z-10 flex flex-col max-h-[90vh] overflow-hidden animate-scale-in">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1F1F23] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-base sm:text-lg text-slate-900 dark:text-white leading-tight font-space truncate">
                {isEn
                  ? "Multi-Platform Combos & Packages"
                  : "Combos y Paquetes Multi-Plataforma"}
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#94949E] truncate">
                {isEn
                  ? "Create reusable bundles with special pricing for faster client assignment"
                  : "Crea paquetes reutilizables con precio promocional para asignar en 1 clic"}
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

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {isFormOpen ? (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-[#1F1F23]">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {editingId
                    ? isEn
                      ? "Edit Combo Package"
                      : "Editar Combo / Paquete"
                    : isEn
                      ? "New Combo Package"
                      : "Nuevo Combo / Paquete"}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIsFormOpen(false);
                    setEditingId(null);
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                >
                  {isEn ? "Back to list" : "Volver al catálogo"}
                </button>
              </div>

              {/* Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#C4C4CE] mb-1">
                  {isEn ? "Package Name" : "Nombre del combo / paquete"}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setErrorMsg("");
                  }}
                  placeholder={
                    isEn
                      ? "e.g. Family Duo (Netflix + Disney+)"
                      : "Ej. Combo Dúo Familiar (Netflix + Disney+)"
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs font-medium outline-none focus:border-indigo-500 transition-colors"
                />
              </div>

              {/* Platforms selection */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-[#C4C4CE]">
                    {isEn
                      ? `Included Platforms (${services.length} selected)`
                      : `Plataformas incluidas (${services.length} seleccionadas)`}
                  </label>
                  <span className="text-[11px] text-slate-400">
                    {isEn ? "Min. 2 services" : "Mínimo 2 servicios"}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-52 overflow-y-auto p-2 rounded-xl border border-slate-200 dark:border-[#25252D] bg-slate-50/70 dark:bg-[#101014]">
                  {ALL_STREAMING_PLATFORMS.map((plat) => {
                    const selected = services.includes(plat);
                    return (
                      <button
                        key={plat}
                        type="button"
                        onClick={() => togglePlatform(plat)}
                        className={`px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between gap-1.5 transition-all cursor-pointer border ${
                          selected
                            ? "bg-indigo-600/10 border-indigo-500/50 text-indigo-700 dark:text-indigo-300 font-semibold"
                            : "bg-white dark:bg-[#17171C] border-slate-200/80 dark:border-[#25252D] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-[#353542]"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <PlatformIcon platform={plat} className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{getPlatformDisplayName(plat)}</span>
                        </span>
                        {selected && <Check className="w-3.5 h-3.5 text-indigo-500 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Pricing & Duration */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#C4C4CE] mb-1">
                    {isEn ? "Combo Price (S/)" : "Precio del combo (S/)"}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={priceStr}
                    onChange={(e) => {
                      setPriceStr(e.target.value);
                      setErrorMsg("");
                    }}
                    placeholder="22.00"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-emerald-600 dark:text-emerald-400 text-xs font-cascadia font-bold outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-[#C4C4CE]">
                      {isEn ? "Regular Price (optional)" : "Precio regular (opcional)"}
                    </label>
                    {previewSavings && (
                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        -{previewSavings}%
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={regularPriceStr}
                    onChange={(e) => setRegularPriceStr(e.target.value)}
                    placeholder="30.00"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-slate-700 dark:text-slate-300 text-xs font-cascadia outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Duration */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#1A1A1E] border border-slate-200/80 dark:border-[#25252D]">
                <label className="text-xs font-semibold text-slate-700 dark:text-[#C4C4CE] flex items-center gap-1.5 mb-2">
                  <Clock className="w-3.5 h-3.5 text-indigo-500" />
                  <span>{isEn ? "Default Billing Period" : "Duración predeterminada"}</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    value={periodValueStr}
                    onChange={(e) => setPeriodValueStr(e.target.value)}
                    className="w-20 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-center font-cascadia font-bold text-xs text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                  />
                  <div className="flex-1 flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-[#121217] border border-slate-300/60 dark:border-[#2A2A35]">
                    {(
                      [
                        { id: "days", es: "Días", en: "Days" },
                        { id: "months", es: "Meses", en: "Months" },
                        { id: "years", es: "Años", en: "Years" },
                      ] as const
                    ).map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setPeriodUnit(u.id)}
                        className={`flex-1 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                          periodUnit === u.id
                            ? "bg-white dark:bg-[#25252E] text-slate-900 dark:text-white shadow-xs"
                            : "text-slate-500 dark:text-[#94949E]"
                        }`}
                      >
                        {isEn ? u.en : u.es}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#C4C4CE] mb-1">
                  {isEn ? "Internal Notes (optional)" : "Notas internas (opcional)"}
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    isEn
                      ? "e.g. Promo for recurring customers"
                      : "Ej. Promoción mensual para clientes frecuentes"
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] bg-white dark:bg-[#0F0F12] text-slate-900 dark:text-white text-xs outline-none focus:border-indigo-500"
                />
              </div>

              {errorMsg && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {errorMsg}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#1F1F23]">
                <button
                  type="button"
                  onClick={() => {
                    setIsFormOpen(false);
                    setEditingId(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2D2D35] text-slate-600 dark:text-slate-300 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-[#1A1A1E] cursor-pointer"
                >
                  {isEn ? "Cancel" : "Cancelar"}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#1A1A1A] hover:bg-black dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {editingId
                      ? isEn
                        ? "Save Changes"
                        : "Guardar Cambios"
                      : isEn
                        ? "Create Combo"
                        : "Crear Combo"}
                  </span>
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-[#94949E]">
                  {combos.length === 0
                    ? isEn
                      ? "No saved combos yet."
                      : "Aún no tienes paquetes guardados."
                    : isEn
                      ? `${combos.length} saved package${combos.length === 1 ? "" : "s"}`
                      : `${combos.length} paquete${combos.length === 1 ? "" : "s"} guardado${combos.length === 1 ? "" : "s"}`}
                </span>
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="px-3.5 py-2 rounded-xl bg-[#1A1A1A] hover:bg-black dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{isEn ? "New Combo" : "Nuevo Combo"}</span>
                </button>
              </div>

              {combos.length === 0 ? (
                <div className="py-10 px-6 rounded-xl border border-dashed border-slate-200 dark:border-[#2A2A34] text-center space-y-2.5">
                  <Layers className="w-10 h-10 text-slate-400 mx-auto opacity-60" />
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                    {isEn
                      ? "Arm your first multi-platform bundle"
                      : "Arma tu primer combo multi-plataforma"}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#94949E] max-w-sm mx-auto">
                    {isEn
                      ? "Combine Netflix, Disney+, HBO Max or any platforms at a special bundle price and apply them in 1 click when registering a client."
                      : "Combina Netflix, Disney+, HBO Max u otras plataformas con precio especial para asignarlos en 1 clic al crear o editar clientes."}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-[#23232B] border border-slate-200 dark:border-[#25252D] rounded-xl overflow-hidden bg-slate-50/40 dark:bg-[#101014]">
                  {combos.map((combo) => {
                    const savings = getComboSavingsPercent(
                      combo.price,
                      combo.regularPrice,
                    );
                    const isDeletingThis = confirmDeleteId === combo.id;

                    return (
                      <div
                        key={combo.id}
                        className="p-4 bg-white dark:bg-[#141418] hover:bg-slate-50/70 dark:hover:bg-[#17171D] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                              {combo.name}
                            </h4>
                            {savings && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                <Tag className="w-3 h-3" />
                                <span>-{savings}%</span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            {combo.services.map((srv, idx) => (
                              <span
                                key={`${combo.id}-${srv}-${idx}`}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                              >
                                <PlatformIcon platform={srv} className="w-3.5 h-3.5 shrink-0" />
                                <span>{getPlatformDisplayName(srv)}</span>
                                {idx < combo.services.length - 1 && (
                                  <span className="text-slate-300 dark:text-slate-600 ml-1">+</span>
                                )}
                              </span>
                            ))}
                          </div>

                          <p className="text-xs font-cascadia text-slate-500 dark:text-[#94949E]">
                            {formatComboCatalogSummary(combo, isEn)}
                            {combo.regularPrice && combo.regularPrice > combo.price && (
                              <span className="line-through ml-2 text-slate-400">
                                S/ {combo.regularPrice.toFixed(2)}
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                          {onApplyCombo && (
                            <button
                              type="button"
                              onClick={() => {
                                onApplyCombo(combo);
                                onClose();
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors cursor-pointer"
                            >
                              {isEn ? "Apply" : "Aplicar"}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => openEditForm(combo)}
                            className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-500/10 transition-colors cursor-pointer"
                            title={isEn ? "Edit combo" : "Editar combo"}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>

                          {isDeletingThis ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  setConfirmDeleteId(null);
                                  await deleteCombo(combo.id);
                                }}
                                className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                              >
                                {isEn ? "Confirm" : "Eliminar"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-md text-slate-500 hover:text-slate-800 dark:hover:text-white text-[11px] font-semibold cursor-pointer"
                              >
                                {isEn ? "No" : "No"}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(combo.id)}
                              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer"
                              title={isEn ? "Delete combo" : "Eliminar combo"}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
