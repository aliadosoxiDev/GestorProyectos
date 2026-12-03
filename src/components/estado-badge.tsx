const ESTILOS: Record<string, string> = {
  borrador: "bg-slate-100 text-slate-700",
  pendiente: "bg-slate-100 text-slate-700",
  en_evaluacion: "bg-blue-50 text-blue-700",
  en_curso: "bg-blue-50 text-blue-700",
  en_formulacion: "bg-indigo-50 text-indigo-700",
  en_revision: "bg-amber-50 text-amber-800",
  esperando_revision: "bg-amber-50 text-amber-800",
  listo: "bg-emerald-50 text-emerald-700",
  aprobada: "bg-emerald-50 text-emerald-700",
  aprobado: "bg-emerald-50 text-emerald-700",
  radicado: "bg-emerald-50 text-emerald-700",
  cumple: "bg-emerald-50 text-emerald-700",
  parcial: "bg-amber-50 text-amber-800",
  no_cumple: "bg-red-50 text-red-700",
  rechazada: "bg-red-50 text-red-700",
  rechazado: "bg-red-50 text-red-700",
  fallida: "bg-red-50 text-red-700",
  no_aplica: "bg-slate-100 text-slate-500",
};

/** `etiqueta` reemplaza el nombre interno del estado cuando la feature tiene uno para mostrar. */
export function EstadoBadge({ estado, etiqueta }: { estado: string; etiqueta?: string }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${ESTILOS[estado] ?? ESTILOS.borrador}`}>
      {etiqueta ?? estado.replaceAll("_", " ")}
    </span>
  );
}
