import { Suspense } from "react";
import { SinEmpezar } from "@/features/escritorio/components/sin-empezar";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { hoyEnColombia } from "@/features/presupuesto/domain/fecha";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { carpetaPorId, motivoSinEmpezar } from "@/features/proyectos/domain/escritorio";
import { ObservacionesRadicacion } from "@/features/radicacion/components/observaciones-radicacion";
import { listarObservaciones } from "@/features/radicacion/data/listar-observaciones";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Observaciones de la radicación" };

/** Lo que devolvieron las entidades después de radicar. */
async function Observaciones({ params }: { params: PageProps<"/proyectos/[id]/radicacion/observaciones">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("radicacion").piezas.find((p) => p.id === "observaciones")!;
  const motivo = motivoSinEmpezar("radicacion", proyecto.estado);
  const observaciones = await listarObservaciones(proyecto.id);
  const abiertas = observaciones.length > 0 || proyecto.estado === "radicado";

  return (
    <SeccionEtapa id="observaciones" titulo={titulo} descripcion={descripcion}>
      {abiertas ? (
        <ObservacionesRadicacion proyectoId={proyecto.id} observaciones={observaciones} hoy={hoyEnColombia()} editable={proyecto.estado === "radicado"} />
      ) : (
        <SinEmpezar motivo={motivo ?? "Se registran cuando el proyecto esté radicado."} />
      )}
    </SeccionEtapa>
  );
}

export default function PaginaObservaciones(props: PageProps<"/proyectos/[id]/radicacion/observaciones">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Observaciones params={props.params} />
    </Suspense>
  );
}
