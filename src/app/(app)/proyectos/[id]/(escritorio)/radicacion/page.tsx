import { Suspense } from "react";
import { CargaCuadricula } from "@/features/escritorio/components/cuadricula-escritorio";
import { VistaCarpeta } from "@/features/escritorio/components/vista-carpeta";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { obtenerPiezas } from "@/features/escritorio/server/obtener-estados";
import { carpetaPorId, motivoSinEmpezar } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Radicación" };

/** La carpeta de la radicación: controles y observaciones. */
async function Carpeta({ params }: { params: PageProps<"/proyectos/[id]/radicacion">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const piezas = motivoSinEmpezar("radicacion", proyecto.estado) ? [] : await obtenerPiezas(proyecto, carpetaPorId("radicacion"));
  return <VistaCarpeta proyecto={proyecto} id="radicacion" piezas={piezas} />;
}

export default function PaginaCarpeta(props: PageProps<"/proyectos/[id]/radicacion">) {
  return (
    <Suspense fallback={<CargaCuadricula />}>
      <Carpeta params={props.params} />
    </Suspense>
  );
}
