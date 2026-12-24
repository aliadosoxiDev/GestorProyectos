import { Loader2 } from "lucide-react";
import { IconoDrive } from "@/features/proyectos/components/icono-drive";
import type { CarpetaDriveBorrador } from "@/features/expediente/schemas";
import type { DocumentoVisor } from "@/features/expediente/types";
import { SubirDocumentos } from "@/features/proyectos/components/expediente/subir-documentos";
import { ListaDocumentos } from "./lista-documentos";

export function PasoExpediente({
  proyectoId,
  documentos,
  carpetaDrive,
  sincronizandoDrive,
  onSubido,
  onQuitado,
}: {
  proyectoId: string;
  documentos: DocumentoVisor[];
  carpetaDrive?: CarpetaDriveBorrador | null;
  sincronizandoDrive?: boolean;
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
      {carpetaDrive && (
        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-[#121824]">
          <IconoDrive className="mt-0.5 size-4" />
          <div className="min-w-0">
            <p className="truncate font-medium text-slate-900 dark:text-slate-100">{carpetaDrive.nombre}</p>
            <p className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
              {sincronizandoDrive ? (
                <>
                  <Loader2 size={12} className="shrink-0 animate-spin" />
                  <span>Copiando los archivos al expediente en segundo plano. Puedes continuar sin esperar.</span>
                </>
              ) : (
                <span>Carpeta de Google Drive vinculada</span>
              )}
            </p>
          </div>
        </div>
      )}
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
