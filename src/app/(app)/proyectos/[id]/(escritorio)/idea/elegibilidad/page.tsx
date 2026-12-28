import { Suspense } from "react";
import { TarjetaElegibilidad } from "@/features/elegibilidad/components/tarjeta-elegibilidad";
import { SinEmpezar } from "@/features/escritorio/components/sin-empezar";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { municipiosConSoporte } from "@/features/mga/server/municipios-con-soporte";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/components/layout/seccion-etapa";
import { carpetaPorId } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Elegibilidad" };

/** Si el proyecto cabe en su régimen, con la norma de cada regla. */
async function Elegibilidad({ params }: { params: PageProps<"/proyectos/[id]/idea/elegibilidad">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("idea").piezas.find((p) => p.id === "elegibilidad")!;
  const municipiosSustentados = await municipiosConSoporte(proyecto);
  return (
    <SeccionEtapa id="elegibilidad" titulo={titulo} descripcion={descripcion}>
      {proyecto.modalidad ? <TarjetaElegibilidad proyecto={{ ...proyecto, municipiosSustentados }} /> : <SinEmpezar motivo="Se revisa cuando el proyecto tenga modalidad." />}
    </SeccionEtapa>
  );
}

export default function PaginaElegibilidad(props: PageProps<"/proyectos/[id]/idea/elegibilidad">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Elegibilidad params={props.params} />
    </Suspense>
  );
}
