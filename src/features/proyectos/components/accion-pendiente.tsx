import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { SyntheticEvent } from "react";
import { cn } from "@/lib/utils";
import { pendienteDelEquipo } from "../domain/accesos-carpeta";
import { rutaEscritorio } from "../domain/escritorio";
import { nombreVisible } from "../domain/identidad";
import type { ProyectoResumen } from "../types";

const sinArrastre = (e: SyntheticEvent) => e.stopPropagation();

/**
 * Lo que espera al equipo en un proyecto, como enlace directo a donde se
 * resuelve. Es la única señal ámbar de la página. No levanta la tarjeta ni se
 * arrastra como enlace: un clic con el pulso movido también abre.
 */
export function AccionPendiente({ proyecto, className }: { proyecto: ProyectoResumen; className?: string }) {
  const pendiente = pendienteDelEquipo(proyecto);
  if (!pendiente) return null;
  return (
    <Link
      href={rutaEscritorio(proyecto.id, pendiente.carpeta, pendiente.pieza)}
      draggable={false}
      onMouseDown={sinArrastre}
      onTouchStart={sinArrastre}
      className={cn(
        "flex w-fit max-w-full select-none items-center gap-1.5 bg-amber-100 font-semibold text-amber-900 transition-colors outline-none hover:bg-amber-200 focus-visible:ring-2 focus-visible:ring-ring dark:bg-amber-400/15 dark:text-amber-200 dark:hover:bg-amber-400/25",
        className,
      )}
    >
      <span className="truncate">{pendiente.etiqueta}</span>
      <span className="sr-only"> de {nombreVisible(proyecto)}</span>
      <ArrowRight className="size-3.5 shrink-0" aria-hidden />
    </Link>
  );
}
