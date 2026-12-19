"use client";

import { Check, ChevronDown, MessagesSquare, Plus } from "lucide-react";
import type { Hilo } from "@/db/schema";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MemoriaProyecto } from "./memoria-proyecto";
import { EnCabeceraHugo } from "./cabecera-hugo";
import { cn } from "@/lib/utils";
import { TITULO_HILO_PRINCIPAL } from "@/features/conversaciones/hilos";

/** Hoy se lee la hora. Antes, el día. */
function cuando(fecha: Date) {
  const hoy = new Date().toDateString() === fecha.toDateString();
  return fecha.toLocaleString("es-CO", hoy ? { hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short" });
}

/**
 * Los hilos del proyecto, como los chats de un proyecto de Claude:
 * el que está abierto, la lista para cambiar a otro y el botón para abrir uno
 * nuevo. Los hilos son del equipo: todos ven los mismos.
 */
export function SelectorHilos({
  proyectoId,
  hilos,
  activoId,
  hiloNuevo,
  ocupados,
  etiqueta,
  puedeAbrir,
  onAbrir,
  onNuevo,
}: {
  proyectoId: string;
  hilos: Hilo[];
  activoId: string | null;
  /** El abierto todavía no tiene mensajes: se crea al escribir. */
  hiloNuevo: boolean;
  /** Hilos donde Hugo está contestando. */
  ocupados: ReadonlySet<string>;
  /** Una marca corta junto al título, por ejemplo la etapa en que se abrió un hilo de otra etapa. */
  etiqueta?: (hilo: Hilo) => string | null;
  /** Se pueden abrir hilos nuevos: hay una idea propuesta y la etapa está abierta. */
  puedeAbrir: boolean;
  onAbrir: (id: string) => void;
  onNuevo: () => void;
}) {
  const activo = hilos.find((h) => h.id === activoId);
  const titulo = hiloNuevo ? "Hilo nuevo" : (activo?.titulo ?? TITULO_HILO_PRINCIPAL);
  const otroOcupado = hilos.some((h) => h.id !== activoId && ocupados.has(h.id));

  const controles = (
    <>
      {(hilos.length > 0 || hiloNuevo) && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/5"
              />
            }
          >
            <MessagesSquare size={13} className="shrink-0 text-slate-400" aria-hidden />
            <span className="truncate">{titulo}</span>
            {otroOcupado && (
              <span aria-label="Hugo contesta en otro hilo" className="size-1.5 shrink-0 animate-pulse rounded-full bg-blue-600 dark:bg-blue-400" />
            )}
            <ChevronDown size={13} className="shrink-0 text-slate-400" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Hilos del equipo</DropdownMenuLabel>
              {hilos.map((h) => (
                <DropdownMenuItem key={h.id} onClick={() => onAbrir(h.id)} className="gap-2">
                  <span className="min-w-0 flex-1 truncate">{h.titulo}</span>
                  {etiqueta?.(h) && <span className="shrink-0 text-[10px] text-slate-400 dark:text-slate-500">{etiqueta(h)}</span>}
                  {ocupados.has(h.id) && (
                    <span aria-label="Hugo está contestando" className="size-1.5 shrink-0 animate-pulse rounded-full bg-blue-600 dark:bg-blue-400" />
                  )}
                  <time
                    dateTime={h.updatedAt.toISOString()}
                    suppressHydrationWarning
                    className="shrink-0 text-[10px] text-slate-400 dark:text-slate-500"
                  >
                    {cuando(h.updatedAt)}
                  </time>
                  <Check size={13} className={cn("shrink-0", h.id === activoId && !hiloNuevo ? "opacity-100" : "opacity-0")} aria-hidden />
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            {puedeAbrir && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={onNuevo} disabled={hiloNuevo}>
                  <Plus size={13} aria-hidden />
                  Nuevo hilo
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <MemoriaProyecto key={proyectoId} proyectoId={proyectoId} />
      {puedeAbrir && hilos.length > 0 && (
        <button
          type="button"
          onClick={onNuevo}
          disabled={hiloNuevo}
          aria-label="Nuevo hilo"
          title="Nuevo hilo"
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:cursor-default disabled:opacity-40 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-100"
        >
          <Plus size={14} />
        </button>
      )}
    </>
  );

  // En el panel de Hugo va en la cabecera, como el historial de Consultas, y no gasta una fila.
  return (
    <EnCabeceraHugo
      enLinea={<div className="flex items-center gap-1 border-b border-slate-200/80 px-3 py-1.5 dark:border-white/10">{controles}</div>}
    >
      {controles}
    </EnCabeceraHugo>
  );
}
