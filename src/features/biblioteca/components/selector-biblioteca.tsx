"use client";

import { CheckIcon, ChevronDownIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FASES, FASES_PROYECTO } from "@/features/catalogos/fases";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES, OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import type { OrigenBiblioteca } from "../domain/categorias";
import type { FiltroBiblioteca, FiltroServidor } from "../schemas";

const TODAS = "todas";

export const MODALIDAD_CORTA: Record<string, string> = {
  [MODALIDADES_PROYECTO.oxi_tradicional.nombre]: "OxI ordinaria",
  [MODALIDADES_PROYECTO.oxi_reconstruccion.nombre]: "OxI Reconstrucción",
};

export const ORIGEN_CORTO: Record<OrigenBiblioteca, string> = {
  externa: "Normativa y externos",
  propia: "Aliados Oxi",
};

type OpcionMenu = {
  valor: string;
  etiqueta: string;
  icono?: ReactNode;
};

/**
 * Barra de chips de filtro al estilo de Google Drive: cada dimensión se abre
 * como un menú desplegable compacto y al activarse toma tono azul con botón
 * directo para limpiarlo.
 */
export function SelectorBiblioteca({
  filtro,
  origen,
  formato,
  formatosDisponibles,
  enCarpeta,
  onCambiarFiltro,
  onCambiarOrigen,
  onCambiarFormato,
  onLimpiarTodo,
}: {
  filtro: FiltroBiblioteca;
  origen: "todos" | OrigenBiblioteca;
  formato: string;
  formatosDisponibles: { nombre: string; extension: string }[];
  enCarpeta: boolean;
  onCambiarFiltro: (cambio: Partial<Record<keyof FiltroServidor, string>>) => void;
  onCambiarOrigen: (origen: "todos" | OrigenBiblioteca) => void;
  onCambiarFormato: (formato: string) => void;
  onLimpiarTodo: () => void;
}) {
  const hayFiltros =
    Boolean(filtro.modalidad || filtro.opcion || filtro.fase) ||
    formato !== "todos" ||
    (!enCarpeta && origen !== "todos");

  return (
    <div className="flex flex-wrap items-center gap-2">
      {!enCarpeta && (
        <ChipFiltroDrive
          etiqueta="Origen"
          valor={origen === "todos" ? undefined : origen}
          etiquetaActiva={origen === "todos" ? undefined : ORIGEN_CORTO[origen]}
          opciones={[
            { valor: "todos", etiqueta: "Todos" },
            { valor: "externa", etiqueta: ORIGEN_CORTO.externa },
            { valor: "propia", etiqueta: ORIGEN_CORTO.propia },
          ]}
          onElegir={(v) => onCambiarOrigen(v as "todos" | OrigenBiblioteca)}
          onLimpiar={() => onCambiarOrigen("todos")}
        />
      )}

      {formatosDisponibles.length > 1 && (
        <ChipFiltroDrive
          etiqueta="Tipo"
          valor={formato === "todos" ? undefined : formato}
          etiquetaActiva={formato === "todos" ? undefined : formato}
          opciones={[
            { valor: "todos", etiqueta: "Todos" },
            ...formatosDisponibles.map((f) => ({
              valor: f.nombre,
              etiqueta: f.nombre,
              icono: <IconoDocumento nombre={f.extension} className="size-3.5" />,
            })),
          ]}
          onElegir={onCambiarFormato}
          onLimpiar={() => onCambiarFormato("todos")}
        />
      )}

      <ChipFiltroDrive
        etiqueta="Modalidad"
        valor={filtro.modalidad}
        etiquetaActiva={
          filtro.modalidad
            ? (MODALIDAD_CORTA[MODALIDADES_PROYECTO[filtro.modalidad].nombre] ??
              MODALIDADES_PROYECTO[filtro.modalidad].nombre)
            : undefined
        }
        opciones={[
          { valor: TODAS, etiqueta: "Todas" },
          ...MODALIDADES.map((m) => ({
            valor: m,
            etiqueta: MODALIDAD_CORTA[MODALIDADES_PROYECTO[m].nombre] ?? MODALIDADES_PROYECTO[m].nombre,
          })),
        ]}
        onElegir={(v) => onCambiarFiltro({ modalidad: v })}
        onLimpiar={() => onCambiarFiltro({ modalidad: TODAS })}
      />

      <ChipFiltroDrive
        etiqueta="Vinculación"
        valor={filtro.opcion}
        etiquetaActiva={filtro.opcion ? OPCIONES_VINCULACION[filtro.opcion].nombre : undefined}
        opciones={[
          { valor: TODAS, etiqueta: "Todas" },
          ...OPCIONES.map((o) => ({
            valor: o,
            etiqueta: OPCIONES_VINCULACION[o].nombre,
          })),
        ]}
        onElegir={(v) => onCambiarFiltro({ opcion: v })}
        onLimpiar={() => onCambiarFiltro({ opcion: TODAS })}
      />

      <ChipFiltroDrive
        etiqueta="Fase"
        valor={filtro.fase}
        etiquetaActiva={filtro.fase ? FASES_PROYECTO[filtro.fase].nombre : undefined}
        opciones={[
          { valor: TODAS, etiqueta: "Todas" },
          ...FASES.map((f) => ({
            valor: f,
            etiqueta: FASES_PROYECTO[f].nombre,
          })),
        ]}
        onElegir={(v) => onCambiarFiltro({ fase: v })}
        onLimpiar={() => onCambiarFiltro({ fase: TODAS })}
      />

      {hayFiltros && (
        <button
          type="button"
          onClick={onLimpiarTodo}
          className="cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
        >
          Limpiar filtros
        </button>
      )}
    </div>
  );
}

function ChipFiltroDrive({
  etiqueta,
  valor,
  etiquetaActiva,
  opciones,
  onElegir,
  onLimpiar,
}: {
  etiqueta: string;
  valor: string | undefined;
  etiquetaActiva: string | undefined;
  opciones: OpcionMenu[];
  onElegir: (valor: string) => void;
  onLimpiar: () => void;
}) {
  const activo = Boolean(valor && etiquetaActiva);

  return (
    <div
      className={`inline-flex h-8 items-center overflow-hidden rounded-lg border text-xs font-medium transition-colors ${
        activo
          ? "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-400/30 dark:bg-blue-500/15 dark:text-blue-200"
          : "border-slate-300/80 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-[#121824] dark:text-slate-200 dark:hover:bg-white/5"
      }`}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              className="inline-flex h-full cursor-pointer items-center gap-1.5 px-2.5 outline-none focus-visible:bg-slate-100 dark:focus-visible:bg-white/10"
            />
          }
        >
          <span>{etiquetaActiva ?? etiqueta}</span>
          <ChevronDownIcon className="size-3.5 opacity-70" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-52">
          {opciones.map((op) => {
            const marcada = valor ? op.valor === valor : op.valor === "todos" || op.valor === TODAS;
            return (
              <DropdownMenuItem key={op.valor} onClick={() => onElegir(op.valor)}>
                {op.icono}
                <span className="flex-1 truncate">{op.etiqueta}</span>
                {marcada && <CheckIcon className="size-3.5 text-azul-marca dark:text-azul-claro-marca" />}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>

      {activo && (
        <button
          type="button"
          onClick={onLimpiar}
          aria-label={`Quitar filtro de ${etiqueta}`}
          className="inline-flex h-full cursor-pointer items-center border-l border-blue-200/80 px-1.5 text-blue-700 transition-colors hover:bg-blue-100/80 dark:border-blue-400/20 dark:text-blue-200 dark:hover:bg-blue-500/25"
        >
          <XIcon className="size-3.5" />
        </button>
      )}
    </div>
  );
}
