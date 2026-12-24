import { archivoHugo, nombreVisible } from "@/features/conversaciones/documentos";
import { comienzoPalabra, palabrasBusqueda, textoPlano } from "@/features/conversaciones/domain/palabras-busqueda";
import { CARPETA_ARCHIVO_HUGO, NOMBRE_ARCHIVO_HUGO } from "@/lib/nombre-archivo-hugo";

/** Un mensaje encontrado va completo hasta este largo: los avisos y las descargas suelen ir al final. */
export const MAX_MENSAJE_ENCONTRADO = 3000;

const ENLACE = new RegExp(String.raw`\[[^\]]*\]\([^)\s]*/api/documentos-hugo/(${CARPETA_ARCHIVO_HUGO})/(${NOMBRE_ARCHIVO_HUGO})[^)\s]*\)`, "g");

/** Dónde empieza el tramo: antes de la frase buscada o, si no está, del que reúne más de sus palabras. */
function inicioTramo(texto: string, consulta: string) {
  const plano = textoPlano(texto);
  const frase = plano.indexOf(textoPlano(consulta));
  if (frase >= 0) return frase;
  const lugares = palabrasBusqueda(consulta).flatMap((palabra) =>
    [...plano.matchAll(new RegExp(String.raw`\b${comienzoPalabra(palabra)}`, "g"))].map((m) => ({ palabra, en: m.index })),
  );
  const juntas = (desde: number) => new Set(lugares.filter((l) => l.en >= desde && l.en < desde + MAX_MENSAJE_ENCONTRADO - 500).map((l) => l.palabra)).size;
  return lugares.map((l) => ({ en: l.en, comunes: juntas(l.en) })).sort((a, b) => b.comunes - a.comunes || a.en - b.en)[0]?.en ?? 0;
}

/**
 * Un mensaje que encontró `buscarHilos`, como lo lee Hugo: su texto sin los
 * enlaces, con el aviso de que ese archivo no está en el chat abierto, los
 * archivos que entregó aparte y, si es muy largo, el tramo
 * alrededor de lo buscado con el aviso de que está recortado.
 */
export function mensajeEncontrado(texto: string, consulta: string) {
  const archivos = [...texto.matchAll(ENLACE)].flatMap(([, carpeta, archivo]) => (archivoHugo.safeParse({ carpeta, archivo }).success ? [archivo] : []));
  const limpio = texto.replace(ENLACE, (_, _carpeta, archivo: string) => `(Aquí se entregó ${nombreVisible(archivo)}. En este chat todavía no está: llama a entregarArchivo con ${archivo})`).trim();
  const extra = archivos.length > 0 ? { archivos: [...new Set(archivos)] } : {};
  if (limpio.length <= MAX_MENSAJE_ENCONTRADO) return { mensaje: limpio, ...extra };
  const posicion = inicioTramo(limpio, consulta);
  const desde = Math.min(Math.max(0, posicion - 500), limpio.length - MAX_MENSAJE_ENCONTRADO);
  return { mensaje: limpio.slice(desde, desde + MAX_MENSAJE_ENCONTRADO), recortado: true, ...extra };
}
