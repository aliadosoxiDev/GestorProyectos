import type { DocumentoVisor } from "../../types";
import { SubirDocumentos } from "@/features/proyectos/components/expediente/subir-documentos";
import { ListaDocumentos } from "./lista-documentos";

export function PasoExpediente({
  proyectoId,
  documentos,
  onSubido,
  onQuitado,
}: {
  proyectoId: string;
  documentos: DocumentoVisor[];
  onSubido: (documento: DocumentoVisor) => void;
  onQuitado: (id: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Documentos del expediente</h2>
          <p className="text-xs text-muted-foreground">
            Sube los soportes que tengas listos. También puedes agregarlos o ajustarlos después desde el proyecto.
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium tabular-nums text-slate-700 dark:bg-white/10 dark:text-slate-200">
          {documentos.length} {documentos.length === 1 ? "archivo" : "archivos"}
        </span>
      </div>
      <SubirDocumentos
        proyectoId={proyectoId}
        compacto={documentos.length > 0}
        existentes={documentos}
        onSubido={onSubido}
      />
      <ListaDocumentos
        proyectoId={proyectoId}
        documentos={documentos}
        onQuitado={onQuitado}
      />
    </div>
  );
}
