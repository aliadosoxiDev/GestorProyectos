import "server-only";
import { descargarDocumento } from "@/lib/storage";

/**
 * Caché en memoria de los documentos descargados para el chat. Cada pregunta
 * manda el expediente completo al modelo y sin esto se bajaría todo de Storage
 * en cada turno. Es seguro guardar por ruta porque una ruta nunca cambia de
 * contenido: `rutaDocumento` lleva un UUID y reemplazar un archivo crea otra.
 * Vive mientras viva la instancia y se limita por bytes, sacando primero lo
 * usado hace más tiempo.
 */
const MAX_BYTES_CACHE = 150 * 1024 * 1024;

const cache = new Map<string, Uint8Array>();
let bytesEnCache = 0;
/** Descargas en curso, para que dos preguntas a la vez no bajen el mismo archivo dos veces. */
const enCurso = new Map<string, Promise<Uint8Array>>();

function guardar(ruta: string, contenido: Uint8Array) {
  if (contenido.byteLength > MAX_BYTES_CACHE) return;
  cache.set(ruta, contenido);
  bytesEnCache += contenido.byteLength;
  for (const [vieja, datos] of cache) {
    if (bytesEnCache <= MAX_BYTES_CACHE) break;
    cache.delete(vieja);
    bytesEnCache -= datos.byteLength;
  }
}

export async function descargarConCache(ruta: string): Promise<Uint8Array> {
  const guardado = cache.get(ruta);
  if (guardado) {
    // Reinsertar lo marca como el más reciente (el Map conserva el orden de inserción).
    cache.delete(ruta);
    cache.set(ruta, guardado);
    return guardado;
  }

  const pendiente = enCurso.get(ruta);
  if (pendiente) return pendiente;

  const descarga = descargarDocumento(ruta)
    .then((contenido) => {
      guardar(ruta, contenido);
      return contenido;
    })
    .finally(() => enCurso.delete(ruta));
  enCurso.set(ruta, descarga);
  return descarga;
}
