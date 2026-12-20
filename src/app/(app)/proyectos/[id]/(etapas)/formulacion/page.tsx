import { AfectacionesOxiR } from "@/features/radicacion/components/afectaciones-oxi-r";
import { PanelEvaluacionEconomica } from "@/features/evaluacion-economica/components/panel-evaluacion";
import { obtenerAnalisisEconomico } from "@/features/evaluacion-economica/server/obtener-analisis";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PanelFormulacion } from "@/features/formulacion/components/panel-formulacion";
import { obtenerUltimaFormulacion } from "@/features/formulacion/data/obtener-ultima-formulacion";
import { PanelModeloMga } from "@/features/mga/components/panel-modelo-mga";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { obtenerVistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { PanelRadicacion } from "@/features/radicacion/components/panel-radicacion";
import { obtenerInsumosRadicacion } from "@/features/radicacion/data/obtener-insumos-radicacion";
import { listarObservaciones } from "@/features/radicacion/data/listar-observaciones";
import { ObservacionesRadicacion } from "@/features/radicacion/components/observaciones-radicacion";
import { hoyEnColombia } from "@/features/presupuesto/domain/fecha";
import { revisarRadicacion } from "@/features/radicacion/domain/controles";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { ExpedienteProyecto } from "@/features/proyectos/components/expediente/expediente-proyecto";
import { PlazoRevision } from "@/features/proyectos/components/plazo-revision";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { obtenerProyectoPagina } from "@/features/proyectos/server/obtener-proyecto-pagina";
import { etapaAlcanzada, rutaProyecto } from "@/features/proyectos/domain/etapas";
import { clasificacionDisponible, documentosExpediente, driveExpediente } from "@/features/proyectos/server/documentos-expediente";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Formulación" };

/**
 * Formulación: Hugo redacta el documento técnico, el validador lo revisa y una
 * persona lo aprueba. Con los controles de radicación en orden, una persona lo
 * declara listo para radicar.
 */
async function Formulacion({ params }: { params: PageProps<"/proyectos/[id]/formulacion">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [proyecto, formulacion, insumosRadicacion, vistaModelo, observaciones] = await Promise.all([
    obtenerProyectoPagina(id),
    obtenerUltimaFormulacion(id),
    obtenerInsumosRadicacion(id),
    obtenerVistaModelo(id),
    listarObservaciones(id),
  ]);
  if (!proyecto) notFound();
  if (!etapaAlcanzada("formulacion", proyecto.estado)) redirect(rutaProyecto(proyecto));
  const analisis = await obtenerAnalisisEconomico(vistaModelo);

  const catalogo = catalogoDe(proyecto);
  const radicado = proyecto.estado === "radicado" && proyecto.radicadoEn && catalogo ? { ...catalogo, radicadoEn: proyecto.radicadoEn } : null;

  const conObservaciones = observaciones.length > 0 || proyecto.estado === "radicado";

  return (
    <div className="space-y-10">
      {radicado && <PlazoRevision {...radicado} />}
      {conObservaciones && (
        <SeccionEtapa
          id="observaciones"
          titulo="Observaciones de la radicación"
          descripcion="Lo que devolvieron la ART o el ministerio, con su plazo y la respuesta del equipo. Responder guarda una foto del modelo MGA."
        >
          <ObservacionesRadicacion proyectoId={proyecto.id} observaciones={observaciones} hoy={hoyEnColombia()} editable={proyecto.estado === "radicado"} />
        </SeccionEtapa>
      )}
      <SeccionEtapa
        id="documento-tecnico"
        titulo="Documento técnico"
        descripcion="El entregable de esta etapa, con la estructura de la plantilla de la MGA. Lo redacta Hugo y lo revisa el validador antes que tú."
      >
        <PanelFormulacion proyectoId={proyecto.id} formulacion={formulacion} editable={proyecto.estado === "en_formulacion"} />
      </SeccionEtapa>
      <SeccionEtapa
        id="modelo-mga"
        titulo="Modelo MGA"
        descripcion="El proyecto como datos: identificación, sitios y cadena de valor, cada cifra con su respaldo. Sale de la idea aprobada, los árboles del documento técnico y el presupuesto."
      >
        <PanelModeloMga proyectoId={proyecto.id} vista={vistaModelo} editable={modeloEditableEn(proyecto.estado)} />
        <PanelEvaluacionEconomica vista={vistaModelo} analisis={analisis} editable={modeloEditableEn(proyecto.estado)} />
        {proyecto.modalidad === "oxi_reconstruccion" && <AfectacionesOxiR vista={vistaModelo} editable={modeloEditableEn(proyecto.estado)} />}
      </SeccionEtapa>
      {insumosRadicacion && (
        <SeccionEtapa
          id="radicacion"
          titulo="Controles de radicación"
          descripcion="Lo que el gestor comprueba antes de que una persona declare el proyecto listo para radicar. Aprobar el documento técnico no basta."
        >
          <PanelRadicacion proyectoId={proyecto.id} revision={revisarRadicacion(insumosRadicacion)} editable={proyecto.estado === "en_formulacion"} />
        </SeccionEtapa>
      )}
      <SeccionEtapa id="expediente" titulo="Expediente" descripcion="Los soportes que se reunieron y evaluaron en las etapas anteriores.">
        <ExpedienteProyecto clasificacionDisponible={clasificacionDisponible} proyectoId={proyecto.id} documentos={documentosExpediente(proyecto)} drive={driveExpediente(proyecto)} />
      </SeccionEtapa>
    </div>
  );
}

export default function FormulacionPage(props: PageProps<"/proyectos/[id]/formulacion">) {
  return (
    <Suspense fallback={<CargaEtapa etapa="formulacion" />}>
      <Formulacion params={props.params} />
    </Suspense>
  );
}
