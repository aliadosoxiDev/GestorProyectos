"use client";

import { useState } from "react";
import { AlertTriangle, ChevronDown, Combine } from "lucide-react";
import type { CruceActivos } from "@/db/schema";
import { cn } from "@/lib/utils";

const formato = new Intl.NumberFormat("es-CO");

/** Lo que dicen los demás libros de los activos del anexo. La otra financiación va a la vista, lo demás se abre. */
export function CruceDeActivos({ cruces }: { cruces: readonly CruceActivos[] }) {
  const [abierto, setAbierto] = useState(false);
  const alertas = cruces.filter((c) => c.fuente.clase === "financiacion" && c.conDato > 0);

  return (
    <div>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
        className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
      >
        <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Combine size={13} className="shrink-0 text-slate-500 dark:text-slate-400" />
          Cruce del anexo con otros libros
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">{cruces.length}</span>
        </span>
        <ChevronDown size={15} className={cn("shrink-0 text-slate-400 transition-transform duration-200", abierto && "rotate-180")} />
      </button>
      {alertas.map((c) => (
        <p key={c.fuente.titulo} className="flex items-start gap-2 px-4 pb-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
          <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="min-w-0 break-words">
            {formato.format(c.conDato)} de {formato.format(c.activos)} {c.unidad.varios} registran otra intervención o financiación. Los certificados lo dicen y piden a la entidad confirmar que el alcance es distinto.{c.por === "nombre" && " Se cruzó por nombre: comprueba que correspondan."}
          </span>
        </p>
      ))}
      {abierto && (
        <ul className="space-y-3 border-t border-slate-100 bg-slate-50/50 px-4 py-3 dark:border-white/5 dark:bg-white/[0.015]">
          {cruces.map((c) => (
            <li key={c.fuente.titulo} className="min-w-0 text-xs text-slate-600 dark:text-slate-300">
              <p className="font-medium text-slate-800 dark:text-slate-100">{c.fuente.titulo}</p>
              <p className="mt-0.5 flex flex-wrap gap-x-3 tabular-nums">
                <span>
                  {formato.format(c.conDato)} de {formato.format(c.activos)} {c.unidad.varios} con el dato
                </span>
                {c.suma !== null && <span>Suma {formato.format(c.suma)}</span>}
                {c.sinFila > 0 && <span>{formato.format(c.sinFila)} no están en el libro</span>}
                {c.por === "nombre" && c.sinFila > 0 && <span>{formato.format(c.sinFila)} sin encontrar en ese libro</span>}
                {c.dudosos > 0 && <span>{formato.format(c.dudosos)} con el nombre repetido, sin cruzar</span>}
                {c.ajenas > 0 && <span>{formato.format(c.ajenas)} del libro no están en el anexo</span>}
              </p>
              {c.valores.length > 0 && (
                <p className="mt-0.5 flex flex-wrap gap-x-3 break-words">
                  {c.valores.map((v) => (
                    <span key={v.valor}>
                      {v.valor}: {v.activos}
                    </span>
                  ))}
                </p>
              )}
              {c.fuente.clase === "financiacion" && (
                <p className="mt-0.5 flex flex-wrap gap-x-3 tabular-nums">
                  {c.porMunicipio.filter((m) => m.conDato > 0).map((m) => (
                    <span key={m.municipio}>
                      {m.municipio}: {m.conDato} de {m.activos}
                    </span>
                  ))}
                </p>
              )}
              <p className="mt-0.5 break-words text-[11px] text-slate-500 [overflow-wrap:anywhere] dark:text-slate-400">
                {c.fuente.documento}, columna {c.fuente.columna}, {c.por === "codigo" ? "cruzado por código" : "cruzado por nombre, por verificar"}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
