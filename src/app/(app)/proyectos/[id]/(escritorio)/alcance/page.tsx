import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SeccionEtapa } from "@/components/layout/seccion-etapa";
import { PanelAlcance } from "@/features/alcance/components/panel-alcance";
import { listarCambiosAlcance } from "@/features/alcance/data/listar-cambios-alcance";
import { obtenerAlcance } from "@/features/alcance/data/obtener-alcance";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { carpetaPorId } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Alcance" };

/** Qué cubre el proyecto según el equipo, con los cambios que esperan confirmación. */
async function Alcance({ params }: { params: PageProps<"/proyectos/[id]/alcance">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("alcance");
  const [alcance, cambios] = await Promise.all([obtenerAlcance(proyecto.id), listarCambiosAlcance(proyecto.id)]);
  if (!alcance) notFound();
  return (
    <SeccionEtapa id="alcance" titulo={titulo} descripcion={descripcion}>
      <PanelAlcance proyectoId={proyecto.id} alcance={alcance} cambios={cambios} />
    </SeccionEtapa>
  );
}

export default function PaginaAlcance(props: PageProps<"/proyectos/[id]/alcance">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Alcance params={props.params} />
    </Suspense>
  );
}
