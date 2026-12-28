import { Suspense } from "react";
import { CargaCuadricula } from "@/features/escritorio/components/cuadricula-escritorio";
import { VistaCarpeta } from "@/features/escritorio/components/vista-carpeta";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { obtenerPiezas } from "@/features/escritorio/server/obtener-estados";
import { carpetaPorId, motivoSinEmpezar } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "MGA" };

/** La carpeta de la MGA: los árboles, los cuatro módulos de la MGA Web y las afectaciones. */
async function Carpeta({ params }: { params: PageProps<"/proyectos/[id]/mga">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const piezas = motivoSinEmpezar("mga", proyecto.estado) ? [] : await obtenerPiezas(proyecto, carpetaPorId("mga"));
  return <VistaCarpeta proyecto={proyecto} id="mga" piezas={piezas} />;
}

export default function PaginaCarpeta(props: PageProps<"/proyectos/[id]/mga">) {
  return (
    <Suspense fallback={<CargaCuadricula />}>
      <Carpeta params={props.params} />
    </Suspense>
  );
}
