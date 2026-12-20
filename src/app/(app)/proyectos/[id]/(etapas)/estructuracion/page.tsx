import { AfectacionesOxiR } from "@/features/radicacion/components/afectaciones-oxi-r";
import { PanelEvaluacionEconomica } from "@/features/evaluacion-economica/components/panel-evaluacion";
import { obtenerAnalisisEconomico } from "@/features/evaluacion-economica/server/obtener-analisis";
import { PanelModeloMga } from "@/features/mga/components/panel-modelo-mga";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { obtenerVistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { PasoEtapa } from "@/components/layout/paso-etapa";
import { PanelEvaluacion, PanelRevision } from "@/features/evaluaciones/components/panel-evaluacion";
import { evaluacionEnProceso } from "@/features/evaluaciones/domain/estados";
import { cambiosDeLaEvaluacion, evaluacionDesactualizada, pasosDelProyecto, type Paso } from "@/features/evaluaciones/domain/pasos";
import { AvisoCambiosExpediente } from "@/features/evaluaciones/components/aviso-cambios-expediente";
import { PanelPresupuesto } from "@/features/presupuesto/components/panel-presupuesto";
import { obtenerVistaPresupuesto } from "@/features/presupuesto/data/obtener-vista-presupuesto";
import { conEstadoVigente } from "@/features/presupuesto/domain/estado";
import { estadoPasoPresupuesto } from "@/features/presupuesto/domain/paso";
import { ExpedienteProyecto } from "@/features/proyectos/components/expediente/expediente-proyecto";
import { obtenerProyectoPagina } from "@/features/proyectos/server/obtener-proyecto-pagina";
import { etapaAlcanzada, rutaProyecto } from "@/features/proyectos/domain/etapas";
import { clasificacionDisponible, documentosExpediente, driveExpediente } from "@/features/proyectos/server/documentos-expediente";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Estructuración" };

/** Lo que el paso de la etapa necesita de un paso del flujo de evaluación. */
const propsPaso = ({ id, numero, titulo, estado, detalle }: Paso) => ({ id, numero, titulo, estado, detalleEstado: detalle });

/**
 * Estructuración: Hugo arma el presupuesto y el cronograma, contrasta el
 * expediente con los requisitos y una persona decide si pasa a formulación.
 */
async function Estructuracion({ params }: { params: PageProps<"/proyectos/[id]/estructuracion">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const proyecto = await obtenerProyectoPagina(id);
  if (!proyecto) notFound();
  if (!etapaAlcanzada("estructuracion", proyecto.estado)) redirect(rutaProyecto(proyecto));

  const evaluacion = proyecto.evaluaciones[0];
  const [vista, vistaModelo] = await Promise.all([obtenerVistaPresupuesto(proyecto.id), obtenerVistaModelo(proyecto.id)]);
  const analisis = await obtenerAnalisisEconomico(vistaModelo);
  // Una corrida de Hugo que se perdió se muestra como fallida, y no refresca la página para siempre.
  const vistaPresupuesto = { ...vista, fila: conEstadoVigente(vista.fila, new Date()) };
  const armandoPresupuesto = vistaPresupuesto.fila?.estado === "armando";
  const evaluandoAhora = Boolean(evaluacion && evaluacionEnProceso(evaluacion.estado));
  const procesando = evaluandoAhora || armandoPresupuesto;
  const hayDocumentos = proyecto.documentos.length > 0;
  const contexto = { estado: proyecto.estado, origen: proyecto.origen };
  const [pasoExpediente, evaluacionSinNumero, revisionSinNumero] = pasosDelProyecto({ documentos: proyecto.documentos, evaluacion, contexto });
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
  const cambios = cambiosDeLaEvaluacion({ documentos: proyecto.documentos, evaluacion });

  // Sin espacio entre pasos: la línea que los une debe ser continua.
  return (
    <div>
      <AutoRefresco activo={procesando} />
      <PasoEtapa {...propsPaso(pasoExpediente)}
        descripcion="Los soportes que el agente va a revisar. Si la evaluación pide algo que falta, súbelo aquí."
      >
        <ExpedienteProyecto clasificacionDisponible={clasificacionDisponible} proyectoId={proyecto.id} documentos={documentosExpediente(proyecto)} drive={driveExpediente(proyecto)} />
      </PasoEtapa>

      <PasoEtapa {...propsPaso(pasoPresupuesto)} trabajando={armandoPresupuesto}
        descripcion="Hugo los arma con el expediente y la ficha. Cada cifra dice de dónde sale y el equipo puede corregirla."
      >
        <PanelPresupuesto proyecto={proyecto} vista={vistaPresupuesto} />
      </PasoEtapa>

      <PasoEtapa {...propsPaso(pasoEvaluacion)} trabajando={evaluandoAhora}
        descripcion="El agente contrasta el expediente con el catálogo de requisitos de la modalidad."
      >
        <div className="space-y-3">
          {desactualizada && !procesando && <AvisoCambiosExpediente proyectoId={proyecto.id} cambios={cambios} />}
          <PanelEvaluacion proyectoId={proyecto.id} evaluacion={evaluacion} contexto={contexto} tieneDocumentos={hayDocumentos} />
        </div>
      </PasoEtapa>

      <PasoEtapa {...propsPaso(pasoRevision)} descripcion="Con el resultado a la vista, decide si el expediente pasa a formulación." ultimo>
        <PanelRevision evaluacion={evaluacion} contexto={contexto} />
      </PasoEtapa>

      <div className="mt-10">
        <SeccionEtapa
          id="modelo-mga"
          titulo="Modelo MGA"
          descripcion="El proyecto como datos: identificación, sitios y cadena de valor, cada cifra con su respaldo. Se arma al aprobar la idea y se completa con el presupuesto."
        >
          <PanelModeloMga
            proyectoId={proyecto.id}
            vista={vistaModelo}
            editable={modeloEditableEn(proyecto.estado)}
          />
        <PanelEvaluacionEconomica vista={vistaModelo} analisis={analisis} editable={modeloEditableEn(proyecto.estado)} />
        {proyecto.modalidad === "oxi_reconstruccion" && <AfectacionesOxiR vista={vistaModelo} editable={modeloEditableEn(proyecto.estado)} />}
        </SeccionEtapa>
      </div>
    </div>
  );
}

export default function EstructuracionPage(props: PageProps<"/proyectos/[id]/estructuracion">) {
  return (
    <Suspense fallback={<CargaEtapa etapa="estructuracion" />}>
      <Estructuracion params={props.params} />
    </Suspense>
  );
}
