"use client";

import { BookOpen, EyeIcon } from "lucide-react";
import { useState } from "react";
import { AnimatedList } from "@/components/ui/animated-list";
import { Button } from "@/components/ui/button";
import { formatoTamano } from "@/lib/formato";
import type { DocumentoVisor } from "@/features/proyectos/types";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { IconoDrive } from "@/features/proyectos/components/icono-drive";
import { DecisionEliminadoDrive } from "./decision-eliminado-drive";
import { QuitarDocumento } from "./quitar-documento";
import { VisorDocumentoModal } from "./visor-documento-modal";

/**
 * Lista interactiva del expediente del proyecto. Al hacer clic en cualquier
 * documento (o en su icono de vista previa) se abre el visor modal.
 */
export function ListaExpediente({
  proyectoId,
  documentos,
}: {
  proyectoId: string;
  documentos: DocumentoVisor[];
}) {
  const [indiceAbierto, setIndiceAbierto] = useState<number | null>(null);

  return (
    <>
      <AnimatedList
        aria-label="Documentos del expediente"
        itemClassName="cursor-pointer"
        onItemSelect={(_, index) => setIndiceAbierto(index)}
        items={documentos.map((d, index) => ({
          id: d.id,
          icono: <IconoDocumento nombre={d.nombre} />,
          titulo: d.nombre,
          descripcion: d.eliminadoEnDrive ? (
            <DecisionEliminadoDrive proyectoId={proyectoId} documentoId={d.id} />
          ) : d.esReferencia ? (
            <span className="inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-300">
              <BookOpen size={12} className="shrink-0" />
              Documento de la biblioteca de referencia. El agente ya lo conoce y no lo cuenta como soporte, puedes quitarlo.
            </span>
          ) : null,
          meta: (
            <span className="inline-flex items-center gap-x-2">
              {d.origen === "drive" && (
                <span title="Viene de la carpeta de Google Drive. Se cambia en Drive." className="inline-flex items-center gap-1">
                  <IconoDrive className="size-3" />
                  Drive
                </span>
              )}
              {d.numero !== undefined && d.numero > 1 && <span title="Versión actual">v{d.numero}</span>}
              <span>{formatoTamano(d.tamanoBytes)}</span>
            </span>
          ),
          accion: (
            <div className="flex items-center gap-0.5">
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
              <QuitarDocumento
                proyectoId={proyectoId}
                documentoId={d.id}
                nombre={d.nombre}
                onQuitado={() => setIndiceAbierto(null)}
              />
            </div>
          ),
        }))}
      />

      <VisorDocumentoModal
        proyectoId={proyectoId}
        documentos={documentos}
        indice={indiceAbierto}
        onIndiceChange={setIndiceAbierto}
      />
    </>
  );
}
