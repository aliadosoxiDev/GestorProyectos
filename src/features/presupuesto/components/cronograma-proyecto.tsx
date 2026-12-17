import type { Cronograma } from "@/db/schema";
import { cn } from "@/lib/utils";
import { ETAPAS, ETAPAS_CRONOGRAMA } from "../domain/catalogo";
import { finDe, mesesDe, resumenCronograma, SEMANAS_EN_PLANTILLA, SEMANAS_POR_MES } from "@/features/presupuesto/domain/cronograma";
import { textoOrigen } from "./origen-cifra";

const COLOR_BARRA: Record<keyof typeof ETAPAS, string> = {
  preparacion: "bg-slate-400 dark:bg-slate-500",
  gerencia: "bg-blue-500",
  interventoria: "bg-violet-500",
  ejecucion: "bg-emerald-500",
  cierre: "bg-amber-500",
};

/** Lo que dice el pie de la plantilla: cuánto dura el proyecto y cada parte. */
function Resumen({ cronograma }: { cronograma: Cronograma }) {
  const r = resumenCronograma(cronograma);
  const filas = [
    ["Proyecto", r.proyecto],
    ["Gerencia", r.gerencia],
    ["Actividades del proyecto", r.actividades],
    ["Interventoría", r.interventoria],
  ] as const;
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      {filas.map(([nombre, tramo]) => (
        <div key={nombre}>
          <dt className="text-xs text-slate-500 dark:text-slate-400">{nombre}</dt>
          <dd className="font-semibold tabular-nums">{tramo ? `${tramo.meses} ${tramo.meses === 1 ? "mes" : "meses"}` : "No va"}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * El cronograma como en la plantilla: una fila por actividad, agrupadas por
 * sección, y una barra por las semanas que dura. Las columnas son meses desde
 * el mes 0 y cada mes tiene cuatro semanas.
 */
export function CronogramaProyecto({ cronograma }: { cronograma: Cronograma }) {
  if (cronograma.actividades.length === 0) {
    return <p className="text-sm text-slate-500 dark:text-slate-400">Todavía no hay cronograma. Hugo lo arma junto con el presupuesto.</p>;
  }
  const fin = Math.max(...cronograma.actividades.map(finDe));
  const meses = Math.max(mesesDe(fin), 1);
  const semanas = meses * SEMANAS_POR_MES;
  const pct = (s: number) => `${(s / semanas) * 100}%`;

  return (
    <div className="space-y-4">
      <Resumen cronograma={cronograma} />
      {fin > SEMANAS_EN_PLANTILLA && (
        <p className="text-xs text-amber-700 dark:text-amber-300">El cronograma pasa del mes 15, donde termina la plantilla.</p>
      )}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
        <div className="min-w-[760px] text-xs">
          <div className="grid grid-cols-[minmax(220px,2fr)_minmax(120px,1fr)_4fr] border-b border-slate-200 bg-slate-50 font-medium text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
            <div className="px-3 py-2">Actividad</div>
            <div className="px-3 py-2">Responsable</div>
            <div className="relative flex">
              {Array.from({ length: meses }, (_, m) => (
                <div key={m} className="flex-1 border-l border-slate-200 py-2 text-center tabular-nums dark:border-white/10">
                  {m}
                </div>
              ))}
            </div>
          </div>
          {ETAPAS_CRONOGRAMA.map((etapa) => {
            const actividades = cronograma.actividades.filter((a) => a.etapa === etapa);
            if (actividades.length === 0) return null;
            return (
              <div key={etapa}>
                <div className="border-b border-slate-200 bg-slate-50/60 px-3 py-1.5 font-semibold text-slate-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200">
                  {ETAPAS[etapa]}
                </div>
                {actividades.map((a) => (
                  <div
                    key={a.id}
                    className="grid grid-cols-[minmax(220px,2fr)_minmax(120px,1fr)_4fr] border-b border-slate-100 last:border-b-0 dark:border-white/5"
                  >
                    <div className="px-3 py-1.5 text-slate-800 dark:text-slate-200" title={textoOrigen(a.fuente)}>
                      {a.nombre}
                    </div>
                    <div className="px-3 py-1.5 text-slate-500 dark:text-slate-400">{a.responsable}</div>
                    <div className="relative">
                      <span
                        className={cn("absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full", COLOR_BARRA[etapa], a.componenteId && "ring-2 ring-emerald-200 dark:ring-emerald-500/30")}
                        style={{ left: pct(a.inicio), width: pct(a.semanas) }}
                        title={`Mes ${Math.floor(a.inicio / SEMANAS_POR_MES)}, semana ${(a.inicio % SEMANAS_POR_MES) + 1}. ${a.semanas} ${a.semanas === 1 ? "semana" : "semanas"}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
