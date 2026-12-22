import { Suspense } from "react";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { ExpedienteProyecto } from "@/features/proyectos/components/expediente/expediente-proyecto";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { carpetaPorId } from "@/features/proyectos/domain/escritorio";
import { clasificacionDisponible, documentosExpediente, driveExpediente } from "@/features/proyectos/server/documentos-expediente";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Expediente" };

/** Los soportes del proyecto y su carpeta de Drive. */
async function Expediente({ params }: { params: PageProps<"/proyectos/[id]/expediente">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("expediente");
  return (
    <SeccionEtapa id="expediente" titulo={titulo} descripcion={descripcion}>
      <ExpedienteProyecto
        clasificacionDisponible={clasificacionDisponible}
        proyectoId={proyecto.id}
        documentos={documentosExpediente(proyecto)}
        drive={driveExpediente(proyecto)}
      />
    </SeccionEtapa>
  );
}

export default function PaginaExpediente(props: PageProps<"/proyectos/[id]/expediente">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Expediente params={props.params} />
    </Suspense>
  );
}
