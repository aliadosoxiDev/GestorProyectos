import { Suspense } from "react";
import { SinEmpezar } from "@/features/escritorio/components/sin-empezar";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { carpetaPorId, motivoSinEmpezar } from "@/features/proyectos/domain/escritorio";
import { PanelRadicacion } from "@/features/radicacion/components/panel-radicacion";
import { obtenerInsumosRadicacion } from "@/features/radicacion/data/obtener-insumos-radicacion";
import { revisarRadicacion } from "@/features/radicacion/domain/controles";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Controles de radicación" };

/** Lo que se comprueba antes de declarar el proyecto listo para radicar. */
async function Controles({ params }: { params: PageProps<"/proyectos/[id]/radicacion/controles">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("radicacion").piezas.find((p) => p.id === "controles")!;
  const motivo = motivoSinEmpezar("radicacion", proyecto.estado);
  const insumos = motivo ? null : await obtenerInsumosRadicacion(proyecto.id);

  return (
    <SeccionEtapa id="radicacion" titulo={titulo} descripcion={descripcion}>
      {insumos ? (
        <PanelRadicacion proyectoId={proyecto.id} revision={revisarRadicacion(insumos)} editable={proyecto.estado === "en_formulacion"} />
      ) : (
        <SinEmpezar motivo={motivo ?? "Todavía no hay controles que revisar."} />
      )}
    </SeccionEtapa>
  );
}

export default function PaginaControles(props: PageProps<"/proyectos/[id]/radicacion/controles">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Controles params={props.params} />
    </Suspense>
  );
}
