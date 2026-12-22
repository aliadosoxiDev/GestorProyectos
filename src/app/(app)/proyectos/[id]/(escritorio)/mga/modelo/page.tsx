import { Suspense } from "react";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { PanelModeloMga } from "@/features/mga/components/panel-modelo-mga";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { obtenerVistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { carpetaPorId } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Modelo MGA" };

/** El proyecto como datos, cada cifra con su respaldo. */
async function Modelo({ params }: { params: PageProps<"/proyectos/[id]/mga/modelo">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("mga").piezas.find((p) => p.id === "modelo")!;
  const vista = await obtenerVistaModelo(proyecto.id);
  return (
    <SeccionEtapa id="modelo-mga" titulo={titulo} descripcion={descripcion}>
      <PanelModeloMga proyectoId={proyecto.id} vista={vista} editable={modeloEditableEn(proyecto.estado)} />
    </SeccionEtapa>
  );
}

export default function PaginaModelo(props: PageProps<"/proyectos/[id]/mga/modelo">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Modelo params={props.params} />
    </Suspense>
  );
}
