const ESTILOS: Record<string, string> = {
  ideacion: "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
  expediente: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  pendiente: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  en_evaluacion: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  en_curso: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  en_formulacion: "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
  en_revision: "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  esperando_revision: "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  listo: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  aprobada: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  aprobado: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  radicado: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  cumple: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  parcial: "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  no_cumple: "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  rechazada: "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  rechazado: "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  fallida: "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  no_aplica: "bg-slate-100 text-slate-500 dark:bg-slate-800/80 dark:text-slate-400",
};

/** `etiqueta` reemplaza el nombre interno del estado cuando la feature tiene uno para mostrar. */
export function EstadoBadge({ estado, etiqueta }: { estado: string; etiqueta?: string }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${ESTILOS[estado] ?? ESTILOS.pendiente}`}>
      {etiqueta ?? estado.replaceAll("_", " ")}
    </span>
  );
}
