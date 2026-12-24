import { archivoHugo, nombreVisible } from "@/features/conversaciones/documentos";
import { CARPETA_ARCHIVO_HUGO, NOMBRE_ARCHIVO_HUGO } from "@/lib/nombre-archivo-hugo";

/** Un mensaje encontrado va completo hasta este largo: los avisos y las descargas suelen ir al final. */
export const MAX_MENSAJE_ENCONTRADO = 3000;

const ENLACE = new RegExp(String.raw`\[[^\]]*\]\([^)\s]*/api/documentos-hugo/(${CARPETA_ARCHIVO_HUGO})/(${NOMBRE_ARCHIVO_HUGO})[^)\s]*\)`, "g");

/**
 * Un mensaje que encontró `buscarHilos`, como lo lee Hugo: su texto sin los
 * enlaces, los archivos que entregó aparte y, si es muy largo, el tramo
 * alrededor de lo buscado con el aviso de que está recortado.
 */
export function mensajeEncontrado(texto: string, consulta: string) {
  const archivos = [...texto.matchAll(ENLACE)].flatMap(([, carpeta, archivo]) => (archivoHugo.safeParse({ carpeta, archivo }).success ? [archivo] : []));
  const limpio = texto.replace(ENLACE, (_, _carpeta, archivo: string) => nombreVisible(archivo)).trim();
  const extra = archivos.length > 0 ? { archivos: [...new Set(archivos)] } : {};
  if (limpio.length <= MAX_MENSAJE_ENCONTRADO) return { mensaje: limpio, ...extra };
  const posicion = Math.max(0, limpio.toLowerCase().indexOf(consulta.toLowerCase()));
  const desde = Math.min(Math.max(0, posicion - 500), limpio.length - MAX_MENSAJE_ENCONTRADO);
  return { mensaje: limpio.slice(desde, desde + MAX_MENSAJE_ENCONTRADO), recortado: true, ...extra };
}
