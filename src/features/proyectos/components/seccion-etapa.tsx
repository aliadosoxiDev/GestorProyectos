import type { ReactNode } from "react";

/** Bloque con título y para qué sirve, dentro de la página de una etapa. */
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
    <section id={id} aria-labelledby={`${id}-titulo`} className="scroll-mt-6 space-y-4">
      <div>
        <h2 id={`${id}-titulo`} className="text-lg leading-tight font-semibold">
          {titulo}
        </h2>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{descripcion}</p>
      </div>
      {children}
    </section>
  );
}
