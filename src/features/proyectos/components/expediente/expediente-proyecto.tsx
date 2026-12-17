import type { DocumentoVisor, DriveExpediente } from "@/features/proyectos/types";
import { ListaExpediente } from "./lista-expediente";
import { SubirDocumentos } from "./subir-documentos";
import { TarjetaDrive } from "./tarjeta-drive";

export function ExpedienteProyecto({
  proyectoId,
  documentos,
  drive,
  clasificacionDisponible,
}: {
  proyectoId: string;
  clasificacionDisponible: boolean;
  documentos: DocumentoVisor[];
  /** Carpeta de Google Drive del proyecto. Sin ella no se ofrece vincular una. */
  drive?: DriveExpediente;
}) {
  const hayDocumentos = documentos.length > 0;

  return (
    <div className="space-y-3">
      {drive && <TarjetaDrive proyectoId={proyectoId} drive={drive} />}
      {hayDocumentos && <ListaExpediente clasificacionDisponible={clasificacionDisponible} proyectoId={proyectoId} documentos={documentos} />}
      <SubirDocumentos proyectoId={proyectoId} compacto={hayDocumentos} existentes={documentos} />
    </div>
  );
}
