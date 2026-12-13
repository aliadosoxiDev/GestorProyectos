import type { DocumentoVisor } from "@/features/proyectos/types";
import { ListaExpediente } from "./lista-expediente";
import { SubirDocumentos } from "./subir-documentos";

export function ExpedienteProyecto({
  proyectoId,
  documentos,
}: {
  proyectoId: string;
  documentos: DocumentoVisor[];
}) {
  const hayDocumentos = documentos.length > 0;

  return (
    <div className="space-y-3">
      {hayDocumentos && <ListaExpediente proyectoId={proyectoId} documentos={documentos} />}
      <SubirDocumentos proyectoId={proyectoId} compacto={hayDocumentos} />
    </div>
  );
}
