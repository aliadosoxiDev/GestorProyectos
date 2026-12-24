import { prepararSubida, registrarDocumento } from "@/features/proyectos/actions";
import { archivoSchema } from "@/features/expediente/schemas";
import { createClient } from "@/lib/supabase/client";
import { tipoDeArchivo } from "@/features/expediente/domain/archivos-admitidos";

/**
 * SHA-256 del archivo en hexadecimal. Con él no se sube una copia de otro
 * documento del expediente ni se crea una versión idéntica a la actual.
 */
export async function huellaArchivo(archivo: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await archivo.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** El archivo con los datos que valida el servidor, o el motivo por el que no se admite. */
export function validarArchivo(proyectoId: string, archivo: File) {
  return archivoSchema.safeParse({
    proyectoId,
    nombre: archivo.name,
    mimeType: tipoDeArchivo(archivo.name, archivo.type),
    tamanoBytes: archivo.size,
  });
}

export type DatosArchivo = NonNullable<ReturnType<typeof validarArchivo>["data"]>;

export type SubidaExpediente =
  | { estado: "subido"; id: string; nombre: string }
  | { estado: "sinCambios"; nombre: string }
  | { estado: "duplicado"; nombre: string; de: string };

/**
 * Sube un archivo ya validado al expediente: pide la URL firmada, lo sube a
 * Storage y lo registra como documento nuevo o, con `reemplazaA`, como
 * versión nueva. Un archivo nuevo idéntico a otro del expediente no se sube.
 */
export async function subirDatosAlExpediente(
  archivo: File,
  datos: DatosArchivo,
  { sha256, reemplazaA = null }: { sha256: string | null; reemplazaA?: string | null },
): Promise<SubidaExpediente> {
  const preparada = await prepararSubida({ ...datos, sha256: reemplazaA ? null : sha256 });
  if ("duplicado" in preparada) return { estado: "duplicado", nombre: datos.nombre, de: preparada.duplicado };
  const { bucket, storagePath, token } = preparada;
  const { error } = await createClient().storage.from(bucket).uploadToSignedUrl(storagePath, token, archivo, { contentType: datos.mimeType });
  if (error) throw error;
  const registrado = await registrarDocumento({ ...datos, storagePath, sha256, reemplazaA });
  return registrado.sinCambios ? { estado: "sinCambios", nombre: datos.nombre } : { estado: "subido", id: registrado.id, nombre: datos.nombre };
}

/** Valida y sube un archivo suelto al expediente. Lanza un error con el motivo si no se admite. */
export async function subirAlExpediente(proyectoId: string, archivo: File): Promise<SubidaExpediente> {
  const validacion = validarArchivo(proyectoId, archivo);
  if (!validacion.success) throw new Error(validacion.error.issues[0].message);
  const sha256 = await huellaArchivo(archivo).catch(() => null);
  return subirDatosAlExpediente(archivo, validacion.data, { sha256 });
}
