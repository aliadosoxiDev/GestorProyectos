import { Suspense } from "react";
import { CargaCuadricula } from "@/features/escritorio/components/cuadricula-escritorio";
import { VistaCarpeta } from "@/features/escritorio/components/vista-carpeta";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { obtenerPiezas } from "@/features/escritorio/server/obtener-estados";
import { carpetaPorId, motivoSinEmpezar } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Requisitos y revisión" };

/** La carpeta de la evaluación: requisitos y decisión del equipo. */
async function Carpeta({ params }: { params: PageProps<"/proyectos/[id]/evaluacion">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const piezas = motivoSinEmpezar("evaluacion", proyecto.estado) ? [] : await obtenerPiezas(proyecto, carpetaPorId("evaluacion"));
  return <VistaCarpeta proyecto={proyecto} id="evaluacion" piezas={piezas} />;
}

export default function PaginaCarpeta(props: PageProps<"/proyectos/[id]/evaluacion">) {
  return (
    <Suspense fallback={<CargaCuadricula />}>
      <Carpeta params={props.params} />
    </Suspense>
  );
}
