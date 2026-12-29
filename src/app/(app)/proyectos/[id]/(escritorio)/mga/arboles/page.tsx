import { Suspense } from "react";
import { SeccionEtapa } from "@/components/layout/seccion-etapa";
import { AvisoAlcance } from "@/features/escritorio/components/aviso-alcance";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { obtenerAvisoAlcance } from "@/features/escritorio/server/obtener-aviso-alcance";
import { PanelArboles } from "@/features/mga/components/panel-arboles";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { obtenerVistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { piezaPorId } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Árboles de problemas y objetivos" };

/** Los dos árboles de la MGA dibujados. Se ven desde Ideación, cuando el modelo ya está armado. */
async function Arboles({ params }: { params: PageProps<"/proyectos/[id]/mga/arboles">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = piezaPorId("mga", "arboles")!;
  const { fila, versiones, desactualizado, hayFuentes, hayDocumento, arbolObjetivos, soportes } = await obtenerVistaModelo(proyecto.id);
  return (
    <SeccionEtapa id="arboles" titulo={titulo} descripcion={descripcion}>
      <AvisoAlcance aviso={await obtenerAvisoAlcance(proyecto, "mga")} />
      <PanelArboles
        proyectoId={proyecto.id}
        vista={{ fila, versiones, desactualizado, hayFuentes, hayDocumento, arbolObjetivos, soportes }}
        editable={modeloEditableEn(proyecto.estado)}
      />
    </SeccionEtapa>
  );
}

export default function PaginaArboles(props: PageProps<"/proyectos/[id]/mga/arboles">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Arboles params={props.params} />
    </Suspense>
  );
}
