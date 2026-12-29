"use client";

import { Check, ChevronDown, MessageSquarePlus, Plus } from "lucide-react";
import Image from "next/image";
import { createPortal } from "react-dom";
import type { Hilo } from "@/db/schema";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useLugarSelector } from "./cabecera-hugo";
import { TITULO_HILO_PRINCIPAL, tituloConOrigen } from "@/features/conversaciones/hilos";

/** Hoy se lee la hora. Antes, el día. */
function cuando(fecha: Date) {
  const hoy = new Date().toDateString() === fecha.toDateString();
  return fecha.toLocaleString("es-CO", hoy ? { hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short" });
}

/** El título de un chat, con el logo de Claude si se guardó desde allá. */
function TituloChat({ hilo, className }: { hilo: Hilo; className?: string }) {
  const { titulo, deClaude } = tituloConOrigen(hilo);
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", className)}>
      {deClaude && (
        <Image src="/logos-ia/claude.svg" alt="Guardado desde Claude" width={14} height={14} unoptimized className="size-3.5 shrink-0" />
      )}
      <span className="truncate">{titulo}</span>
    </span>
  );
}

/**
 * Selector de hilos del proyecto: el título del abierto, el desplegable para
 * cambiar a otro hilo del equipo y la acción para abrir uno nuevo. Lo pinta el
 * hilo, que sabe cuál está abierto, pero sale en la cabecera del panel para no
 * ocupar otra franja sobre la conversación.
 */
export function SelectorHilos({
  hilos,
  activoId,
  hiloNuevo,
  ocupados,
  etiqueta,
  puedeAbrir,
  onAbrir,
  onNuevo,
}: {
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
  const lugar = useLugarSelector();
  if (!lugar || (hilos.length === 0 && !hiloNuevo)) return null;

  const activo = hilos.find((h) => h.id === activoId);
  const otroOcupado = hilos.some((h) => h.id !== activoId && ocupados.has(h.id));

  return createPortal(
    <>
      <div className="flex min-w-0 items-center">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                aria-label="Cambiar de chat"
                className="flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white"
              />
            }
          >
            {activo && !hiloNuevo ? (
              <TituloChat hilo={activo} />
            ) : (
              <span className="truncate">{hiloNuevo ? "Chat nuevo" : TITULO_HILO_PRINCIPAL}</span>
            )}
            {otroOcupado && (
              <span aria-label="Hugo contesta en otro chat" className="size-1.5 shrink-0 animate-pulse rounded-full bg-blue-600 dark:bg-blue-400" />
            )}
            <ChevronDown size={14} className="shrink-0 text-slate-400 dark:text-slate-500" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Chats del equipo</DropdownMenuLabel>
              {hilos.map((h) => (
                <DropdownMenuItem key={h.id} onClick={() => onAbrir(h.id)} className="gap-2">
                  <TituloChat hilo={h} className="flex-1" />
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
                  Nuevo chat
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {puedeAbrir && hilos.length > 0 && !hiloNuevo && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={onNuevo}
                aria-label="Nuevo chat"
                className="shrink-0 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              />
            }
          >
            <MessageSquarePlus aria-hidden />
          </TooltipTrigger>
          <TooltipContent side="bottom">Nuevo chat</TooltipContent>
        </Tooltip>
      )}
    </>,
    lugar,
  );
}
