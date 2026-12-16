"use client";

import { useState, useTransition } from "react";
import { FolderUp, Loader2, Upload } from "lucide-react";
import { prepararSubida, registrarDocumento } from "@/features/proyectos/actions";
import { archivoSchema, ACEPTA_DOCUMENTOS, tipoDeArchivo } from "@/features/proyectos/schemas";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { enParalelo } from "@/lib/en-paralelo";

/** Archivos que se suben a la vez: en serie, 500 archivos tardan varios minutos. */
export const SUBIDAS_SIMULTANEAS = 6;

type DocumentoSubido = { id: string; nombre: string; mimeType: string; tamanoBytes: number };

/** Archivos de sistema que traen las carpetas (.DS_Store, bloqueos de Office): se omiten sin avisar. */
export function esDeSistema(nombre: string) {
  return nombre.startsWith(".") || nombre.startsWith("~$") || nombre === "Thumbs.db" || nombre === "desktop.ini";
}

/**
 * Los archivos soltados, entrando en las carpetas y sus subcarpetas. Las
 * entradas se piden antes del primer `await`: el navegador vacía el
 * `DataTransfer` al terminar el evento.
 */
export async function archivosSoltados(datos: DataTransfer): Promise<File[]> {
  const entradas = Array.from(datos.items, (i) => i.webkitGetAsEntry()).filter((e) => e !== null);
  if (entradas.length === 0) return Array.from(datos.files);
  return (await Promise.all(entradas.map(leerEntrada))).flat();
}

async function leerEntrada(entrada: FileSystemEntry): Promise<File[]> {
  if (entrada.isFile) {
    return [await new Promise<File>((ok, falla) => (entrada as FileSystemFileEntry).file(ok, falla))];
  }
  const lector = (entrada as FileSystemDirectoryEntry).createReader();
  const hijos: FileSystemEntry[] = [];
  // Entrega el contenido por tandas (100 en Chrome): se pide hasta que llegue vacía.
  for (;;) {
    const tanda = await new Promise<FileSystemEntry[]>((ok, falla) => lector.readEntries(ok, falla));
    if (tanda.length === 0) break;
    hijos.push(...tanda);
  }
  return (await Promise.all(hijos.map(leerEntrada))).flat();
}

export function SubirDocumentos({
  proyectoId,
  onSubido,
  compacto = false,
}: {
  proyectoId: string;
  /** Con documentos ya cargados basta una franja para agregar más. */
  compacto?: boolean;
  /** Avisa de cada archivo registrado, para quien lleve su propia lista. */
  onSubido?: (documento: DocumentoSubido) => void;
}) {
  const [pendiente, iniciar] = useTransition();
  const [progreso, setProgreso] = useState<string | null>(null);
  const [errores, setErrores] = useState<string[]>([]);
  const [arrastrando, setArrastrando] = useState(false);

  function subir(archivos: File[]) {
    const lista = archivos.filter((a) => !esDeSistema(a.name));
    if (lista.length === 0) return;
    setErrores([]);

    iniciar(async () => {
      const supabase = createClient();
      const fallos: string[] = [];

      let terminados = 0;
      setProgreso(`Subiendo 0 de ${lista.length}`);
      await enParalelo(lista, SUBIDAS_SIMULTANEAS, async (archivo) => {
        try {
          // Misma validación que el servidor, para fallar antes de subir.
          const validacion = archivoSchema.safeParse({
            proyectoId,
            nombre: archivo.name,
            mimeType: tipoDeArchivo(archivo.name, archivo.type),
            tamanoBytes: archivo.size,
          });
          if (!validacion.success) throw new Error(validacion.error.issues[0].message);
          const datos = validacion.data;
          const { bucket, storagePath, token } = await prepararSubida(datos);
          const { error } = await supabase.storage
            .from(bucket)
            .uploadToSignedUrl(storagePath, token, archivo, { contentType: datos.mimeType });
          if (error) throw error;
          const { id } = await registrarDocumento({ ...datos, storagePath });
          onSubido?.({ id, nombre: datos.nombre, mimeType: datos.mimeType, tamanoBytes: datos.tamanoBytes });
        } catch (e) {
          fallos.push(`${archivo.name}: ${e instanceof Error ? e.message : "error desconocido"}`);
        } finally {
          terminados++;
          setProgreso(`Subiendo ${terminados} de ${lista.length}: ${archivo.name}`);
        }
      });

      setErrores(fallos);
      setProgreso(null);
    });
  }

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
          if (pendiente) return;
          archivosSoltados(e.dataTransfer)
            .then(subir)
            .catch(() => setErrores(["No se pudo leer la carpeta. Intenta elegirla con el botón."]));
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
            {compacto ? "Arrastra archivos o una carpeta, o haz clic para elegirlos" : "PDF, imágenes, Word, Excel o texto. Máximo 50 MB por archivo"}
          </span>
        </span>
        <input
          type="file"
          multiple
          accept={ACEPTA_DOCUMENTOS}
          disabled={pendiente}
          onChange={(e) => {
            subir(Array.from(e.target.files ?? []));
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
            subir(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
          className="sr-only"
        />
      </label>
      {errores.map((e) => (
        <p key={e} className="text-sm text-red-600 dark:text-red-400">
          {e}
        </p>
      ))}
    </div>
  );
}
