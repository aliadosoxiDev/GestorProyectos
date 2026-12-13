"use client";

import { BookOpen, EyeIcon } from "lucide-react";
import { useState } from "react";
import { AnimatedList } from "@/components/ui/animated-list";
import { Button } from "@/components/ui/button";
import { formatoTamano } from "@/lib/formato";
import type { DocumentoVisor } from "@/features/proyectos/types";
import { IconoDocumento } from "@/components/icono-documento";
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
          descripcion: d.esReferencia && (
            <span className="inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-300">
              <BookOpen size={12} className="shrink-0" />
              Documento de la biblioteca de referencia. El agente ya lo conoce y no lo cuenta como soporte, puedes quitarlo.
            </span>
          ),
          meta: formatoTamano(d.tamanoBytes),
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
