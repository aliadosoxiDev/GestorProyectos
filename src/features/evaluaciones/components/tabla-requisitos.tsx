"use client";

import { useState } from "react";
import { ClipboardList } from "lucide-react";
import { EstadoBadge } from "@/components/estado-badge";
import type { Veredicto } from "@/db/schema";
import type { EvaluacionDetalle } from "../types";
import { TextoIA } from "./texto-ia";

type Filtro = "todos" | Veredicto;

const ETIQUETAS: { id: Filtro; etiqueta: string }[] = [
  { id: "todos", etiqueta: "Todos" },
  { id: "cumple", etiqueta: "Cumplen" },
  { id: "parcial", etiqueta: "Parciales" },
  { id: "no_cumple", etiqueta: "Faltan" },
  { id: "no_aplica", etiqueta: "No aplican" },
];

/** Detalle por requisito con filtro por veredicto. Recibe los resultados ya ordenados. */
export function TablaRequisitos({ resultados }: { resultados: EvaluacionDetalle["resultados"] }) {
  const [filtro, setFiltro] = useState<Filtro>("todos");

  const cantidad = (id: Filtro) => (id === "todos" ? resultados.length : resultados.filter((r) => r.veredicto === id).length);
  const filtros = ETIQUETAS.filter((f) => f.id !== "no_aplica" || cantidad("no_aplica") > 0);
  const visibles = filtro === "todos" ? resultados : resultados.filter((r) => r.veredicto === filtro);

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#121824]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
          <ClipboardList size={15} className="text-slate-700 dark:text-slate-300" />
          <h3>Detalle por requisito</h3>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">
            {visibles.length} de {resultados.length}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por veredicto">
          {filtros.map((item) => {
            const activo = filtro === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={activo}
                onClick={() => setFiltro(item.id)}
                className={`cursor-pointer rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                  activo
                    ? "bg-noche text-white dark:bg-azul-marca"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900 dark:bg-white/6 dark:text-slate-300 dark:hover:bg-white/12 dark:hover:text-white"
                }`}
              >
                {item.etiqueta}{" "}
                <span className={`tabular-nums ${activo ? "text-slate-300 dark:text-blue-100" : "text-slate-400 dark:text-slate-500"}`}>
                  {cantidad(item.id)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {visibles.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-500 dark:bg-white/5 dark:text-slate-400">
          No hay requisitos para el filtro seleccionado.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
              <tr>
                <th className="px-4 py-2.5">Requisito</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Veredicto</th>
                <th className="px-4 py-2.5">Justificación</th>
                <th className="px-4 py-2.5">Acción requerida</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 align-top dark:divide-white/10">
              {visibles.map((r) => (
                <tr key={r.id}>
                  <td className="min-w-[180px] px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{r.requisito.codigo}</span>
                      {!r.requisito.obligatorio && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-white/10 dark:text-slate-400">
                          Opcional
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{r.requisito.nombre}</p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <EstadoBadge estado={r.veredicto} />
                  </td>
                  <td className="min-w-[260px] px-4 py-3 leading-relaxed text-slate-700 dark:text-slate-300">
                    <TextoIA texto={r.justificacion} />
                    {r.documentosSoporte.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Soportes:</span>
                        {r.documentosSoporte.map((doc) => (
                          <span
                            key={doc}
                            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                          >
                            {doc}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="min-w-[220px] px-4 py-3 leading-relaxed">
                    {r.accionRequerida ? (
                      <span className="text-slate-700 dark:text-slate-300">{r.accionRequerida}</span>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500">Ninguna</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
