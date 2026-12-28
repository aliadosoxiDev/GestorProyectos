import { CheckCircle2, CircleAlert, CircleHelp, CircleX } from "lucide-react";
import { revisarElegibilidad, type ProyectoElegibilidad, type VeredictoElegibilidad } from "../domain/elegibilidad";

const TARJETA = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#121824]";

const VEREDICTO: Record<VeredictoElegibilidad, { titulo: string; Icono: typeof CheckCircle2; color: string }> = {
  cumple: { titulo: "Elegible en el régimen", Icono: CheckCircle2, color: "text-emerald-600 dark:text-emerald-400" },
  por_confirmar: { titulo: "Elegible si se sustenta", Icono: CircleHelp, color: "text-amber-600 dark:text-amber-400" },
  sin_datos: { titulo: "Elegibilidad sin decidir", Icono: CircleAlert, color: "text-slate-400 dark:text-slate-500" },
  no_cumple: { titulo: "No es elegible así", Icono: CircleX, color: "text-red-600 dark:text-red-400" },
};

/**
 * Si el proyecto cabe en su régimen por territorio y por línea de inversión,
 * con la norma de cada regla. Lo decide el código con la ficha, sin Hugo, y
 * se ve desde Ideación para saberlo antes de estructurar.
 */
export function TarjetaElegibilidad({ proyecto }: { proyecto: ProyectoElegibilidad }) {
  const { veredicto, reglas, municipios } = revisarElegibilidad(proyecto);
  const { titulo, Icono, color } = VEREDICTO[veredicto];
  return (
    <div className={`${TARJETA} space-y-3`}>
      <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
        <Icono size={16} className={`shrink-0 ${color}`} />
        {titulo}
      </p>
      <ul className="space-y-2">
        {reglas.map((r) => {
          const v = VEREDICTO[r.veredicto];
          return (
            <li key={r.codigo} className="flex items-start gap-2.5">
              <v.Icono size={14} className={`mt-0.5 shrink-0 ${v.color}`} />
              <div className="min-w-0 text-sm">
                <p className="font-medium text-slate-800 dark:text-slate-200">{r.titulo}</p>
                <p className="text-slate-600 dark:text-slate-300">{r.detalle}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Fuente: {r.fuente}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {proyecto.modalidad === "oxi_reconstruccion" && municipios.length > 0 ? (
        <ul className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-white/5 dark:text-slate-300">
          {municipios.map((m) => {
            const v = VEREDICTO[m.veredicto];
            return (
              <li key={m.municipio} className="flex items-start gap-1.5">
                <v.Icono size={12} className={`mt-0.5 shrink-0 ${v.color}`} />
                <span>
                  <span className="font-medium">{m.municipio}.</span> {m.detalle}
                </span>
              </li>
            );
          })}
        </ul>
      ) : municipios.length > 1 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-white/5 dark:text-slate-300">
          {municipios.map((m) => {
            const v = VEREDICTO[m.veredicto];
            return (
              <li key={m.municipio} className="inline-flex items-center gap-1" title={m.detalle}>
                <v.Icono size={12} className={`shrink-0 ${v.color}`} />
                {m.municipio}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
