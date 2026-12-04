"use client";

import { useState } from "react";
import { ChevronDown, ClipboardList } from "lucide-react";
import type { Requisito } from "@/db/schema";

type Item = Pick<Requisito, "id" | "codigo" | "nombre" | "categoria" | "obligatorio" | "responsable">;

/** Lo que pide el expediente de una modalidad, agrupado por categoría, para tenerlo a mano antes de subirlo. */
export function RequisitosExpediente({ requisitos }: { requisitos: Item[] }) {
  const categorias = [...Map.groupBy(requisitos, (r) => r.categoria)];
  const obligatorios = requisitos.filter((r) => r.obligatorio).length;
  const opcionales = requisitos.length - obligatorios;
  const [cerradas, setCerradas] = useState<Record<string, boolean>>({});

  const alternar = (categoria: string) =>
    setCerradas((estado) => ({ ...estado, [categoria]: !estado[categoria] }));

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#121824]">
      <div className="flex items-start gap-2.5 border-b border-slate-100 px-4 py-3 dark:border-white/10">
        <ClipboardList size={15} className="mt-0.5 shrink-0 text-slate-700 dark:text-slate-300" />
        <div className="min-w-0 flex-1">
          <h2 className="text-xs font-medium text-slate-700 dark:text-slate-200">Qué pide el expediente</h2>
          {requisitos.length > 0 && (
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {obligatorios} {obligatorios === 1 ? "obligatorio" : "obligatorios"}
              {opcionales > 0 ? `, ${opcionales} ${opcionales === 1 ? "opcional" : "opcionales"}` : ""}
            </p>
          )}
        </div>
        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">
          {requisitos.length}
        </span>
      </div>

      {requisitos.length === 0 ? (
        <p className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">No hay requisitos cargados para esta modalidad, opción y fase.</p>
      ) : (
        <div className="scroll-sutil divide-y divide-slate-100 dark:divide-white/10 lg:max-h-[min(28rem,calc(100vh-19rem))] lg:overflow-y-auto">
          {categorias.map(([categoria, lista]) => {
            const abierta = !cerradas[categoria];
            return (
              <div key={categoria} className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => alternar(categoria)}
                  aria-expanded={abierta}
                  className="flex w-full items-center gap-x-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 transition-colors hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  <span className="min-w-0 flex-1">{categoria}</span>
                  <span className="font-normal tabular-nums text-slate-400 dark:text-slate-500">{lista.length}</span>
                  <ChevronDown
                    size={13}
                    className={`shrink-0 text-slate-400 transition-transform duration-150 ${abierta ? "rotate-0" : "-rotate-90"}`}
                  />
                </button>
                {abierta && (
                  <ul className="mt-2.5 space-y-2.5">
                    {lista.map((r) => (
                      <li key={r.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2">
                        <span className="whitespace-nowrap pt-0.5 font-mono text-[11px] text-slate-400 dark:text-slate-500">{r.codigo}</span>
                        <div className="min-w-0">
                          <div className="flex items-start justify-between gap-x-2">
                            <p className="text-sm leading-snug text-slate-900 dark:text-slate-100">{r.nombre}</p>
                            {!r.obligatorio && (
                              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-white/10 dark:text-slate-400">
                                Opcional
                              </span>
                            )}
                          </div>
                          {r.responsable && (
                            <p className="mt-0.5 text-xs leading-snug text-slate-500 dark:text-slate-400">Expide: {r.responsable}</p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
