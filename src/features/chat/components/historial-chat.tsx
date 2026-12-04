"use client";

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
 * Las conversaciones guardadas de la persona en el proyecto. Se cargan cada
 * vez que se abre la vista, para que la que se acaba de tener ya aparezca
 * arriba.
 */
export function HistorialChat({
  proyectoId,
  activaId,
  pantallaCompleta = false,
  onAbrir,
  onBorrada,
}: {
  proyectoId: string;
  activaId: string;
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
      <p className={cn("flex items-center gap-2 p-4 text-sm", pantallaCompleta ? "text-slate-400" : "text-slate-500")}>
        <Loader2Icon className="size-3.5 animate-spin" aria-hidden />
        Cargando el historial
      </p>
    );
  }

  const ahora = new Date();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <div className={cn("space-y-3", pantallaCompleta && "mx-auto w-full max-w-3xl py-2")}>
        {error && (
          <p
            role="alert"
            className={cn(
              "rounded-md px-3 py-2 text-sm",
              pantallaCompleta ? "border border-red-500/30 bg-red-950/60 text-red-200" : "bg-red-50 text-red-700",
            )}
          >
            {error}
          </p>
        )}
        {items?.length === 0 && (
          <p className={cn("text-sm", pantallaCompleta ? "text-slate-400" : "text-slate-500")}>
            Todavía no tienes conversaciones en este proyecto. Las preguntas que hagas quedan guardadas aquí.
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
                      "flex min-h-10 min-w-0 flex-1 items-center gap-x-3 rounded-lg px-2 py-2 text-left transition-colors disabled:cursor-wait",
                      pantallaCompleta ? "hover:bg-white/8" : "hover:bg-slate-100",
                      activa &&
                        (pantallaCompleta ? "bg-white/12 hover:bg-white/16" : "bg-orange-50 hover:bg-orange-100"),
                    )}
                  >
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate text-sm",
                        pantallaCompleta ? "text-slate-200" : "text-slate-800",
                      )}
                    >
                      {c.titulo}
                    </span>
                    {abriendo === c.id ? (
                      <Loader2Icon className="size-3.5 shrink-0 animate-spin text-slate-400" aria-label="Abriendo" />
                    ) : (
                      <time
                        dateTime={c.actualizada.toISOString()}
                        className="shrink-0 text-xs text-slate-400 tabular-nums"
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
                    className={cn(
                      "text-slate-400 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100",
                      pantallaCompleta ? "hover:bg-white/10 hover:text-red-400" : "hover:text-red-600",
                    )}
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
