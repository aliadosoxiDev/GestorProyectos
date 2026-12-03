"use client";

import { useState, useTransition } from "react";
import { prepararSubida, registrarDocumento } from "@/features/proyectos/actions";
import { archivoSchema, TIPOS_PERMITIDOS } from "@/features/proyectos/schemas";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type DocumentoSubido = { nombre: string; tamanoBytes: number };

/** Archivos de sistema que traen las carpetas (.DS_Store, bloqueos de Office): se omiten sin avisar. */
function esDeSistema(nombre: string) {
  return nombre.startsWith(".") || nombre.startsWith("~$") || nombre === "Thumbs.db" || nombre === "desktop.ini";
}

/**
 * Los archivos soltados, entrando en las carpetas y sus subcarpetas. Las
 * entradas se piden antes del primer `await`: el navegador vacía el
 * `DataTransfer` al terminar el evento.
 */
async function archivosSoltados(datos: DataTransfer): Promise<File[]> {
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
}: {
  proyectoId: string;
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

      for (const [i, archivo] of lista.entries()) {
        setProgreso(`Subiendo ${i + 1} de ${lista.length}: ${archivo.name}`);
        try {
          // Misma validación que el servidor, para fallar antes de subir.
          const validacion = archivoSchema.safeParse({
            proyectoId,
            nombre: archivo.name,
            mimeType: archivo.type,
            tamanoBytes: archivo.size,
          });
          if (!validacion.success) throw new Error(validacion.error.issues[0].message);
          const datos = validacion.data;
          const { bucket, storagePath, token } = await prepararSubida(datos);
          const { error } = await supabase.storage
            .from(bucket)
            .uploadToSignedUrl(storagePath, token, archivo, { contentType: archivo.type });
          if (error) throw error;
          await registrarDocumento({ ...datos, storagePath });
          onSubido?.({ nombre: datos.nombre, tamanoBytes: datos.tamanoBytes });
        } catch (e) {
          fallos.push(`${archivo.name}: ${e instanceof Error ? e.message : "error desconocido"}`);
        }
      }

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
          "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-white px-6 py-8 text-center hover:border-slate-400",
          arrastrando && "border-slate-500 bg-slate-50",
        )}
      >
        <span className="text-sm font-medium">{pendiente ? progreso : "Selecciona o arrastra los documentos o la carpeta del expediente"}</span>
        <span className="mt-1 text-xs text-slate-500">PDF, imágenes, Word, Excel o texto. Máximo 50 MB por archivo</span>
        <input
          type="file"
          multiple
          accept={TIPOS_PERMITIDOS.join(",")}
          disabled={pendiente}
          onChange={(e) => {
            subir(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
          className="sr-only"
        />
      </label>
      <label className={cn("inline-block text-xs text-slate-600 underline-offset-2", pendiente ? "opacity-50" : "cursor-pointer hover:underline")}>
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
        <p key={e} className="text-sm text-red-600">{e}</p>
      ))}
    </div>
  );
}
