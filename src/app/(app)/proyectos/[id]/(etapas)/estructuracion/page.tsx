import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AlertTriangle } from "lucide-react";
import { z } from "zod";
import { AutoRefresco } from "@/components/auto-refresco";
import { BotonEvaluar } from "@/features/evaluaciones/components/acciones-evaluacion";
import { PanelEvaluacion, PanelRevision } from "@/features/evaluaciones/components/panel-evaluacion";
import { SeccionPaso } from "@/features/evaluaciones/components/ruta-pasos";
import { evaluacionEnProceso } from "@/features/evaluaciones/estados";
import { evaluacionDesactualizada, pasosDelProyecto } from "@/features/evaluaciones/pasos";
import { ExpedienteProyecto } from "@/features/proyectos/components/expediente-proyecto";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { etapaAlcanzada, rutaProyecto } from "@/features/proyectos/etapas";
import { documentosExpediente } from "@/features/proyectos/server/documentos-expediente";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Estructuración" };

/** Estructuración: Hugo contrasta el expediente con los requisitos y una persona decide si pasa a formulación. */
async function Estructuracion({ params }: { params: PageProps<"/proyectos/[id]/estructuracion">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const proyecto = await obtenerProyecto(id);
  if (!proyecto) notFound();
  if (!etapaAlcanzada("estructuracion", proyecto.estado)) redirect(rutaProyecto(proyecto));

  const evaluacion = proyecto.evaluaciones[0];
  const procesando = Boolean(evaluacion && evaluacionEnProceso(evaluacion.estado));
  const hayDocumentos = proyecto.documentos.length > 0;
  const [pasoExpediente, pasoEvaluacion, pasoRevision] = pasosDelProyecto({ documentos: proyecto.documentos, evaluacion });
  const desactualizada = evaluacionDesactualizada({ documentos: proyecto.documentos, evaluacion });
  // Con un resultado vigente, volver a evaluar pasa a segundo plano.
  const resultadoVigente = Boolean(evaluacion) && !procesando && evaluacion?.estado !== "fallida" && !desactualizada;

  // Sin espacio entre pasos: la línea que los une debe ser continua.
  return (
    <div>
      <AutoRefresco activo={procesando} />
      <SeccionPaso
        paso={pasoExpediente}
        descripcion="Los soportes que el agente va a revisar. Si la evaluación pide algo que falta, súbelo aquí."
      >
        <ExpedienteProyecto proyectoId={proyecto.id} documentos={documentosExpediente(proyecto)} />
      </SeccionPaso>

      <SeccionPaso
        paso={pasoEvaluacion}
        descripcion="El agente contrasta el expediente con el catálogo de requisitos de la modalidad."
        accion={
          !procesando && (
            <BotonEvaluar
              proyectoId={proyecto.id}
              deshabilitado={!hayDocumentos}
              secundario={resultadoVigente}
              etiqueta={evaluacion ? "Volver a evaluar" : "Evaluar completitud"}
            />
          )
        }
      >
        <div className="space-y-3">
          {desactualizada && (
            <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              Subiste documentos después de esta evaluación. Vuelve a evaluar para que el resultado los tenga en cuenta.
            </p>
          )}
          <PanelEvaluacion evaluacion={evaluacion} tieneDocumentos={hayDocumentos} />
        </div>
      </SeccionPaso>

      <SeccionPaso paso={pasoRevision} descripcion="Con el resultado a la vista, decide si el expediente pasa a formulación." ultimo>
        <PanelRevision evaluacion={evaluacion} />
      </SeccionPaso>
    </div>
  );
}

export default function EstructuracionPage(props: PageProps<"/proyectos/[id]/estructuracion">) {
  return (
    <Suspense fallback={<p className="text-slate-500 dark:text-slate-400">Cargando estructuración…</p>}>
      <Estructuracion params={props.params} />
    </Suspense>
  );
}
