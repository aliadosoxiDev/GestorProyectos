import { useState } from "react";
import { EyeIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatoTamano } from "@/lib/formato";
import type { DocumentoVisor } from "../../types";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { IconoDrive } from "@/features/proyectos/components/icono-drive";
import { QuitarDocumento } from "@/features/proyectos/components/expediente/quitar-documento";
import { VisorDocumentoModal } from "@/features/proyectos/components/expediente/visor-documento-modal";

export function ListaDocumentos({
  proyectoId,
  documentos,
  onQuitado,
}: {
  proyectoId: string;
  documentos: DocumentoVisor[];
  onQuitado?: (id: string) => void;
}) {
  const [indiceAbierto, setIndiceAbierto] = useState<number | null>(null);
  if (documentos.length === 0) return null;
  return (
    <>
      <ul className="divide-y divide-border rounded-lg border border-border text-sm">
        {documentos.map((d, index) => (
          <li key={d.id} className="flex items-center gap-x-2 px-3 py-2">
            <button
              type="button"
              onClick={() => setIndiceAbierto(index)}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-x-3 text-left hover:text-azul-marca dark:hover:text-azul-claro-marca"
            >
              <IconoDocumento nombre={d.nombre} />
              <span className="min-w-0 flex-1 truncate">{d.nombre}</span>
            </button>
            {d.origen === "drive" && (
              <span title="Viene de la carpeta de Google Drive." className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                <IconoDrive className="size-3" />
                Drive
              </span>
            )}
            <span className="shrink-0 text-xs text-muted-foreground">{formatoTamano(d.tamanoBytes)}</span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Ver ${d.nombre}`}
              title="Ver documento"
              onClick={() => setIndiceAbierto(index)}
              className="text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
            >
              <EyeIcon />
            </Button>
            {onQuitado && <QuitarDocumento proyectoId={proyectoId} documentoId={d.id} nombre={d.nombre} onQuitado={() => onQuitado(d.id)} />}
          </li>
        ))}
      </ul>
      <VisorDocumentoModal
        proyectoId={proyectoId}
        documentos={documentos}
        indice={indiceAbierto}
        onIndiceChange={setIndiceAbierto}
      />
    </>
  );
}
