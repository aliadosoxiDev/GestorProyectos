import type { ReactNode } from "react";
import type { PasoAgente } from "@/db/schema";

/** Qué pasos ejecutaron código que falló, en el orden de los pasos. */
export const codigoConError = (pasos: readonly PasoAgente[]) => pasos.map((p) => p.tipo === "codigo" && p.ok === false);

/**
 * El código que Hugo corrió en cada paso, para desplegarlo dentro de su línea
 * de trabajo y revisar de dónde sale una cifra. Va en el orden de los pasos:
 * null en los que no ejecutaron código.
 */
export function codigoDePasos(pasos: readonly PasoAgente[]): ReactNode[] {
  return pasos.map((p, i) =>
    p.tipo === "codigo" ? (
      <pre key={i} className="mt-1.5 max-h-80 overflow-auto scroll-sutil rounded-md bg-slate-100 p-3 text-xs text-slate-800 dark:bg-slate-900 dark:text-slate-200">
        <code>{p.codigo}</code>
      </pre>
    ) : null,
  );
}
