import type { SubidaFirmada } from "@/lib/almacen/tipos";

/** Sube un archivo del navegador directo al almacén, con la URL que firmó el servidor. */
export async function subirConUrlFirmada({ url, cabeceras }: SubidaFirmada, archivo: File): Promise<void> {
  const respuesta = await fetch(url, { method: "PUT", headers: cabeceras, body: archivo });
  if (!respuesta.ok) throw new Error(`No se pudo subir el archivo (error ${respuesta.status})`);
}
