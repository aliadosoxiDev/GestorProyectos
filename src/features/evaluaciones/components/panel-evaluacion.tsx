import { EstadoBadge } from "@/components/estado-badge";
import { evaluacionEnProceso } from "../estados";
import type { EvaluacionDetalle } from "../types";
import { FormularioRevision } from "./acciones-evaluacion";

/** Resultado de la última evaluación: conteos, revisión humana, riesgos y tabla por requisito. */
export function PanelEvaluacion({ evaluacion }: { evaluacion: EvaluacionDetalle }) {
  if (evaluacionEnProceso(evaluacion.estado)) {
    return <p className="rounded-lg bg-blue-50 p-4 text-sm text-blue-800">El agente está revisando el expediente. Esto puede tardar unos minutos…</p>;
  }
  if (evaluacion.estado === "fallida") {
    return <p className="rounded-lg bg-red-50 p-4 text-sm text-red-700">La evaluación falló: {evaluacion.error}</p>;
  }

  const resultados = [...evaluacion.resultados].sort((a, b) => a.requisito.orden - b.requisito.orden);
  const conteo = (v: string) => resultados.filter((r) => r.veredicto === v).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <EstadoBadge estado={evaluacion.estado} />
        <span>✅ {conteo("cumple")} cumplen</span>
        <span>⚠️ {conteo("parcial")} parciales</span>
        <span>❌ {conteo("no_cumple")} faltan</span>
        <span className="flex gap-x-3 border-l border-slate-300 pl-3 text-slate-500">
          <span>{evaluacion.modelo}</span>
          <span>
            {evaluacion.tokensEntrada.toLocaleString("es-CO")} tokens entrada /{" "}
            {evaluacion.tokensSalida.toLocaleString("es-CO")} salida
          </span>
        </span>
      </div>

      {evaluacion.estado === "esperando_revision" && <FormularioRevision evaluacionId={evaluacion.id} />}
      {evaluacion.comentarioRevision && (
        <p className="text-sm text-slate-600">Comentario de revisión: {evaluacion.comentarioRevision}</p>
      )}

      {evaluacion.resumen && <p className="whitespace-pre-line rounded-lg border border-slate-200 bg-white p-4 text-sm">{evaluacion.resumen}</p>}

      {evaluacion.riesgos.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="mb-2 text-sm font-semibold">Riesgos</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {evaluacion.riesgos.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-2">Requisito</th>
              <th className="px-4 py-2">Veredicto</th>
              <th className="px-4 py-2">Justificación</th>
              <th className="px-4 py-2">Acción requerida</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 align-top">
            {resultados.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-2">
                  <span className="font-mono text-xs text-slate-500">{r.requisito.codigo}</span>
                  <p>{r.requisito.nombre}</p>
                </td>
                <td className="px-4 py-2"><EstadoBadge estado={r.veredicto} /></td>
                <td className="px-4 py-2">
                  {r.justificacion}
                  {r.documentosSoporte.length > 0 && (
                    <p className="mt-1 text-xs text-slate-500">Soportes: {r.documentosSoporte.join(", ")}</p>
                  )}
                </td>
                <td className="px-4 py-2">{r.accionRequerida ?? "Ninguna"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {evaluacion.cartaSolicitud && (
        <details className="rounded-lg border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-semibold">Borrador de carta a la entidad</summary>
          <p className="mt-3 whitespace-pre-line text-sm">{evaluacion.cartaSolicitud}</p>
        </details>
      )}
    </div>
  );
}
