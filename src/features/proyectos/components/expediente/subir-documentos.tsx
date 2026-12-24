"use client";

import { useState } from "react";
import { FolderUp, Loader2, Upload } from "lucide-react";
import { ACEPTA_DOCUMENTOS } from "@/features/expediente/domain/archivos-admitidos";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useSubirDocumentos, type OpcionesSubida, type Subida } from "./use-subir-documentos";

export function SubirDocumentos({ compacto, ...opciones }: OpcionesSubida & { compacto?: boolean }) {
  const subida = useSubirDocumentos(opciones);
  return (
    <div className="space-y-2">
      <ZonaSubida subida={subida} compacto={compacto} />
      <AvisosSubida subida={subida} />
    </div>
  );
}

/** Zona punteada para soltar o elegir archivos. */
export function ZonaSubida({
  subida: { pendiente, progreso, subir, soltar },
  compacto = false,
}: {
  subida: Subida;
  /** Con documentos ya cargados basta una franja para agregar más. */
  compacto?: boolean;
}) {
  const [arrastrando, setArrastrando] = useState(false);
  return (
    <div className="space-y-2">
      <label
        // Sin estos manejadores el navegador abre el archivo soltado en vez de subirlo.
        onDragOver={(e) => {
          e.preventDefault();
          if (!pendiente) setArrastrando(true);
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastrando(false);
          soltar(e.dataTransfer);
        }}
        className={cn(
          "flex cursor-pointer rounded-lg border-2 border-dashed border-slate-300 bg-white hover:border-slate-400 dark:border-white/15 dark:bg-[#121824] dark:hover:border-white/30",
          compacto
            ? "items-center gap-3 px-4 py-3 text-left"
            : "flex-col items-center justify-center px-6 py-8 text-center",
          arrastrando && "border-blue-400 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/30",
        )}
      >
        {compacto && (
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300">
            {pendiente ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">
            {pendiente
              ? progreso
              : compacto
                ? "Agrega más documentos"
                : "Selecciona o arrastra los documentos o la carpeta del expediente"}
          </span>
          <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
            {compacto ? "Arrastra archivos o una carpeta, o haz clic para elegirlos" : "PDF, imágenes, Word, Excel, texto o capas de mapa. Máximo 50 MB por archivo"}
          </span>
        </span>
        <input
          type="file"
          multiple
          accept={ACEPTA_DOCUMENTOS}
          disabled={pendiente}
          onChange={(e) => {
            void subir(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
          className="sr-only"
        />
      </label>
      <label
        className={cn(
          "inline-flex items-center gap-1.5 text-xs text-slate-600 underline-offset-2 dark:text-slate-400",
          pendiente ? "opacity-50" : "cursor-pointer hover:underline",
        )}
      >
        <FolderUp size={13} />
        O elige una carpeta completa
        <input
          type="file"
          // React no tipa `webkitdirectory`: se pone a mano para elegir carpetas.
          ref={(el) => el?.setAttribute("webkitdirectory", "")}
          disabled={pendiente}
          onChange={(e) => {
            void subir(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
          className="sr-only"
        />
      </label>
    </div>
  );
}

/** La decisión sobre los archivos repetidos y lo que se avisa al terminar una subida. */
export function AvisosSubida({ subida }: { subida: Subida }) {
  const { repetidos, avisos, errores } = subida;
  return (
    <>
      {repetidos && (
        <div role="alert" className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm dark:border-amber-500/30 dark:bg-amber-950/30">
          <p className="text-amber-900 dark:text-amber-100">
            {repetidos.length === 1
              ? `Ya hay un documento llamado ${repetidos[0]} en el expediente.`
              : `${repetidos.length} archivos se llaman igual que documentos del expediente: ${repetidos.join(", ")}.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => subida.resolverRepetidos("reemplazar")}>
              Reemplazar
            </Button>
            <Button size="sm" variant="outline" onClick={() => subida.resolverRepetidos("ambos")}>
              Conservar ambos
            </Button>
            <Button size="sm" variant="ghost" onClick={subida.cancelarRepetidos}>
              Cancelar
            </Button>
          </div>
          <p className="text-xs text-amber-800/80 dark:text-amber-200/70">
            Al reemplazar se crea una versión nueva y la anterior queda en el historial del documento.
          </p>
        </div>
      )}
      {avisos.map((a) => (
        <p key={a} className="text-sm text-slate-600 dark:text-slate-400">
          {a}
        </p>
      ))}
      {errores.map((e) => (
        <p key={e} className="text-sm text-red-600 dark:text-red-400">
          {e}
        </p>
      ))}
    </>
  );
}
