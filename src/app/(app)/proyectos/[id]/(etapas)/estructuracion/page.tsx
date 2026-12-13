import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AlertTriangle } from "lucide-react";
import { z } from "zod";
import { AutoRefresco } from "@/components/auto-refresco";
import { PanelEvaluacion, PanelRevision } from "@/features/evaluaciones/components/panel-evaluacion";
import { SeccionPaso } from "@/features/evaluaciones/components/ruta-pasos";
import { evaluacionEnProceso } from "@/features/evaluaciones/estados";
import { evaluacionDesactualizada, pasosDelProyecto, type Paso } from "@/features/evaluaciones/pasos";
import { PanelPresupuesto } from "@/features/presupuesto/components/panel-presupuesto";
import { obtenerVistaPresupuesto } from "@/features/presupuesto/data/obtener-vista-presupuesto";
import { conEstadoVigente } from "@/features/presupuesto/estado";
import { estadoPasoPresupuesto } from "@/features/presupuesto/paso";
import { ExpedienteProyecto } from "@/features/proyectos/components/expediente-proyecto";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { etapaAlcanzada, rutaProyecto } from "@/features/proyectos/etapas";
import { documentosExpediente } from "@/features/proyectos/server/documentos-expediente";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Estructuración" };

/**
 * Estructuración: Hugo arma el presupuesto y el cronograma, contrasta el
 * expediente con los requisitos y una persona decide si pasa a formulación.
 */
async function Estructuracion({ params }: { params: PageProps<"/proyectos/[id]/estructuracion">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const proyecto = await obtenerProyecto(id);
  if (!proyecto) notFound();
  if (!etapaAlcanzada("estructuracion", proyecto.estado)) redirect(rutaProyecto(proyecto));

  const evaluacion = proyecto.evaluaciones[0];
  const vista = await obtenerVistaPresupuesto(proyecto.id);
  // Una corrida de Hugo que se perdió se muestra como fallida, y no refresca la página para siempre.
  const vistaPresupuesto = { ...vista, fila: conEstadoVigente(vista.fila, new Date()) };
  const armandoPresupuesto = vistaPresupuesto.fila?.estado === "armando";
  const procesando = Boolean(evaluacion && evaluacionEnProceso(evaluacion.estado)) || armandoPresupuesto;
  const hayDocumentos = proyecto.documentos.length > 0;
  const [pasoExpediente, evaluacionSinNumero, revisionSinNumero] = pasosDelProyecto({ documentos: proyecto.documentos, evaluacion });
  // El presupuesto y el cronograma van entre el expediente y la evaluación, para que el evaluador los vea.
  const pasoPresupuesto: Paso = {
    id: "presupuesto",
    numero: 2,
    titulo: "Presupuesto y cronograma",
    ...estadoPasoPresupuesto(vistaPresupuesto, proyecto),
  };
  const pasoEvaluacion: Paso = { ...evaluacionSinNumero, numero: 3 };
  const pasoRevision: Paso = { ...revisionSinNumero, numero: 4 };
  const desactualizada = evaluacionDesactualizada({ documentos: proyecto.documentos, evaluacion });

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
        paso={pasoPresupuesto}
        descripcion="Hugo los arma con el expediente y la ficha. Cada cifra dice de dónde sale y el equipo puede corregirla."
      >
        <PanelPresupuesto proyecto={proyecto} vista={vistaPresupuesto} />
      </SeccionPaso>

      <SeccionPaso
        paso={pasoEvaluacion}
        descripcion="El agente contrasta el expediente con el catálogo de requisitos de la modalidad."
      >
        <div className="space-y-3">
          {desactualizada && (
            <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              Subiste documentos después de esta evaluación. Vuelve a evaluar para que el resultado los tenga en cuenta.
            </p>
          )}
          <PanelEvaluacion proyectoId={proyecto.id} evaluacion={evaluacion} tieneDocumentos={hayDocumentos} />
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
