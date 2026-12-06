"use client";

import { useState } from "react";
import { AlertCircle, Check, ChevronRight, ClipboardList, Minus, X } from "lucide-react";
import { EstadoBadge } from "@/components/estado-badge";
import { AnimatedList } from "@/components/ui/animated-list";
import type { RespuestaComprobacion, Veredicto } from "@/db/schema";
import type { EvaluacionDetalle } from "../types";
import { TextoIA } from "./texto-ia";

type Filtro = "todos" | Veredicto | "sin_consenso";

const ETIQUETAS: { id: Filtro; etiqueta: string }[] = [
  { id: "todos", etiqueta: "Todos" },
  { id: "cumple", etiqueta: "Cumplen" },
  { id: "parcial", etiqueta: "Parciales" },
  { id: "no_cumple", etiqueta: "Faltan" },
  { id: "no_aplica", etiqueta: "No aplican" },
  { id: "sin_consenso", etiqueta: "Sin consenso" },
];

type Resultado = EvaluacionDetalle["resultados"][number];

const ETIQUETA_VEREDICTO: Record<Veredicto, string> = {
  cumple: "cumple",
  parcial: "parcial",
  no_cumple: "no cumple",
  no_aplica: "no aplica",
};

/** Las corridas no coincidieron en el veredicto o, si tiene comprobaciones, en alguna respuesta. */
const sinConsenso = (r: Resultado) =>
  r.discrepancias.length > 0 || r.comprobaciones.some((c) => c.votos !== null && c.votos[c.respuesta] < Object.values(c.votos).reduce((a, b) => a + b, 0));

const pasaFiltro = (r: Resultado, filtro: Filtro) =>
  filtro === "todos" ? true : filtro === "sin_consenso" ? sinConsenso(r) : r.veredicto === filtro;

/** Votos del veredicto elegido sobre el total de corridas, con aviso si no fue unánime. */
function Consenso({ resultado }: { resultado: Resultado }) {
  if (!resultado.votos) return null;
  const total = Object.values(resultado.votos).reduce((a, b) => a + b, 0);
  const aFavor = resultado.votos[resultado.veredicto];
  const unanime = resultado.discrepancias.length === 0;
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] tabular-nums ${
        unanime ? "text-slate-400 dark:text-slate-500" : "font-medium text-amber-700 dark:text-amber-300"
      }`}
      title={unanime ? "Todas las corridas coincidieron" : "Las corridas no coincidieron"}
    >
      {!unanime && <AlertCircle size={11} />}
      {aFavor} de {total}
    </span>
  );
}

/** Lo que dijeron las corridas que no coincidieron con la mayoría. */
function Discrepancias({ resultado }: { resultado: Resultado }) {
  if (resultado.discrepancias.length === 0) return null;
  return (
    <div className="mt-2 space-y-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs dark:bg-amber-500/10">
      {resultado.discrepancias.map((d, i) => (
        <div key={i} className="text-amber-950 dark:text-amber-100">
          <p className="font-medium">
            {d.corridas === 0
              ? "Evaluación incompleta"
              : `${d.corridas === 1 ? "Una corrida dijo" : `${d.corridas} corridas dijeron`} ${ETIQUETA_VEREDICTO[d.veredicto]}`}
          </p>
          <TextoIA texto={d.justificacion} className="leading-relaxed text-amber-900/90 dark:text-amber-200/90" />
        </div>
      ))}
    </div>
  );
}

const RESPUESTA: Record<RespuestaComprobacion, { icono: typeof Check; clase: string; etiqueta: string }> = {
  si: { icono: Check, clase: "text-emerald-600 dark:text-emerald-400", etiqueta: "Sí" },
  no: { icono: X, clase: "text-rose-600 dark:text-rose-400", etiqueta: "No" },
  no_aplica: { icono: Minus, clase: "text-slate-400 dark:text-slate-500", etiqueta: "No aplica" },
};

/**
 * Las comprobaciones del requisito con la respuesta en que se basó el
 * veredicto. Se abre sola si falta algo.
 */
function Comprobaciones({ resultado }: { resultado: Resultado }) {
  const lista = resultado.comprobaciones;
  if (lista.length === 0) return null;
  const aplicables = lista.filter((c) => c.respuesta !== "no_aplica");
  const cumplen = aplicables.filter((c) => c.respuesta === "si").length;
  return (
    <details open={cumplen < aplicables.length} className="group mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-white/5">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={13} className="shrink-0 transition-transform group-open:rotate-90" />
        Comprobaciones
        <span className="tabular-nums text-slate-400 dark:text-slate-500">
          {cumplen} de {aplicables.length}
        </span>
      </summary>
      <ul className="mt-2 space-y-2">
        {lista.map((c) => {
          const { icono: Icono, clase, etiqueta } = RESPUESTA[c.respuesta];
          const total = c.votos ? Object.values(c.votos).reduce((a, b) => a + b, 0) : 0;
          const dividida = c.votos !== null && c.votos[c.respuesta] < total;
          return (
            <li key={c.id} className="flex gap-2">
              <Icono size={14} className={`mt-0.5 shrink-0 ${clase}`} aria-label={etiqueta} />
              <div className="min-w-0 space-y-0.5">
                <p className="leading-snug text-slate-800 dark:text-slate-200">{c.pregunta}</p>
                <TextoIA texto={c.evidencia} className="leading-relaxed text-slate-500 dark:text-slate-400" />
                <p className="flex flex-wrap gap-x-3 text-[11px] text-slate-400 dark:text-slate-500">
                  <span>{c.fuente}</span>
                  {dividida && c.votos && (
                    <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-300">
                      <AlertCircle size={11} />
                      {c.votos[c.respuesta]} de {total} corridas
                    </span>
                  )}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

const COLUMNAS =
  "@xl:grid @xl:grid-cols-[minmax(7.5rem,1fr)_5.75rem_minmax(10.5rem,2.1fr)_minmax(8rem,1.35fr)] @xl:gap-x-4";

/** Detalle por requisito con filtro por veredicto y scroll interno animado. Recibe los resultados ya ordenados. */
export function TablaRequisitos({ resultados }: { resultados: EvaluacionDetalle["resultados"] }) {
  const [filtro, setFiltro] = useState<Filtro>("todos");

  const cantidad = (id: Filtro) => resultados.filter((r) => pasaFiltro(r, id)).length;
  const filtros = ETIQUETAS.filter((f) => (f.id !== "no_aplica" && f.id !== "sin_consenso") || cantidad(f.id) > 0);
  const visibles = resultados.filter((r) => pasaFiltro(r, filtro));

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
        <div className="@container">
          <AnimatedList
            key={filtro}
            aria-label="Detalle por requisito"
            maxHeight={540}
            gap={8}
            header={
              <div
                className={`mx-1 hidden border-b border-slate-200/80 px-3.5 py-2 text-xs font-medium text-slate-600 dark:border-white/10 dark:text-slate-300 ${COLUMNAS}`}
              >
                <span>Requisito</span>
                <span>Veredicto</span>
                <span>Justificación</span>
                <span>Acción requerida</span>
              </div>
            }
            items={visibles.map((r) => ({
              id: r.id,
              contenido: (
                <div className={`grid grid-cols-1 gap-y-2.5 px-3.5 py-3 text-sm @xl:items-start @xl:gap-y-0 ${COLUMNAS}`}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{r.codigo}</span>
                      {!r.obligatorio && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-white/10 dark:text-slate-400">
                          Opcional
                        </span>
                      )}
                      <span className="ml-auto flex items-center gap-1.5 @xl:hidden">
                        <EstadoBadge estado={r.veredicto} />
                        <Consenso resultado={r} />
                      </span>
                    </div>
                    <p className="mt-0.5 font-medium leading-snug text-slate-900 dark:text-slate-100">{r.nombre}</p>
                  </div>

                  <div className="hidden pt-0.5 whitespace-nowrap @xl:flex @xl:flex-col @xl:items-start @xl:gap-1">
                    <EstadoBadge estado={r.veredicto} />
                    <Consenso resultado={r} />
                  </div>

                  <div className="min-w-0 leading-relaxed text-slate-700 dark:text-slate-300">
                    <TextoIA texto={r.justificacion} />
                    <Comprobaciones resultado={r} />
                    <Discrepancias resultado={r} />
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
                  </div>

                  <div className="min-w-0 leading-relaxed">
                    <p className="mb-0.5 text-[11px] font-medium text-slate-500 @xl:hidden dark:text-slate-400">
                      Acción requerida
                    </p>
                    {r.accionRequerida ? (
                      <span className="text-slate-700 dark:text-slate-300">{r.accionRequerida}</span>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500">Ninguna</span>
                    )}
                  </div>
                </div>
              ),
            }))}
          />
        </div>
      )}
    </section>
  );
}
