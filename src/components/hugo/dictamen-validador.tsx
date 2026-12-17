"use client";

import { useState, type ReactNode } from "react";
import { Check, ChevronDown, Plus, ShieldAlert, ShieldCheck } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { cn } from "@/lib/utils";

/** Gravedad de una observación. Coincide con la del esquema sin depender de él. */
export type SeveridadObservacion = "alta" | "media" | "baja";

export type ObservacionDictamen = {
  severidad: SeveridadObservacion;
  contexto: string;
  detalle: string;
  sugerencia: string;
};

const ESTILO_SEVERIDAD: Record<SeveridadObservacion, string> = {
  alta: "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300",
  media: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  baja: "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300",
};

/**
 * Tarjeta para el dictamen del validador en Ideación y Formulación. Usa el
 * orbe de Hugo como firma sutil en el encabezado, sin halo de fondo,
 * manteniendo el foco en el estado de revisión y las observaciones.
 */
export function DictamenValidador({
  pasa,
  titulo,
  resumen,
  etiquetaEstado,
  observaciones,
  onAgregarAjuste,
  nota,
}: {
  pasa: boolean;
  titulo: string;
  resumen: string;
  etiquetaEstado: string;
  observaciones: ObservacionDictamen[];
  onAgregarAjuste?: (texto: string) => void;
  /** Aclaración bajo el resumen, por ejemplo si el texto cambió después del dictamen. */
  nota?: ReactNode;
}) {
  const tieneObservaciones = observaciones.length > 0;
  const [abierto, setAbierto] = useState(!pasa);
  const [agregadas, setAgregadas] = useState<Record<number, boolean>>({});
  const reducir = useReducedMotion();

  const conteoPorSeveridad = (sev: SeveridadObservacion) => observaciones.filter((o) => o.severidad === sev).length;
  const altas = conteoPorSeveridad("alta");
  const medias = conteoPorSeveridad("media");
  const bajas = conteoPorSeveridad("baja");

  return (
    <div
      className={cn(
        "rounded-2xl border p-4 shadow-sm transition-colors",
        pasa
          ? "border-slate-200 bg-white dark:border-white/10 dark:bg-[#121824]"
          : "border-rose-200/80 bg-rose-50/30 dark:border-rose-500/25 dark:bg-rose-950/15",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <OrbeHugo className="mt-0.5 size-6 shrink-0" />

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                  pasa
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/25"
                    : "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300",
                )}
              >
                {pasa ? <ShieldCheck size={12} className="shrink-0" /> : <ShieldAlert size={12} className="shrink-0" />}
                <span>{etiquetaEstado}</span>
              </span>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Validación automática</span>
              {tieneObservaciones && (
                <div className="flex flex-wrap items-center gap-1">
                  {altas > 0 && (
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums", ESTILO_SEVERIDAD.alta)}>
                      {altas} {altas === 1 ? "alta" : "altas"}
                    </span>
                  )}
                  {medias > 0 && (
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums", ESTILO_SEVERIDAD.media)}>
                      {medias} {medias === 1 ? "media" : "medias"}
                    </span>
                  )}
                  {bajas > 0 && (
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums", ESTILO_SEVERIDAD.baja)}>
                      {bajas} {bajas === 1 ? "baja" : "bajas"}
                    </span>
                  )}
                </div>
              )}
            </div>

            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{titulo}</p>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{resumen}</p>
            {nota && <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">{nota}</p>}
          </div>
        </div>

        {tieneObservaciones && (
          <button
            type="button"
            onClick={() => setAbierto((v) => !v)}
            aria-expanded={abierto}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <span>
              {abierto
                ? "Ocultar detalle"
                : observaciones.length === 1
                  ? "Ver 1 observación"
                  : `Ver ${observaciones.length} observaciones`}
            </span>
            <ChevronDown size={14} className={cn("transition-transform duration-200", abierto && "rotate-180")} />
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {abierto && tieneObservaciones && (
          <motion.ul
            key="observaciones"
            initial={reducir ? { opacity: 1 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={reducir ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: reducir ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="mt-3 space-y-2 overflow-hidden border-t border-slate-200/70 pt-3 dark:border-white/10"
          >
            {observaciones.map((o, i) => {
              const yaAgregada = Boolean(agregadas[i]);
              return (
                <li
                  key={i}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 text-sm dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", ESTILO_SEVERIDAD[o.severidad])}>
                        {o.severidad}
                      </span>
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{o.contexto}</span>
                    </div>
                    <p className="text-slate-800 dark:text-slate-200">{o.detalle}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{o.sugerencia}</p>
                  </div>

                  {onAgregarAjuste && (
                    <button
                      type="button"
                      onClick={() => {
                        onAgregarAjuste(`Sobre ${o.contexto}: ${o.sugerencia}`);
                        setAgregadas((prev) => ({ ...prev, [i]: true }));
                      }}
                      className={cn(
                        "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                        yaAgregada
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-blue-500/40 dark:hover:bg-blue-500/15 dark:hover:text-blue-300",
                      )}
                    >
                      {yaAgregada ? <Check size={12} /> : <Plus size={12} />}
                      {yaAgregada ? "En ajustes" : "Incluir en ajustes"}
                    </button>
                  )}
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
