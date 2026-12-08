"use client";

import { CheckCircle2, FolderKanban, Send, UserCheck } from "lucide-react";
import type { EstadoProyecto } from "@/db/schema";
import type { ProyectoResumen } from "../types";

export type FiltroMetrica = "activos" | "revision" | "radicados" | "decididos";

const CERRADOS: readonly EstadoProyecto[] = ["aprobado", "rechazado"];
const RADICADOS: readonly EstadoProyecto[] = ["radicado", ...CERRADOS];

export function coincideFiltroMetrica(proyecto: ProyectoResumen, filtro: FiltroMetrica): boolean {
  switch (filtro) {
    case "activos":
      return !CERRADOS.includes(proyecto.estado);
    case "revision":
      return proyecto.estado === "en_revision";
    case "radicados":
      return RADICADOS.includes(proyecto.estado);
    case "decididos":
      return CERRADOS.includes(proyecto.estado);
  }
}

/** Cifras de cabecera del tablero, calculadas sobre la misma lista que pinta las columnas. */
export function MetricasProyectos({
  proyectos,
  filtroActivo = null,
  onSeleccionarFiltro,
}: {
  proyectos: ProyectoResumen[];
  filtroActivo?: FiltroMetrica | null;
  onSeleccionarFiltro?: (filtro: FiltroMetrica | null) => void;
}) {
  const cuenta = (estados: readonly EstadoProyecto[]) => proyectos.filter((p) => estados.includes(p.estado)).length;

  const activos = proyectos.length - cuenta(CERRADOS);
  const porRevisar = cuenta(["en_revision"]);
  const radicados = cuenta(RADICADOS);
  const aprobados = cuenta(["aprobado"]);
  const decididos = cuenta(CERRADOS);

  const metricas = [
    {
      id: "activos" as const,
      titulo: "Proyectos activos",
      valor: String(activos),
      detalle: `${proyectos.length} en total`,
      Icono: FolderKanban,
      destacada: false,
      sinDatos: false,
    },
    {
      id: "revision" as const,
      titulo: "Esperan revisión humana",
      valor: String(porRevisar),
      detalle: porRevisar > 0 ? "Evaluaciones listas para aprobar" : "Nada pendiente",
      Icono: UserCheck,
      destacada: porRevisar > 0,
      sinDatos: false,
    },
    {
      id: "radicados" as const,
      titulo: "Radicados",
      valor: String(radicados),
      detalle: `${cuenta(["listo"])} listos para radicar`,
      Icono: Send,
      destacada: false,
      sinDatos: false,
    },
    {
      id: "decididos" as const,
      titulo: "Tasa de aprobación",
      valor: decididos > 0 ? `${Math.round((aprobados / decididos) * 100)} %` : "Sin cierres",
      detalle: decididos > 0 ? `${aprobados} de ${decididos} decididos` : "Ningún proyecto decidido aún",
      Icono: CheckCircle2,
      destacada: false,
      sinDatos: decididos === 0,
    },
  ];

  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {metricas.map(({ id, titulo, valor, detalle, Icono, destacada, sinDatos }) => {
        const activo = filtroActivo === id;
        const interactiva = Boolean(onSeleccionarFiltro);
        const tonoTarjeta = activo
          ? "border-azul-marca bg-blue-50/50 ring-2 ring-azul-marca/15 dark:border-azul-claro-marca dark:bg-azul-claro-marca/10 dark:ring-azul-claro-marca/20"
          : destacada
            ? "border-amber-300/80 bg-amber-50/40 hover:border-amber-400 dark:border-amber-500/35 dark:bg-amber-500/[0.06] dark:hover:border-amber-400/50"
            : "border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-[#121824] dark:hover:border-white/20";

        const contenido = (
          <>
            <dt className="flex w-full items-center justify-between gap-2 text-[13px] font-medium text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5 truncate">
                {destacada && <span className="size-2 shrink-0 rounded-full bg-amber-500" aria-hidden />}
                {titulo}
              </span>
              <Icono
                className={`size-4 shrink-0 ${
                  activo
                    ? "text-azul-marca dark:text-azul-claro-marca"
                    : destacada
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-slate-400 dark:text-slate-500"
                }`}
                aria-hidden
              />
            </dt>
            <dd
              className={`mt-1.5 tabular-nums ${
                sinDatos
                  ? "text-lg font-medium text-slate-500 dark:text-slate-400"
                  : "text-2xl font-semibold text-slate-900 dark:text-slate-100"
              }`}
            >
              {valor}
            </dd>
            <dd className="mt-0.5 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="truncate">{detalle}</span>
              {activo && (
                <span className="shrink-0 font-medium text-azul-marca dark:text-azul-claro-marca">Filtrado</span>
              )}
            </dd>
          </>
        );

        if (!interactiva) {
          return (
            <div key={id} className={`rounded-lg border p-3.5 transition-colors ${tonoTarjeta}`}>
              {contenido}
            </div>
          );
        }

        return (
          <div key={id}>
            <button
              type="button"
              aria-pressed={activo}
              onClick={() => onSeleccionarFiltro?.(activo ? null : id)}
              className={`flex h-full w-full flex-col rounded-lg border p-3.5 text-left transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring ${tonoTarjeta}`}
            >
              {contenido}
            </button>
          </div>
        );
      })}
    </dl>
  );
}
