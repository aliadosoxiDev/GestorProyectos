"use client";

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  ListChecks,
  Sparkles,
} from "lucide-react";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { cn } from "@/lib/utils";
import type { PlanListado } from "../data/listar-certificados";
import { CruceDeActivos } from "./cruce-de-activos";

/**
 * Tarjeta del anexo compartido y su sustento: separa el archivo Excel,
 * el resumen de análisis de Hugo, la ficha maestra y los avisos de fuentes
 * en bloques plegables para evitar muros de texto y desbordes.
 */
export function ResumenPlan({
  proyectoId,
  plan,
  porConfirmar,
}: {
  proyectoId: string;
  plan: PlanListado;
  porConfirmar: boolean;
}) {
  const [fichaAbierta, setFichaAbierta] = useState(false);
  const [resumenAbierto, setResumenAbierto] = useState(false);
  const [avisosAbiertos, setAvisosAbiertos] = useState(false);

  if (plan.estado === "pendiente" || plan.estado === "redactando") return null;

  const tieneId = plan.fichaMaestra?.datos.some((d) => d.campo === "ID MGA");
  const avisosVisibles = plan.avisos.filter(
    (a) =>
      // El ID ya se resolvió con la ficha del proyecto o lo puso el equipo.
      !(tieneId && /\bID MGA\b/.test(a)) &&
      (
      !plan.fichaMaestra?.seleccion?.aprobadas ||
      !/^Falta sustentar el dato de la ficha maestra “(Nombre del proyecto|ID MGA)”/.test(a)),
  );
  const datosMaestros = plan.fichaMaestra?.datos ?? [];
  const filasAnexo = plan.fichaMaestra?.filasAnexo ?? null;
  const resumenLargo = (plan.resumen?.length ?? 0) > 260;

  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs dark:border-white/10 dark:bg-white/[0.03]">
      {/* Cabecera del Anexo Excel */}
      <div className="flex flex-wrap items-center gap-3.5 bg-gradient-to-r from-emerald-50/70 via-white to-white px-4 py-3.5 dark:from-emerald-500/[0.08] dark:via-transparent dark:to-transparent">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-500/15 dark:text-emerald-300">
          <FileSpreadsheet size={19} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 break-words text-sm font-semibold text-slate-900 dark:text-slate-100">
              {plan.anexo?.nombre.replace(/\.xlsx$/i, "") ?? "Anexo del proyecto"}
            </h3>
            {filasAnexo !== null && (
              <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {filasAnexo} {filasAnexo === 1 ? "fila" : "filas"}
              </span>
            )}
          </div>
          {plan.estado === "fallido" && plan.error === DETENIDO_POR_EL_EQUIPO ? (
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">El equipo detuvo la preparación del paquete. Vuelve a pedirla cuando quieras.</p>
          ) : plan.estado === "fallido" ? (
            <p className="mt-1 flex items-start gap-1.5 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle size={13} className="mt-0.5 shrink-0" />
              <span className="min-w-0 break-words">
                Hugo no pudo preparar el paquete. {plan.error ?? ""}
              </span>
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {plan.anexo
                ? "Relación compartida por todos los documentos. La entidad la valida en la última columna."
                : "Revisa las fuentes y prepara una nueva propuesta."}
            </p>
          )}
          {plan.fichaMaestra?.filtroAnexo && (
            <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">No entran todas las filas del libro, solo estas. {plan.fichaMaestra.filtroAnexo}.</p>
          )}
        </div>
        {plan.anexo && (
          <a
            href={`/api/proyectos/${proyectoId}/documentos/${plan.anexo.id}`}
            title={`Descargar ${plan.anexo.nombre}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-emerald-800 shadow-2xs transition-colors hover:bg-emerald-50 dark:border-emerald-400/25 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/20"
          >
            <Download size={13} />
            Descargar Excel
          </a>
        )}
      </div>

      {/* Barra de controles plegables para Ficha maestra, Análisis de Hugo y Avisos */}
      {(datosMaestros.length > 0 || !!plan.fichaMaestra?.cruces?.length || !!plan.fichaMaestra?.pendientes?.length || plan.resumen || avisosVisibles.length > 0) && (
        <div className="divide-y divide-slate-200/70 border-t border-slate-200/70 dark:divide-white/8 dark:border-white/8">
          {/* Análisis de Hugo */}
          {plan.resumen && (
            <div className="px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Sparkles size={13} className="shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>Resumen del análisis de Hugo</span>
                </div>
                {(resumenLargo || !porConfirmar) && (
                  <button
                    type="button"
                    onClick={() => setResumenAbierto((v) => !v)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-500/15"
                  >
                    {resumenAbierto ? "Ver menos" : porConfirmar ? "Leer completo" : "Ver"}
                    <ChevronDown
                      size={13}
                      className={cn("transition-transform duration-200", resumenAbierto && "rotate-180")}
                    />
                  </button>
                )}
              </div>
              {(porConfirmar || resumenAbierto) && (
                <p
                  className={cn(
                    "mt-1.5 min-w-0 break-words [overflow-wrap:anywhere] text-xs leading-relaxed text-slate-600 dark:text-slate-300",
                    !resumenAbierto && resumenLargo && "line-clamp-3",
                  )}
                >
                  {plan.resumen}
                </p>
              )}
            </div>
          )}

          {!!plan.fichaMaestra?.pendientes?.length && (
            <details className="group px-4 py-2.5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <span className="flex items-center gap-2">
                  <ListChecks size={13} className="shrink-0 text-slate-500 dark:text-slate-400" />
                  Pendientes de todo el proyecto
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">{plan.fichaMaestra.pendientes.length}</span>
                </span>
                <ChevronDown size={15} className="shrink-0 text-slate-400 transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {plan.fichaMaestra.pendientes.map((p) => (
                  <li key={p} className="break-words [overflow-wrap:anywhere]">
                    {p}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {!!plan.fichaMaestra?.cruces?.length && <CruceDeActivos cruces={plan.fichaMaestra.cruces} />}

          {/* Ficha maestra y fuentes */}
          {datosMaestros.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setFichaAbierta((v) => !v)}
                aria-expanded={fichaAbierta}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Database size={13} className="shrink-0 text-slate-500 dark:text-slate-400" />
                  Ficha maestra y fuentes
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">
                    {datosMaestros.length}
                  </span>
                </span>
                <ChevronDown
                  size={15}
                  className={cn(
                    "shrink-0 text-slate-400 transition-transform duration-200",
                    fichaAbierta && "rotate-180",
                  )}
                />
              </button>
              {fichaAbierta && (
                <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-3 dark:border-white/5 dark:bg-white/[0.015]">
                  <dl className="grid gap-2.5 sm:grid-cols-2">
                    {datosMaestros.map((d) => {
                      const ubicacionDistinta =
                        d.ubicacion.trim() &&
                        d.ubicacion.trim().toLowerCase() !== d.fuente.trim().toLowerCase();
                      return (
                        <div
                          key={`${d.campo}|${d.fuente}|${d.valor}`}
                          className="min-w-0 rounded-xl border border-slate-200/70 bg-white p-3 dark:border-white/8 dark:bg-white/[0.03]"
                        >
                          <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            {d.campo}
                          </dt>
                          <dd className="mt-1 min-w-0 break-words [overflow-wrap:anywhere] text-xs font-medium text-slate-800 dark:text-slate-100">
                            {d.valor}
                          </dd>
                          <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <FileText size={11} className="mt-0.5 shrink-0 text-slate-400" />
                            <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                              {ubicacionDistinta ? `${d.fuente}, ${d.ubicacion}` : d.fuente}
                            </span>
                          </p>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              )}
            </div>
          )}

          {/* Avisos de fuentes y cruces */}
          {avisosVisibles.length > 0 && (
            <div className="bg-amber-50/40 dark:bg-amber-500/[0.04]">
              <button
                type="button"
                onClick={() => setAvisosAbiertos((v) => !v)}
                aria-expanded={avisosAbiertos}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-amber-50/80 dark:hover:bg-amber-500/[0.08]"
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
                  <AlertTriangle size={13} className="shrink-0 text-amber-600 dark:text-amber-400" />
                  Observaciones de fuentes por revisar
                  <span className="tabular-nums">
                    {avisosVisibles.length}
                  </span>
                </span>
                <ChevronDown
                  size={15}
                  className={cn(
                    "shrink-0 text-amber-600/70 transition-transform duration-200 dark:text-amber-300/70",
                    avisosAbiertos && "rotate-180",
                  )}
                />
              </button>
              {avisosAbiertos && (
                <ul className="space-y-1.5 border-t border-amber-200/50 px-4 py-3 text-xs text-amber-900 dark:border-amber-400/15 dark:text-amber-200">
                  {avisosVisibles.map((a) => (
                    <li key={a} className="flex items-start gap-2">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-amber-500" />
                      <span className="min-w-0 break-words [overflow-wrap:anywhere] leading-relaxed">{a}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
