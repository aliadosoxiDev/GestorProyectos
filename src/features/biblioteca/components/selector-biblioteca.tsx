"use client";

import { SlidersHorizontalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { IconoDocumento } from "@/features/proyectos/components/icono-documento";
import { FASES, FASES_PROYECTO } from "@/features/proyectos/fases";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { OPCIONES, OPCIONES_VINCULACION } from "@/features/proyectos/opciones-vinculacion";
import type { FiltroBiblioteca, FiltroServidor } from "../schemas";

const TODAS = "todas";

export const MODALIDAD_CORTA: Record<string, string> = {
  [MODALIDADES_PROYECTO.oxi_tradicional.nombre]: "OxI ordinaria",
  [MODALIDADES_PROYECTO.oxi_reconstruccion.nombre]: "OxI Reconstrucción",
};

/**
 * Popover unificado para filtrar por modalidad, opción de vinculación, fase y
 * formato sin saturar la barra superior con múltiples controles visibles.
 */
export function SelectorBiblioteca({
  filtro,
  onCambiarFiltro,
  formato,
  formatosDisponibles,
  onCambiarFormato,
  onLimpiarTodo,
}: {
  filtro: FiltroBiblioteca;
  onCambiarFiltro: (cambio: Partial<Record<keyof FiltroServidor, string>>) => void;
  formato: string;
  formatosDisponibles: { nombre: string; extension: string }[];
  onCambiarFormato: (formato: string) => void;
  onLimpiarTodo: () => void;
}) {
  const activos =
    Number(Boolean(filtro.modalidad)) +
    Number(Boolean(filtro.opcion)) +
    Number(Boolean(filtro.fase)) +
    Number(formato !== "todos");

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className={`h-9 rounded-lg px-3 text-xs font-medium shadow-2xs ${
              activos > 0
                ? "border-slate-400 bg-slate-100/80 text-slate-900 dark:border-white/25 dark:bg-white/10 dark:text-white"
                : "bg-white text-slate-700 dark:bg-[#121824] dark:text-slate-200"
            }`}
          />
        }
      >
        <SlidersHorizontalIcon className="size-3.5" />
        <span>Filtros</span>
        {activos > 0 && (
          <span className="ml-0.5 grid size-4 place-items-center rounded-full bg-slate-900 text-[10px] font-semibold tabular-nums text-white dark:bg-white dark:text-slate-900">
            {activos}
          </span>
        )}
      </PopoverTrigger>

      <PopoverContent align="end" side="bottom" sideOffset={8} className="w-80 space-y-4 rounded-xl p-4 sm:w-96">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Filtrar archivos</p>
          {activos > 0 && (
            <button
              type="button"
              onClick={onLimpiarTodo}
              className="cursor-pointer text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Limpiar
            </button>
          )}
        </div>

        <GrupoFiltro titulo="Modalidad">
          <OpcionFiltro activo={!filtro.modalidad} onClick={() => onCambiarFiltro({ modalidad: TODAS })}>
            Todas
          </OpcionFiltro>
          {MODALIDADES.map((m) => (
            <OpcionFiltro
              key={m}
              activo={filtro.modalidad === m}
              title={MODALIDADES_PROYECTO[m].nombre}
              onClick={() => onCambiarFiltro({ modalidad: filtro.modalidad === m ? TODAS : m })}
            >
              {MODALIDAD_CORTA[MODALIDADES_PROYECTO[m].nombre] ?? MODALIDADES_PROYECTO[m].nombre}
            </OpcionFiltro>
          ))}
        </GrupoFiltro>

        <GrupoFiltro titulo="Opción de vinculación">
          <OpcionFiltro activo={!filtro.opcion} onClick={() => onCambiarFiltro({ opcion: TODAS })}>
            Todas
          </OpcionFiltro>
          {OPCIONES.map((o) => (
            <OpcionFiltro
              key={o}
              activo={filtro.opcion === o}
              onClick={() => onCambiarFiltro({ opcion: filtro.opcion === o ? TODAS : o })}
            >
              {OPCIONES_VINCULACION[o].nombre}
            </OpcionFiltro>
          ))}
        </GrupoFiltro>

        <GrupoFiltro titulo="Fase">
          <OpcionFiltro activo={!filtro.fase} onClick={() => onCambiarFiltro({ fase: TODAS })}>
            Todas
          </OpcionFiltro>
          {FASES.map((f) => (
            <OpcionFiltro
              key={f}
              activo={filtro.fase === f}
              onClick={() => onCambiarFiltro({ fase: filtro.fase === f ? TODAS : f })}
            >
              {FASES_PROYECTO[f].nombre}
            </OpcionFiltro>
          ))}
        </GrupoFiltro>

        {formatosDisponibles.length > 1 && (
          <GrupoFiltro titulo="Formato">
            <OpcionFiltro activo={formato === "todos"} onClick={() => onCambiarFormato("todos")}>
              Todos
            </OpcionFiltro>
            {formatosDisponibles.map((f) => (
              <OpcionFiltro
                key={f.nombre}
                activo={formato === f.nombre}
                onClick={() => onCambiarFormato(formato === f.nombre ? "todos" : f.nombre)}
              >
                <IconoDocumento nombre={f.extension} className="size-3.5" />
                <span>{f.nombre}</span>
              </OpcionFiltro>
            ))}
          </GrupoFiltro>
        )}
      </PopoverContent>
    </Popover>
  );
}

function GrupoFiltro({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{titulo}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function OpcionFiltro({
  activo,
  onClick,
  title,
  children,
}: {
  activo: boolean;
  onClick: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={activo}
      onClick={onClick}
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
        activo
          ? "bg-slate-900 text-white shadow-2xs dark:bg-white dark:text-slate-900"
          : "bg-slate-100/80 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900 dark:bg-white/8 dark:text-slate-300 dark:hover:bg-white/15 dark:hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}
