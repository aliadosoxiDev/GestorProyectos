import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PanelCertificados } from "@/features/certificados/components/panel-certificados";
import { listarCertificados } from "@/features/certificados/data/listar-certificados";
import { obtenerProyectoCertificados } from "@/features/certificados/data/obtener-proyecto-certificados";
import { certificadosDelProyecto } from "@/features/certificados/domain/catalogo";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Certificados" };

/**
 * Certificados de la entidad territorial: Hugo los redacta con lo que haya en
 * el expediente, en cualquier etapa del proyecto.
 */
async function Certificados({ params }: { params: PageProps<"/proyectos/[id]/certificados">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [proyecto, paquete] = await Promise.all([obtenerProyectoCertificados(id), listarCertificados(id)]);
  if (!proyecto) notFound();
  const { tipos, motivo } = certificadosDelProyecto(proyecto);

  return (
    <SeccionEtapa
      id="certificados"
      titulo="Certificados de la entidad territorial"
      descripcion="Los que firman la gobernación, sus secretarías, los alcaldes y las autoridades étnicas para radicar ante la ART, con el anexo y las solicitudes de cotización. Hugo los redacta con el expediente, sin importar la etapa, y los deja en él."
    >
      <PanelCertificados proyectoId={id} tipos={tipos} motivo={motivo} paquete={paquete} municipios={proyecto.municipios} tieneDocumentos={proyecto.documentos > 0} />
    </SeccionEtapa>
  );
}

export default function CertificadosPage(props: PageProps<"/proyectos/[id]/certificados">) {
  return (
    <Suspense fallback={<CargaEtapa etapa="ideacion" />}>
      <Certificados params={props.params} />
    </Suspense>
  );
}
