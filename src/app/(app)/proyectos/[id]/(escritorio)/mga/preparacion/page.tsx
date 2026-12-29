import { Suspense } from "react";
import { AvisoAlcance } from "@/features/escritorio/components/aviso-alcance";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { obtenerAvisoAlcance } from "@/features/escritorio/server/obtener-aviso-alcance";
import { PanelModeloMga } from "@/features/mga/components/panel-modelo-mga";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { obtenerVistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { costosDeCadena } from "@/features/presupuesto/domain/costos-cadena";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/components/layout/seccion-etapa";
import { carpetaPorId } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Preparación" };

/** Preparación de la MGA: localización, cadena de valor, análisis técnico, necesidades, riesgos y operación. */
async function Preparacion({ params }: { params: PageProps<"/proyectos/[id]/mga/preparacion">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("mga").piezas.find((p) => p.id === "preparacion")!;
  const vista = await obtenerVistaModelo(proyecto.id);
  const costos = vista.fila && vista.presupuesto ? costosDeCadena(vista.fila.modelo, vista.presupuesto) : null;
  return (
    <SeccionEtapa id="preparacion" titulo={titulo} descripcion={descripcion}>
      <AvisoAlcance aviso={await obtenerAvisoAlcance(proyecto, "mga")} />
      <PanelModeloMga modulo="preparacion" proyectoId={proyecto.id} vista={vista} costos={costos} editable={modeloEditableEn(proyecto.estado)} />
    </SeccionEtapa>
  );
}

export default function PaginaPreparacion(props: PageProps<"/proyectos/[id]/mga/preparacion">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Preparacion params={props.params} />
    </Suspense>
  );
}
