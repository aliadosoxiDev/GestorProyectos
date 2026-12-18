import "server-only";

/** Las posiciones se refieren al texto extraído de una versión, nunca al nombre de archivo. */
export type FuenteLote = { versionId: string; longitud: number; limite: number };
export type Segmento = { versionId: string; inicio: number; fin: number };
export type Hallazgo = { versionId: string; desde: number; codigo: string };
export type Seleccion = { segmento: number; evidencias: { bloque: number; codigo: string }[] };

const MAX_CARACTERES = 180_000;
const MAX_SEGMENTOS = 24;
export const BLOQUE = 1_000;

/** Un archivo muy largo continúa en otro paso. El plan no transporta texto. */
export function dividirEnLotes(fuentes: FuenteLote[], disponible = MAX_CARACTERES): Segmento[][] {
  const maximo = Math.max(1, Math.min(disponible, MAX_CARACTERES));
  const lotes: Segmento[][] = [];
  let lote: Segmento[] = [];
  let ocupado = 0;
  for (const { versionId, longitud, limite } of fuentes) {
    if (longitud <= limite) continue;
    for (let inicio = 0; inicio < longitud;) {
      if (lote.length >= MAX_SEGMENTOS || ocupado === maximo ||
          (ocupado && longitud - inicio > maximo - ocupado)) {
        lotes.push(lote);
        lote = [];
        ocupado = 0;
      }
      const fin = Math.min(longitud, inicio + maximo);
      lote.push({ versionId, inicio, fin });
      ocupado += fin - inicio;
      inicio = fin;
    }
  }
  if (lote.length) lotes.push(lote);
  return lotes;
}

export function bloques(texto: string, { inicio, fin }: Segmento) {
  const lista = [];
  for (let i = inicio; i < fin; i += BLOQUE) {
    lista.push({ bloque: lista.length, texto: texto.slice(i, Math.min(fin, i + BLOQUE)) });
  }
  return lista;
}

/**
 * Los mismos bloques que `bloques` con el texto entero, armados solo con el
 * tramo `[inicio, fin)` que trajo Postgres. Null si el tramo no sirve para
 * esa garantía: no vino, el texto no es el del plan (otra huella) o su largo
 * no coincide con el de JavaScript (caracteres fuera del plano básico, como
 * un emoji, corren las posiciones). Quien llama lee entonces el texto entero.
 */
export function bloquesDeTramo(
  tramo: { huella: string | null; largo: number; texto: string } | undefined,
  fuente: { huella: string; longitud: number },
  parte: Segmento,
) {
  if (!tramo?.huella || tramo.huella !== fuente.huella || Number(tramo.largo) !== fuente.longitud) return null;
  if (tramo.texto.length !== parte.fin - parte.inicio) return null;
  return bloques(tramo.texto, { ...parte, inicio: 0, fin: parte.fin - parte.inicio });
}

/**
 * Descarta lo que no corresponde al lote o al catálogo en vez de fallar: con
 * muestreo determinista, reintentar devolvería la misma respuesta. Un segmento
 * sin respuesta queda sin evidencias y su soporte se sintetiza solo con el inicio.
 */
export function validarSeleccion(lote: Segmento[], seleccion: Seleccion[], codigos: Set<string>) {
  const vistos = new Set<number>();
  const hallazgos: Hallazgo[] = [];
  let descartadas = 0;
  for (const { segmento, evidencias } of seleccion) {
    const parte = lote[segmento];
    if (!parte || vistos.has(segmento)) {
      descartadas += evidencias.length;
      continue;
    }
    vistos.add(segmento);
    for (const { bloque, codigo } of evidencias) {
      const desde = parte.inicio + bloque * BLOQUE;
      if (!Number.isInteger(bloque) || bloque < 0 || desde >= parte.fin || !codigos.has(codigo)) {
        descartadas++;
        continue;
      }
      hallazgos.push({ versionId: parte.versionId, desde, codigo });
    }
  }
  return { hallazgos, descartadas, sinRespuesta: lote.length - vistos.size };
}

/** El modelo solo elige posiciones. Las citas se reconstruyen desde el texto original. */
export function sintetizarTexto(texto: string, limite: number, hallazgos: Hallazgo[], destino = "el dictamen") {
  const aviso = `\n[Texto revisado por lotes. Selección parcial para ${destino}.]\n`;
  // Intercala las selecciones para que una sección inicial no ocupe todo el espacio.
  const porSegmento = new Map<number, Hallazgo[]>();
  for (const h of hallazgos) {
    const indice = Math.floor(h.desde / MAX_CARACTERES);
    const lista = porSegmento.get(indice) ?? [];
    if (!lista.some((otro) => otro.desde === h.desde)) lista.push(h);
    porSegmento.set(indice, lista);
  }
  const listas = [...porSegmento.values()];
  const orden = Array.from({ length: 8 }, (_, i) => listas.flatMap((lista) => lista[i] ? [lista[i]] : [])).flat();
  let citas = "";
  for (const { desde, codigo } of orden) {
    if (desde + BLOQUE <= Math.floor(limite / 4)) continue;
    const marca = `\n[${codigo}, carácter ${desde + 1}]\n`;
    const espacio = limite - aviso.length - citas.length - marca.length - Math.floor(limite / 4);
    if (espacio < 120) break;
    citas += marca + texto.slice(desde, desde + Math.min(BLOQUE, espacio));
  }
  const inicio = limite - aviso.length - citas.length;
  return texto.slice(0, Math.max(0, inicio)) + aviso + citas;
}
