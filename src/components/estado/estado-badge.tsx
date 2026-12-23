import { cn } from "@/lib/utils";

const PUNTO: Record<string, string> = {
  ideacion: "bg-violet-500",
  expediente: "bg-slate-400 dark:bg-slate-500",
  pendiente: "bg-slate-400 dark:bg-slate-500",
  en_evaluacion: "bg-blue-600 dark:bg-blue-400",
  en_curso: "bg-blue-600 dark:bg-blue-400",
  en_formulacion: "bg-indigo-500 dark:bg-indigo-400",
  en_revision: "bg-amber-500 dark:bg-amber-400",
  esperando_revision: "bg-amber-500 dark:bg-amber-400",
  listo: "bg-emerald-600 dark:bg-emerald-400",
  aprobada: "bg-emerald-600 dark:bg-emerald-400",
  aprobado: "bg-emerald-600 dark:bg-emerald-400",
  radicado: "bg-emerald-600 dark:bg-emerald-400",
  cumple: "bg-emerald-600 dark:bg-emerald-400",
  parcial: "bg-amber-500 dark:bg-amber-400",
  no_cumple: "bg-red-600 dark:bg-red-400",
  rechazada: "bg-red-600 dark:bg-red-400",
  rechazado: "bg-red-600 dark:bg-red-400",
  fallida: "bg-red-600 dark:bg-red-400",
  no_aplica: "border border-slate-400 dark:border-slate-500",
};

/**
 * Un estado: punto de color y texto neutro, sin fondo, igual que en las carpetas.
 * `etiqueta` reemplaza el nombre interno del estado cuando la feature tiene uno para mostrar.
 */
export function EstadoBadge({ estado, etiqueta }: { estado: string; etiqueta?: string }) {
  return (
    <span className="inline-flex items-center gap-x-1.5 text-xs font-medium whitespace-nowrap text-slate-700 dark:text-slate-200">
      <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", PUNTO[estado] ?? PUNTO.pendiente)} />
      <span className="first-letter:uppercase">{etiqueta ?? estado.replaceAll("_", " ")}</span>
    </span>
  );
}
