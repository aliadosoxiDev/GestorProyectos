import { Suspense } from "react";
import { SinEmpezar } from "@/features/escritorio/components/sin-empezar";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { obtenerVistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { carpetaPorId } from "@/features/proyectos/domain/escritorio";
import { AfectacionesOxiR } from "@/features/radicacion/components/afectaciones-oxi-r";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Afectaciones" };

/** Las afectaciones acreditadas de un proyecto de OxI para la Reconstrucción. */
async function Afectaciones({ params }: { params: PageProps<"/proyectos/[id]/mga/afectaciones">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("mga").piezas.find((p) => p.id === "afectaciones")!;
  const vista = await obtenerVistaModelo(proyecto.id);
  return (
    <SeccionEtapa id="afectaciones" titulo={titulo} descripcion={descripcion}>
      {proyecto.modalidad !== "oxi_reconstruccion" ? (
        <SinEmpezar motivo="Solo aplica a Obras por Impuestos para la Reconstrucción." />
      ) : vista.fila ? (
        <AfectacionesOxiR vista={vista} editable={modeloEditableEn(proyecto.estado)} />
      ) : (
        <SinEmpezar motivo="Se acreditan sobre el modelo MGA, que se arma al aprobar la idea." />
      )}
    </SeccionEtapa>
  );
}

export default function PaginaAfectaciones(props: PageProps<"/proyectos/[id]/mga/afectaciones">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Afectaciones params={props.params} />
    </Suspense>
  );
}
