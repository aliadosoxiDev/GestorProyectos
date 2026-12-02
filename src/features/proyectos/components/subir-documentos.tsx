"use client";

import { useState, useTransition } from "react";
import { prepararSubida, registrarDocumento } from "@/features/proyectos/actions";
import { archivoSchema, TIPOS_PERMITIDOS } from "@/features/proyectos/schemas";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type DocumentoSubido = { nombre: string; tamanoBytes: number };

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

  function subir(archivos: FileList | null) {
    if (!archivos?.length) return;
    const lista = Array.from(archivos);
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
          if (!pendiente) subir(e.dataTransfer.files);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-white px-6 py-8 text-center hover:border-slate-400",
          arrastrando && "border-slate-500 bg-slate-50",
        )}
      >
        <span className="text-sm font-medium">{pendiente ? progreso : "Selecciona o arrastra los documentos del expediente"}</span>
        <span className="mt-1 text-xs text-slate-500">PDF, imágenes, Word, Excel o texto. Máximo 50 MB por archivo</span>
        <input
          type="file"
          multiple
          accept={TIPOS_PERMITIDOS.join(",")}
          disabled={pendiente}
          onChange={(e) => {
            subir(e.target.files);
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
