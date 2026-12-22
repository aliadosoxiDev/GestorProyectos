import { Suspense } from "react";
import { SinEmpezar } from "@/features/escritorio/components/sin-empezar";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { PanelRevision } from "@/features/evaluaciones/components/panel-evaluacion";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { carpetaPorId, motivoSinEmpezar } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Revisión del equipo" };

/** La decisión de una persona sobre la evaluación. */
async function Revision({ params }: { params: PageProps<"/proyectos/[id]/evaluacion/revision">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("evaluacion").piezas.find((p) => p.id === "revision")!;
  const motivo = motivoSinEmpezar("evaluacion", proyecto.estado);
  return (
    <SeccionEtapa id="revision" titulo={titulo} descripcion={descripcion}>
      {motivo ? (
        <SinEmpezar motivo={motivo} />
      ) : (
        <PanelRevision evaluacion={proyecto.evaluaciones[0]} contexto={{ estado: proyecto.estado, origen: proyecto.origen }} />
      )}
    </SeccionEtapa>
  );
}

export default function PaginaRevision(props: PageProps<"/proyectos/[id]/evaluacion/revision">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Revision params={props.params} />
    </Suspense>
  );
}
