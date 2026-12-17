import type { ReactNode } from "react";
import { CabeceraFija } from "@/components/layout/cabecera-fija";

/**
 * Bloque con título y para qué sirve, dentro de la página de una etapa. El
 * título queda fijo arriba mientras se recorre su contenido, como en los pasos.
 */
export function SeccionEtapa({
  id,
  titulo,
  descripcion,
  children,
}: {
  id: string;
  titulo: string;
  descripcion: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className="scroll-mt-6 space-y-3">
      <CabeceraFija>
        <h2 id={`${id}-titulo`} className="text-lg leading-tight font-semibold text-slate-900 dark:text-slate-100">
          {titulo}
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{descripcion}</p>
      </CabeceraFija>
      {children}
    </section>
  );
}
