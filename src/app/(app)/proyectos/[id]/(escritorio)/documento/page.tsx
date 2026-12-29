import { Suspense } from "react";
import { SinEmpezar } from "@/features/escritorio/components/sin-empezar";
import { AvisoAlcance } from "@/features/escritorio/components/aviso-alcance";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { obtenerAvisoAlcance } from "@/features/escritorio/server/obtener-aviso-alcance";
import { obtenerFormulacionPagina } from "@/features/escritorio/server/consultas-pagina";
import { PanelFormulacion } from "@/features/formulacion/components/panel-formulacion";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/components/layout/seccion-etapa";
import { carpetaPorId, motivoSinEmpezar } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Documento técnico" };

/** El documento técnico que redacta Hugo y aprueba una persona. */
async function Documento({ params }: { params: PageProps<"/proyectos/[id]/documento">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("documento");
  const motivo = motivoSinEmpezar("documento", proyecto.estado);
  const formulacion = await obtenerFormulacionPagina(proyecto.id);

  return (
    <SeccionEtapa id="documento-tecnico" titulo={titulo} descripcion={descripcion}>
      <AvisoAlcance aviso={await obtenerAvisoAlcance(proyecto, "documento")} />
      {motivo ? (
        <SinEmpezar motivo={motivo} />
      ) : (
        <PanelFormulacion proyectoId={proyecto.id} formulacion={formulacion} editable={proyecto.estado === "en_formulacion"} />
      )}
    </SeccionEtapa>
  );
}

export default function PaginaDocumento(props: PageProps<"/proyectos/[id]/documento">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Documento params={props.params} />
    </Suspense>
  );
}
