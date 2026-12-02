import { ClipboardList } from "lucide-react";
import type { Requisito } from "@/db/schema";

type Item = Pick<Requisito, "id" | "codigo" | "nombre" | "categoria" | "obligatorio" | "responsable">;

/** Lo que pide el expediente de una modalidad, agrupado por categoría, para tenerlo a mano antes de subirlo. */
export function RequisitosExpediente({ requisitos }: { requisitos: Item[] }) {
  const categorias = Map.groupBy(requisitos, (r) => r.categoria);

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
        <ClipboardList size={15} className="text-slate-700" />
        <h2>Qué pide el expediente</h2>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600">
          {requisitos.length}
        </span>
      </div>

      {requisitos.length === 0 ? (
        <p className="text-sm text-slate-500">No hay requisitos cargados para esta modalidad.</p>
      ) : (
        <div className="space-y-4">
          {[...categorias].map(([categoria, lista]) => (
            <div key={categoria} className="space-y-1.5">
              <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">{categoria}</h3>
              <ul className="space-y-2">
                {lista.map((r) => (
                  <li key={r.id} className="text-sm">
                    <p className="flex items-baseline gap-x-2">
                      <span className="shrink-0 font-mono text-xs text-slate-400">{r.codigo}</span>
                      <span className="text-slate-900">{r.nombre}</span>
                      {!r.obligatorio && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                          Opcional
                        </span>
                      )}
                    </p>
                    {r.responsable && <p className="pl-[3.25rem] text-xs text-slate-500">Expide: {r.responsable}</p>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
