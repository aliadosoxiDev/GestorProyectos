import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { EstadoBadge } from "@/components/estado-badge";
import { obtenerProyecto, type ProyectoDetalle } from "@/features/proyectos/queries";
import { AutoRefresco, BotonEvaluar, FormularioRevision } from "./acciones-evaluacion";
import { SubirDocumentos } from "./subir-documentos";

const EN_PROCESO = new Set(["pendiente", "en_curso"]);

const formatoTamano = (bytes: number) =>
  bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;

async function DetalleProyecto({ params }: { params: PageProps<"/proyectos/[id]">["params"] }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const proyecto = await obtenerProyecto(id);
  if (!proyecto) notFound();

  const evaluacion = proyecto.evaluaciones[0];
  const procesando = Boolean(evaluacion && EN_PROCESO.has(evaluacion.estado));

  return (
    <div className="space-y-8">
      <AutoRefresco activo={procesando} />
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{proyecto.nombre}</h1>
          <p className="text-slate-500">
            {proyecto.entidad}
            {proyecto.municipio ? ` · ${proyecto.municipio}` : ""}
            {proyecto.departamento ? ` · ${proyecto.departamento}` : ""}
          </p>
        </div>
        <EstadoBadge estado={proyecto.estado} />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Expediente ({proyecto.documentos.length})</h2>
        <SubirDocumentos proyectoId={proyecto.id} />
        {proyecto.documentos.length > 0 && (
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white text-sm">
            {proyecto.documentos.map((d) => (
              <li key={d.id} className="flex justify-between px-4 py-2">
                <span>{d.nombre}</span>
                <span className="text-slate-500">{formatoTamano(d.tamanoBytes)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Evaluación de completitud</h2>
          <BotonEvaluar proyectoId={proyecto.id} deshabilitado={procesando || proyecto.documentos.length === 0} />
        </div>
        {evaluacion ? <PanelEvaluacion evaluacion={evaluacion} /> : (
          <p className="text-sm text-slate-500">Sube los documentos y ejecuta la evaluación.</p>
        )}
      </section>
    </div>
  );
}

function PanelEvaluacion({ evaluacion }: { evaluacion: ProyectoDetalle["evaluaciones"][number] }) {
  if (EN_PROCESO.has(evaluacion.estado)) {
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
        <span className="text-slate-500">
          · {evaluacion.modelo} · {evaluacion.tokensEntrada.toLocaleString("es-CO")} tokens entrada /{" "}
          {evaluacion.tokensSalida.toLocaleString("es-CO")} salida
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
                <td className="px-4 py-2">{r.accionRequerida ?? "—"}</td>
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

export default function ProyectoPage(props: PageProps<"/proyectos/[id]">) {
  return (
    <Suspense fallback={<p className="text-slate-500">Cargando proyecto…</p>}>
      <DetalleProyecto params={props.params} />
    </Suspense>
  );
}
