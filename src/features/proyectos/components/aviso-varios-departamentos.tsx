import { AlertTriangle } from "lucide-react";
import type { Proyecto } from "@/db/schema";
import { cubreVariosDepartamentos } from "@/features/catalogos/territorios";

/**
 * Para las secciones que todavía trabajan con un solo departamento: dice cuál
 * usan, para que nadie dé por completo lo que solo nombra ese. Se quita de
 * cada sección cuando admita varios.
 */
export function AvisoVariosDepartamentos({ proyecto, que }: { proyecto: Pick<Proyecto, "departamento" | "otrosTerritorios">; que: string }) {
  if (!cubreVariosDepartamentos(proyecto)) return null;
  return (
    <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
      <AlertTriangle size={16} className="mt-0.5 shrink-0" />
      <span>
        {que} por ahora solo {proyecto.departamento}. Falta {proyecto.otrosTerritorios.map((t) => t.departamento).join(", ")}: complétalo a mano antes de usarlo.
      </span>
    </p>
  );
}
