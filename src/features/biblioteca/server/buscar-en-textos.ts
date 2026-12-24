import "server-only";
import { obtenerTextosBiblioteca } from "@/features/referencia/data/obtener-textos-biblioteca";
import { consultaBM25, estadisticasDe, indexarTramos, puntuar, tramosIndexables } from "@/lib/ai/recuperacion";
import { extracto, type TrozoExtracto } from "@/lib/extracto";
import { listarVersionesTexto } from "../data/listar-versiones-texto";

/** Un archivo encontrado por su texto en el buscador de la biblioteca. */
export type CoincidenciaBiblioteca = {
  id: string;
  /** Página del fragmento, si el archivo las tiene. */
  pagina: number | null;
  /** No trae todas las palabras buscadas: alguna coincide por un concepto relacionado. */
  relacionado: boolean;
  /** El pedazo del texto donde está la coincidencia. */
  extracto: TrozoExtracto[];
};

type Indexado = { version: string; tramos: ReturnType<typeof indexarTramos> };

/**
 * El índice de cada archivo, en la memoria del servidor. Son decenas de
 * archivos que cambian poco: armarlo tarda menos de un segundo, y cada
 * búsqueda solo relee los que cambiaron.
 */
const indices = new Map<string, Indexado>();
let turno: Promise<unknown> = Promise.resolve();

async function actualizarIndices() {
  const archivos = await listarVersionesTexto();
  const vigentes = new Set(archivos.map((a) => a.id));
  for (const id of indices.keys()) if (!vigentes.has(id)) indices.delete(id);
  const cambiados = archivos.filter((a) => indices.get(a.id)?.version !== a.version);
  const textos = await obtenerTextosBiblioteca(cambiados.map((a) => a.id));
  for (const { id, slug, version } of cambiados) {
    const texto = textos.get(id);
    if (texto === undefined) indices.delete(id);
    else indices.set(id, { version, tramos: indexarTramos(tramosIndexables({ documento: slug, titulo: "", version: null, texto })) });
  }
  return [...indices.values()].flatMap((i) => i.tramos);
}

/** De a una: dos búsquedas seguidas al arrancar no leen dos veces todos los textos. */
function tramosVigentes() {
  const siguiente = turno.then(actualizarIndices);
  turno = siguiente.catch(() => {});
  return siguiente;
}

/**
 * Los archivos con un fragmento que trae la frase o reúne todas las palabras,
 * literales o por su grupo de conceptos. De cada archivo sale el mejor
 * fragmento. Primero van los que traen la frase, luego los que traen todas las
 * palabras y al final los relacionados, cada grupo con el puntaje de Hugo.
 */
export async function buscarEnTextosBiblioteca(consulta: string): Promise<CoincidenciaBiblioteca[]> {
  const q = consultaBM25(consulta);
  if (!q.palabras.length) return [];
  const conceptoDe = new Map(q.conceptos.flatMap((c) => c.miembros.map((m) => [m, c.concepto] as const)));
  const tramos = await tramosVigentes();

  const niveles = new Map<(typeof tramos)[number]["tramo"], number>();
  const posibles = tramos.flatMap((t) => {
    const exacto = t.contenido.includes(q.frase);
    const literal = q.palabras.every((p) => t.frecuencias.has(p));
    const cubre = literal || q.palabras.every((p) => t.frecuencias.has(p) || t.temas.has(conceptoDe.get(p) ?? -1));
    if (!exacto && !cubre) return [];
    niveles.set(t.tramo, exacto ? 0 : literal ? 1 : 2);
    return [{ ...t, exacto }];
  });

  const mejores = new Map<string, { tramo: (typeof tramos)[number]["tramo"]; nivel: number }>();
  for (const { tramo } of puntuar(posibles, q, estadisticasDe(tramos, q), posibles.length)) {
    const nivel = niveles.get(tramo)!;
    const previo = mejores.get(tramo.documento);
    if (!previo || nivel < previo.nivel) mejores.set(tramo.documento, { tramo, nivel });
  }

  const buscados = [[consulta], q.palabras, [...q.palabras, ...q.conceptos.flatMap((c) => c.miembros)]];
  // Los de igual nivel conservan el orden del puntaje.
  return [...mejores.values()]
    .sort((a, b) => a.nivel - b.nivel)
    .map(({ tramo, nivel }) => ({
      id: tramo.documento,
      pagina: tramo.pagina,
      relacionado: nivel === 2,
      extracto: extracto(tramo.fragmento, buscados[nivel]),
    }));
}
