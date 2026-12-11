"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { useRealtime } from "inngest/react";
import { cn } from "@/lib/utils";
import { canalHiloIdea, edicionEnVivoSchema, listoEnVivoSchema } from "../canal";
import { tokenHiloIdea } from "../actions";
import type { CampoEditable } from "../edicion";

const TOPICOS = ["edicion", "listo"] as const;

type CambioEnVivo = { campo: string; indice: number | null; texto: string };

export type EdicionEnVivo = {
  cambios: CambioEnVivo[];
  /** Hugo sigue escribiendo: el último cambio lleva el cursor. */
  escribiendo: boolean;
};

const SIN_EDICION: EdicionEnVivo = { cambios: [], escribiendo: false };

/**
 * Los campos del perfil que Hugo está reescribiendo mientras contesta
 * `mensajeId`. Sin mensaje pendiente no se suscribe. Cuando termina, deja el
 * último texto hasta que la página traiga el perfil guardado.
 */
export function useEdicionEnVivo(ideacionId: string, mensajeId: string | null): EdicionEnVivo {
  const canal = useMemo(() => canalHiloIdea(ideacionId), [ideacionId]);
  const token = useCallback(() => tokenHiloIdea(ideacionId), [ideacionId]);
  const { messages } = useRealtime({ channel: canal, topics: TOPICOS, token, historyLimit: 20, enabled: mensajeId !== null });
  if (!mensajeId) return SIN_EDICION;

  let cambios: CambioEnVivo[] = [];
  let listo = false;
  for (const m of messages.all) {
    if (m.topic === "edicion") {
      const dato = edicionEnVivoSchema.safeParse(m.data);
      if (dato.success && dato.data.mensajeId === mensajeId) cambios = dato.data.cambios;
    } else if (m.topic === "listo") {
      listo ||= listoEnVivoSchema.safeParse(m.data).data?.mensajeId === mensajeId;
    }
  }
  return cambios.length > 0 ? { cambios, escribiendo: !listo } : SIN_EDICION;
}

const Contexto = createContext<EdicionEnVivo>(SIN_EDICION);

export const ProveedorEdicion = Contexto.Provider;

/** El campo que Hugo está escribiendo ahora, para llevar la vista hasta él. */
export function campoActivo(edicion: EdicionEnVivo): CambioEnVivo | null {
  return edicion.escribiendo ? (edicion.cambios.at(-1) ?? null) : null;
}

/**
 * Texto de un campo del perfil. Si Hugo lo está reescribiendo, muestra lo que
 * va escribiendo, resaltado y con su cursor al final.
 */
export function CampoVivo({ campo, indice = null, children }: { campo: CampoEditable; indice?: number | null; children: ReactNode }) {
  const edicion = useContext(Contexto);
  const reducir = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const cambio = edicion.cambios.find((c) => c.campo === campo && c.indice === indice);
  const activo = cambio !== undefined && campoActivo(edicion) === cambio;

  // Lleva la vista al campo cuando Hugo empieza a escribirlo, no en cada letra.
  useEffect(() => {
    if (activo) ref.current?.scrollIntoView({ block: "center", behavior: reducir ? "auto" : "smooth" });
  }, [activo, reducir]);

  if (!cambio) return <>{children}</>;
  return (
    <span
      ref={ref}
      aria-live="polite"
      aria-busy={activo}
      className="rounded-sm bg-blue-100/70 box-decoration-clone px-0.5 ring-1 ring-blue-200/80 transition-colors dark:bg-blue-500/15 dark:ring-blue-500/30"
    >
      {cambio.texto}
      {activo && <CursorHugo parpadea={!reducir} />}
    </span>
  );
}

/** Cursor de Hugo, con su nombre encima como en un editor compartido. */
function CursorHugo({ parpadea }: { parpadea: boolean }) {
  return (
    <span aria-hidden="true" className="relative ml-px inline-block h-[1.1em] w-[2px] translate-y-[0.2em] bg-blue-600 dark:bg-blue-400">
      <span
        className={cn(
          "absolute -top-[1.05rem] left-0 rounded-sm rounded-bl-none bg-blue-600 px-1 py-px text-[9px] leading-none font-semibold whitespace-nowrap text-white dark:bg-blue-500",
          parpadea && "animate-pulse",
        )}
      >
        Hugo
      </span>
    </span>
  );
}
