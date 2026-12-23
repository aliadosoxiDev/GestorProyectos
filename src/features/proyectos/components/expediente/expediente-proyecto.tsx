"use client";

import { Loader2, Upload } from "lucide-react";
import { useState } from "react";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import type { DocumentoVisor, DriveExpediente } from "@/features/proyectos/types";
import { BotonAgregar } from "./boton-agregar";
import { ListaExpediente } from "./lista-expediente";
import { AvisosSubida, ZonaSubida } from "./subir-documentos";
import { CarpetaVinculada, useVincularDrive, VincularCarpeta } from "./tarjeta-drive";
import { useSubirDocumentos } from "./use-subir-documentos";

/**
 * La página del expediente: un solo botón para agregar, la carpeta de Drive si
 * hay una vinculada y los documentos por categoría. Los archivos se pueden
 * soltar en cualquier parte de la sección.
 */
export function ExpedienteProyecto({
  titulo,
  descripcion,
  proyectoId,
  documentos,
  drive,
  clasificacionDisponible,
}: {
  titulo: string;
  /** Para qué sirve el expediente. Con documentos se muestra cuántos hay. */
  descripcion: string;
  proyectoId: string;
  clasificacionDisponible: boolean;
  documentos: DocumentoVisor[];
  /** Carpeta de Google Drive del proyecto. Sin ella no se ofrece vincular una. */
  drive?: DriveExpediente;
}) {
  const [arrastrando, setArrastrando] = useState(false);
  const subida = useSubirDocumentos({ proyectoId, existentes: documentos });
  const vinculo = useVincularDrive(proyectoId, drive);
  const total = documentos.length;

  return (
    <div
      className="relative min-h-[60vh]"
      onDragEnter={(e) => {
        if (!subida.pendiente && e.dataTransfer.types.includes("Files")) setArrastrando(true);
      }}
      // Sin estos manejadores el navegador abre el archivo soltado en vez de subirlo.
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        setArrastrando(false);
        // La zona punteada ya recibió lo que se soltó en ella.
        if (e.defaultPrevented) return;
        e.preventDefault();
        subida.soltar(e.dataTransfer);
      }}
    >
      <SeccionEtapa
        id="expediente"
        titulo={titulo}
        descripcion={total === 0 ? descripcion : total === 1 ? "1 archivo" : `${total} archivos`}
        accion={<BotonAgregar subida={subida} vinculo={vinculo} />}
      >
        <VincularCarpeta vinculo={vinculo} />
        {drive?.carpeta && <CarpetaVinculada proyectoId={proyectoId} carpeta={drive.carpeta} correo={drive.correo} />}
        {total > 0 && subida.pendiente && (
          <p role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
            <Loader2 size={14} className="shrink-0 motion-safe:animate-spin" aria-hidden />
            <span className="truncate">{subida.progreso}</span>
          </p>
        )}
        <AvisosSubida subida={subida} />
        {total > 0 ? (
          <ListaExpediente clasificacionDisponible={clasificacionDisponible} proyectoId={proyectoId} documentos={documentos} />
        ) : (
          <ZonaSubida subida={subida} />
        )}
      </SeccionEtapa>
      {arrastrando && (
        // Cubre la sección mientras se arrastra: así salir de ella se detecta una sola vez.
        <div
          onDragLeave={() => setArrastrando(false)}
          className="absolute inset-0 z-20 rounded-xl border-2 border-dashed border-blue-400 bg-blue-50/90 dark:border-blue-500 dark:bg-blue-950/90"
        >
          <p className="pointer-events-none sticky top-1/3 flex flex-col items-center gap-2 py-16 text-sm font-medium text-blue-900 dark:text-blue-100">
            <Upload size={20} aria-hidden />
            Suelta los archivos para agregarlos al expediente
          </p>
        </div>
      )}
    </div>
  );
}
