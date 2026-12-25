import { ChevronDown } from "lucide-react";
import type { Presupuesto } from "@/db/schema";
import { cn } from "@/lib/utils";
import { pesos, porcentaje } from "../domain/pesos";
import { eventoCompleto, EVENTOS_CONTINGENTE, FAMILIAS_CONTINGENTE, nivelDe, resultadoContingente, TRATAMIENTOS } from "../domain/riesgos";

const PUNTO_NIVEL = { ALTO: "bg-rose-500", MEDIO: "bg-amber-500", BAJO: "bg-slate-400" } as const;
const NOMBRE_NIVEL = { ALTO: "Riesgo alto", MEDIO: "Riesgo medio", BAJO: "Riesgo bajo" } as const;

/** La matriz del Anexo 7: qué riesgos van a contingente, cuánto valen y qué se hizo con los demás. */
export function MatrizRiesgos({ presupuesto }: { presupuesto: Presupuesto }) {
  const resultado = resultadoContingente(presupuesto);
  if (!resultado) return null;
  const valorados = new Map(presupuesto.riesgos!.eventos.map((e) => [e.id, e]));
  const eventos = EVENTOS_CONTINGENTE.map((evento) => ({ ...evento, valorado: valorados.get(evento.id) }));
  const otros = eventos.filter((e) => e.valorado?.tratamiento !== "contingente");

  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-700 dark:text-slate-300">
        {resultado.total === null
          ? "La matriz está incompleta y todavía no sustenta un valor."
          : `Los riesgos sin cubrir suman ${pesos(resultado.total)}${resultado.porcentaje === null ? "" : `, el ${porcentaje(resultado.porcentaje)} del presupuesto sin contingente`}.`}{" "}
        Los supuestos los propone Hugo. Revísalos antes de radicar.
      </p>
      {resultado.familias.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-white/5 dark:border-white/10">
          {resultado.familias.map((f) => (
            <li key={f.familia} className="space-y-2 px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <p className="font-medium text-slate-800 dark:text-slate-100">{FAMILIAS_CONTINGENTE[f.familia].nombre}</p>
                <p className="font-medium tabular-nums">{f.valor === null ? "Sin estimar" : pesos(f.valor)}</p>
              </div>
              {f.detalle && <p className="text-slate-600 dark:text-slate-400">{f.detalle}</p>}
              <ul className="space-y-1.5">
                {eventos
                  .filter((e) => e.familia === f.familia && e.valorado?.tratamiento === "contingente")
                  .map(({ id, nombre, valorado }) => {
                    const nivel = eventoCompleto(valorado!) ? nivelDe(valorado!.probabilidad!, valorado!.impacto!) : null;
                    return (
                      <li key={id} className="flex items-start gap-2.5">
                        <span className={cn("mt-2 size-1.5 shrink-0 rounded-full", nivel ? PUNTO_NIVEL[nivel] : "bg-slate-300")} aria-hidden="true" />
                        <p className="text-slate-700 dark:text-slate-300">
                          <span className="sr-only">{nivel ? NOMBRE_NIVEL[nivel] : "Riesgo sin calificar"}. </span>
                          {nombre}. <span className="text-slate-500 dark:text-slate-400">{valorado!.razon}</span>
                        </p>
                      </li>
                    );
                  })}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {otros.length > 0 && (
        <details className="group">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 [&::-webkit-details-marker]:hidden">
            <span>Eventos cubiertos o que no aplican ({otros.length})</span>
            <ChevronDown size={14} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="mt-2 space-y-1.5 text-slate-600 dark:text-slate-400">
            {otros.map(({ id, nombre, valorado }) => (
              <li key={id}>
                <span className="font-medium">{valorado ? TRATAMIENTOS[valorado.tratamiento] : "Sin valorar"}.</span> {nombre}. {valorado?.razon}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
