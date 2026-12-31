import { CalendarClock } from "lucide-react";
import type { FaseProyecto, Modalidad, OpcionVinculacion } from "@/db/schema";
import { formatoDiaCorto, formatoFechaCorta } from "@/lib/formato";
import { diaEnColombia } from "@/lib/dias-habiles";
import { cn } from "@/lib/utils";
import { seguimientoRevision, type SeguimientoRevision } from "../domain/plazos";

type Datos = { modalidad: Modalidad; fase: FaseProyecto; opcion: OpcionVinculacion; radicadoEn: Date };

/** A partir de cuántos días hábiles restantes se avisa que el plazo está por vencer. */
const DIAS_AVISO = 2;

type Tono = "normal" | "pronto" | "vencido";

const tonoDe = (s: SeguimientoRevision): Tono => (s.diasRestantes < 0 ? "vencido" : s.diasRestantes <= DIAS_AVISO ? "pronto" : "normal");

const ESTILOS: Record<Tono, string> = {
  normal: "text-slate-600 dark:text-slate-400",
  pronto: "text-amber-700 dark:text-amber-300",
  vencido: "text-red-700 dark:text-red-300",
};

function textoRestante(s: SeguimientoRevision) {
  if (s.diasRestantes < 0) return `Venció hace ${-s.diasRestantes} ${-s.diasRestantes === 1 ? "día hábil" : "días hábiles"}`;
  if (s.diasRestantes === 0) return "Vence hoy";
  return `${s.diasRestantes} ${s.diasRestantes === 1 ? "día hábil" : "días hábiles"} restantes`;
}

/** Versión corta para la tarjeta del tablero y la carpeta. Vencido se ve como pastilla: es lo que hay que notar al entrar. */
export function PlazoRevisionCorto(props: Datos) {
  const s = seguimientoRevision(props);
  const tono = tonoDe(s);
  return (
    <span
      className={cn(
        "flex w-fit items-center gap-1.5 text-xs whitespace-nowrap tabular-nums",
        ESTILOS[tono],
        tono === "vencido" && "rounded-md bg-red-100 px-1.5 py-0.5 font-semibold text-red-800 dark:bg-red-400/15 dark:text-red-200",
      )}
      title={`Plazo máximo de revisión según el manual: ${s.diasTotales} días hábiles desde la radicación`}
    >
      {tono !== "normal" && <CalendarClock className="size-3.5 shrink-0" aria-hidden />}
      {tono === "vencido" ? `Venció el ${formatoDiaCorto(s.vence)}` : `Plazo hasta el ${formatoDiaCorto(s.vence)}`}
    </span>
  );
}

/**
 * Plazos de cada etapa de la revisión, encadenados desde la radicación. La app
 * no sabe cuándo transfiere cada entidad: las fechas son las máximas si cada
 * una agotó su plazo.
 */
export function PlazoRevision(props: Datos) {
  const s = seguimientoRevision(props);
  const tono = tonoDe(s);
  const hoy = diaEnColombia(new Date());
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#121824]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <CalendarClock size={15} className="text-slate-400 dark:text-slate-500" aria-hidden />
          Plazos de revisión
        </h2>
        <p className={`text-xs font-medium tabular-nums ${ESTILOS[tono]}`}>{textoRestante(s)}</p>
      </div>
      <p className="text-xs text-muted-foreground">
        Radicado el {formatoFechaCorta(props.radicadoEn)}. Según el manual, la revisión completa toma hasta {s.diasTotales} días hábiles.
        Cada fecha es la máxima si las etapas anteriores agotaron su plazo.
      </p>
      <ol className="divide-y divide-slate-100 text-xs dark:divide-white/5">
        {s.etapas.map((e) => {
          const vencida = e.vence !== null && e.vence.getTime() < hoy.getTime();
          return (
            <li key={e.entidad} className="flex items-start justify-between gap-4 py-2">
              <div className="min-w-0">
                <p className="font-medium text-slate-800 dark:text-slate-100">
                  {e.entidad}
                  <span className="font-normal text-slate-500 dark:text-slate-400">. {e.revision}</span>
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  {e.fuente}
                  {e.nota && `. ${e.nota}`}
                </p>
              </div>
              <p className={`shrink-0 text-right tabular-nums ${vencida ? "text-slate-400 dark:text-slate-500" : "text-slate-700 dark:text-slate-200"}`}>
                {e.dias === null ? "Sin plazo" : `${e.dias} días hábiles`}
                {e.vence && <span className="block text-[11px] text-slate-400 dark:text-slate-500">hasta el {formatoDiaCorto(e.vence)}</span>}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
