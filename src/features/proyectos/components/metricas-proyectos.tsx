"use client";

import { coincideFiltroMetrica, type FiltroMetrica } from "../domain/metricas";
import type { ProyectoResumen } from "../types";

/**
 * Franja de cifras sobre el tablero. Cada una filtra la vista al pulsarla.
 * Va primero lo que espera a una persona, y la tasa de aprobación solo
 * aparece cuando ya hay proyectos decididos.
 */
export function MetricasProyectos({
  proyectos,
  filtroActivo,
  onSeleccionarFiltro,
}: {
  proyectos: ProyectoResumen[];
  filtroActivo: FiltroMetrica | null;
  onSeleccionarFiltro: (filtro: FiltroMetrica | null) => void;
}) {
  const cuenta = (filtro: FiltroMetrica) => proyectos.filter((p) => coincideFiltroMetrica(p, filtro)).length;

  const porRevisar = cuenta("revision");
  const decididos = cuenta("decididos");
  const aprobados = proyectos.filter((p) => p.estado === "aprobado").length;

  const metricas: { id: FiltroMetrica; titulo: string; valor: string; detalle?: string; destacada?: boolean }[] = [
    { id: "revision", titulo: "Esperan revisión humana", valor: String(porRevisar), destacada: porRevisar > 0 },
    { id: "activos", titulo: "Proyectos activos", valor: String(cuenta("activos")) },
    { id: "radicados", titulo: "Radicados", valor: String(cuenta("radicados")) },
  ];
  if (decididos > 0) {
    metricas.push({
      id: "decididos",
      titulo: "Tasa de aprobación",
      valor: `${Math.round((aprobados / decididos) * 100)} %`,
      detalle: `${aprobados} de ${decididos}`,
    });
  }

  return (
    <div role="group" aria-label="Cifras de los proyectos" className="flex flex-wrap gap-2">
      {metricas.map(({ id, titulo, valor, detalle, destacada }) => {
        const activo = filtroActivo === id;
        const tono = activo
          ? "border-azul-marca bg-blue-50/50 ring-2 ring-azul-marca/15 dark:border-azul-claro-marca dark:bg-azul-claro-marca/10 dark:ring-azul-claro-marca/20"
          : destacada
            ? "border-amber-300/80 bg-amber-50/60 hover:border-amber-400 dark:border-amber-500/35 dark:bg-amber-500/[0.06] dark:hover:border-amber-400/50"
            : "border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-[#121824] dark:hover:border-white/20";
        return (
          <button
            key={id}
            type="button"
            aria-pressed={activo}
            onClick={() => onSeleccionarFiltro(activo ? null : id)}
            className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${tono}`}
          >
            {destacada && <span className="size-2 shrink-0 rounded-full bg-amber-500" aria-hidden />}
            <span className="text-base font-semibold text-slate-900 tabular-nums dark:text-slate-100">{valor}</span>
            <span className="font-medium text-slate-600 dark:text-slate-300">{titulo}</span>
            {detalle && <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">{detalle}</span>}
          </button>
        );
      })}
    </div>
  );
}
