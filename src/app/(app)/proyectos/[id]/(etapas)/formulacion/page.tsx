import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PanelFormulacion } from "@/features/formulacion/components/panel-formulacion";
import { obtenerUltimaFormulacion } from "@/features/formulacion/data/obtener-ultima-formulacion";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { ExpedienteProyecto } from "@/features/proyectos/components/expediente/expediente-proyecto";
import { PlazoRevision } from "@/features/proyectos/components/plazo-revision";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { obtenerProyectoPagina } from "@/features/proyectos/server/obtener-proyecto-pagina";
import { etapaAlcanzada, rutaProyecto } from "@/features/proyectos/domain/etapas";
import { clasificacionDisponible, documentosExpediente, driveExpediente } from "@/features/proyectos/server/documentos-expediente";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Formulación" };

/** Formulación: Hugo redacta el documento técnico, el validador lo revisa y una persona lo aprueba. */
async function Formulacion({ params }: { params: PageProps<"/proyectos/[id]/formulacion">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [proyecto, formulacion] = await Promise.all([obtenerProyectoPagina(id), obtenerUltimaFormulacion(id)]);
  if (!proyecto) notFound();
  if (!etapaAlcanzada("formulacion", proyecto.estado)) redirect(rutaProyecto(proyecto));

  const catalogo = catalogoDe(proyecto);
  const radicado = proyecto.estado === "radicado" && proyecto.radicadoEn && catalogo ? { ...catalogo, radicadoEn: proyecto.radicadoEn } : null;

  return (
    <div className="space-y-10">
      {radicado && <PlazoRevision {...radicado} />}
      <SeccionEtapa
        id="documento-tecnico"
        titulo="Documento técnico"
        descripcion="El entregable de esta etapa, con la estructura de la plantilla de la MGA. Lo redacta Hugo y lo revisa el validador antes que tú."
      >
        <PanelFormulacion proyectoId={proyecto.id} formulacion={formulacion} editable={proyecto.estado === "en_formulacion"} />
      </SeccionEtapa>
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
