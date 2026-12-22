import { Suspense } from "react";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { listarFormatosPagina } from "@/features/escritorio/server/consultas-pagina";
import { PanelFormatos } from "@/features/formatos/components/panel-formatos";
import { certificadosEnSeccionPropia, datosFormatos, formatosDelProyecto } from "@/features/formatos/domain/catalogo";
import { formatosArrancando } from "@/features/formatos/domain/estados";
import { originalesSubidos } from "@/features/formatos/server/originales";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { carpetaPorId } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Formatos" };

/** Los formatos de la ART que Hugo llena con la idea aprobada. */
async function Formatos({ params }: { params: PageProps<"/proyectos/[id]/idea/formatos">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("idea").piezas.find((p) => p.id === "formatos")!;
  const [ideacion, aprobada, formatos, subidos] = await Promise.all([
    obtenerUltimaIdeacion(proyecto.id),
    obtenerIdeaAprobada(proyecto.id),
    listarFormatosPagina(proyecto.id),
    originalesSubidos(),
  ]);
  const datos = aprobada?.perfil ? datosFormatos(proyecto, aprobada.perfil) : null;
  const diferidos = datos && aprobada?.perfil ? formatosDelProyecto(datos, aprobada.perfil, new Set(subidos.keys())).diferidos : [];

  return (
    <SeccionEtapa id="formatos" titulo={titulo} descripcion={descripcion}>
      <PanelFormatos
        proyectoId={proyecto.id}
        formatos={formatos}
        diferidos={diferidos}
        ideaAprobada={Boolean(aprobada)}
        arrancando={formatosArrancando(ideacion?.estado === "aprobada" ? ideacion : null, formatos)}
        certificadosAparte={certificadosEnSeccionPropia(datos?.modalidad ?? proyecto.modalidad)}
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
