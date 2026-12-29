import { Suspense } from "react";
import { AvisoAlcance } from "@/features/escritorio/components/aviso-alcance";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { obtenerAvisoAlcance } from "@/features/escritorio/server/obtener-aviso-alcance";
import { obtenerFormatosPagina } from "@/features/escritorio/server/consultas-pagina";
import { PanelFormatos } from "@/features/formatos/components/panel-formatos";
import { certificadosEnSeccionPropia } from "@/features/formatos/domain/catalogo";
import { AvisoVariosDepartamentos } from "@/features/proyectos/components/aviso-varios-departamentos";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/components/layout/seccion-etapa";
import { carpetaPorId } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Formatos" };

/** Los formatos de la ART que Hugo llena en cada etapa. */
async function Formatos({ params }: { params: PageProps<"/proyectos/[id]/idea/formatos">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("idea").piezas.find((p) => p.id === "formatos")!;
  const vista = await obtenerFormatosPagina(proyecto);

  return (
    <SeccionEtapa id="formatos" titulo={titulo} descripcion={descripcion}>
      <AvisoAlcance aviso={await obtenerAvisoAlcance(proyecto, "formatos")} />
      <AvisoVariosDepartamentos proyecto={proyecto} que="Los certificados y modelos de esta sección se llenan para" />
      <PanelFormatos
        proyectoId={proyecto.id}
        formatos={vista.formatos}
        diferidos={vista.diferidos}
        enExpediente={vista.enExpediente}
        ideaAprobada={vista.ideaAprobada}
        porLlenar={vista.porLlenar}
        arrancando={vista.arrancando}
        certificadosAparte={certificadosEnSeccionPropia(proyecto.modalidad)}
      />
    </SeccionEtapa>
  );
}

export default function PaginaFormatos(props: PageProps<"/proyectos/[id]/idea/formatos">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Formatos params={props.params} />
    </Suspense>
  );
}
