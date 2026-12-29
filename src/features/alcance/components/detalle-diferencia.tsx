import type { ReactNode } from "react";
import type { DiferenciaAlcance } from "@/db/schema";
import { porMunicipio } from "../domain/alcance";

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="rounded-xl border border-slate-200 dark:border-white/10">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-800 dark:text-slate-200">{titulo}</summary>
      <ul className="max-h-80 space-y-1.5 overflow-y-auto border-t border-slate-200 px-3 py-2 text-sm text-slate-700 dark:border-white/10 dark:text-slate-300">{children}</ul>
    </details>
  );
}

/** Cada sede que entra, sale o cambia, para revisarla antes de confirmar. */
export function DetalleDiferencia({ diferencia: d }: { diferencia: DiferenciaAlcance }) {
  return (
    <div className="space-y-2">
      {d.municipios && (
        <p className="text-sm text-slate-700 dark:text-slate-300">
          Municipios de la ficha: {d.municipios.despues.join(", ")}.
        </p>
      )}
      {d.salen.length > 0 && (
        <Grupo titulo={`Salen ${d.salen.length}`}>
          {d.salen.map((a) => (
            <li key={a.codigo}>
              {a.nombre}, {a.municipio}
            </li>
          ))}
        </Grupo>
      )}
      {d.cambian.length > 0 && (
        <Grupo titulo={`Cambian ${d.cambian.length}`}>
          {d.cambian.map((a) => (
            <li key={a.codigo}>
              <span className="font-medium">{a.nombre}</span>, {a.municipio}
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                {a.campos.map((c) => `${c.campo}: de ${c.antes ?? "sin dato"} a ${c.despues ?? "sin dato"}`).join(". ")}
              </span>
            </li>
          ))}
        </Grupo>
      )}
      {d.entran.length > 0 && (
        <Grupo titulo={`Entran ${d.entran.length}`}>
          {porMunicipio(d.entran).map((m) => (
            <li key={m.municipio}>
              <span className="font-medium">
                {m.municipio}, {m.activos.length}
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">{m.activos.map((a) => a.nombre).join(", ")}</span>
            </li>
          ))}
        </Grupo>
      )}
    </div>
  );
}
