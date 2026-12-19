"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { Loader2Icon, Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { eliminarConversacion, listarConversaciones } from "../actions";
import type { ResumenConversacion } from "../types";

const hora = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit" });
const diaMes = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short" });
const diaMesAnio = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric" });

/** Hoy se lee la hora. Antes, el día, y el año solo si no es el actual. */
function cuando(fecha: Date, ahora: Date) {
  if (fecha.toDateString() === ahora.toDateString()) return hora.format(fecha);
  return fecha.getFullYear() === ahora.getFullYear() ? diaMes.format(fecha) : diaMesAnio.format(fecha);
}

/**
 * Las conversaciones guardadas de la persona en cartera (`proyectoId` null) o
 * sus consultas anteriores de un proyecto, de cuando el proyecto tenía chat de
 * Consultas. Se cargan cada vez que se abre la vista, para que la que se acaba
 * de tener ya aparezca arriba.
 */
export function HistorialChat({
  proyectoId,
  activaId,
  enCurso,
  pantallaCompleta = false,
  onAbrir,
  onBorrada,
}: {
  proyectoId: string | null;
  activaId: string;
  /** Conversaciones con una respuesta llegando en este momento. */
  enCurso: ReadonlySet<string>;
  pantallaCompleta?: boolean;
  /** Resuelve cuando la conversación ya se cargó en el chat. */
  onAbrir: (id: string) => Promise<void>;
  onBorrada: (id: string) => void;
}) {
  const [items, setItems] = useState<ResumenConversacion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abriendo, setAbriendo] = useState<string | null>(null);
  const [borrando, setBorrando] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    listarConversaciones(proyectoId)
      .then((lista) => {
        if (vigente) setItems(lista);
      })
      .catch(() => {
        if (vigente) setError("No se pudo cargar el historial. Intenta de nuevo.");
      });
    return () => {
      vigente = false;
    };
  }, [proyectoId]);

  const abrir = async (id: string) => {
    if (abriendo) return;
    setAbriendo(id);
    setError(null);
    try {
      await onAbrir(id);
    } catch {
      setError("No se pudo abrir esa conversación.");
    } finally {
      setAbriendo(null);
    }
  };

  const borrar = async (c: ResumenConversacion) => {
    if (borrando || !window.confirm(`¿Borrar la conversación "${c.titulo}"?`)) return;
    setBorrando(c.id);
    setError(null);
    try {
      await eliminarConversacion(c.id);
      setItems((lista) => lista?.filter((x) => x.id !== c.id) ?? null);
      onBorrada(c.id);
    } catch {
      setError("No se pudo borrar esa conversación.");
    } finally {
      setBorrando(null);
    }
  };

  if (items === null && !error) {
    return (
      <div role="status" className="min-h-0 flex-1 overflow-hidden p-4">
        <span className="sr-only">Cargando el historial</span>
        <div className={cn("space-y-0.5", pantallaCompleta && "mx-auto w-full max-w-3xl py-2")}>
          {["70%", "86%", "55%", "74%", "64%"].map((width) => (
            <div key={width} className="flex h-9 items-center">
              <Skeleton className="h-3.5" style={{ width }} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const ahora = new Date();

  return (
    <div className="scroll-sutil min-h-0 flex-1 overflow-y-auto p-4">
      <div className={cn("space-y-3", pantallaCompleta && "mx-auto w-full max-w-3xl py-2")}>
        {error && (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/60 dark:text-red-200">
            {error}
          </p>
        )}
        {items?.length === 0 && (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {proyectoId
              ? "No tienes consultas anteriores en este proyecto."
              : "Todavía no tienes conversaciones sobre la cartera. Las preguntas que hagas quedan guardadas aquí."}
          </p>
        )}
        {items && items.length > 0 && (
          <ul className="-mx-2 space-y-0.5">
            {items.map((c) => {
              const activa = c.id === activaId;
              return (
                <li key={c.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void abrir(c.id)}
                    aria-current={activa ? "true" : undefined}
                    disabled={abriendo !== null}
                    className={cn(
                      "flex min-h-10 min-w-0 flex-1 items-center gap-x-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-slate-100 disabled:cursor-wait dark:hover:bg-white/8",
                      activa && "bg-slate-100 hover:bg-slate-200/70 dark:bg-white/12 dark:hover:bg-white/16",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate text-sm text-slate-800 dark:text-slate-200">{c.titulo}</span>
                    {abriendo === c.id ? (
                      <Loader2Icon className="size-3.5 shrink-0 animate-spin text-slate-500 dark:text-slate-400" aria-label="Abriendo" />
                    ) : enCurso.has(c.id) ? (
                      <span className="flex shrink-0 items-center gap-x-1.5 text-xs text-blue-700 dark:text-blue-300">
                        <Loader2Icon className="size-3.5 animate-spin" aria-hidden />
                        Respondiendo
                      </span>
                    ) : (
                      <time
                        dateTime={c.actualizada.toISOString()}
                        className="shrink-0 text-xs text-slate-500 tabular-nums dark:text-slate-400"
                      >
                        {cuando(c.actualizada, ahora)}
                      </time>
                    )}
                  </button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => void borrar(c)}
                    disabled={borrando !== null}
                    aria-label={`Borrar la conversación "${c.titulo}"`}
                    title="Borrar conversación"
                    className="text-slate-400 hover:bg-slate-100 hover:text-red-600 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 dark:hover:bg-white/10 dark:hover:text-red-400"
                  >
                    {borrando === c.id ? <Loader2Icon className="animate-spin" /> : <Trash2Icon />}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
