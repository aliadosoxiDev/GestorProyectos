import "server-only";
import {
  claveFragmento, consultaBM25, MAX_CANDIDATOS, puntuar, reordenar,
  type FragmentoPuntuable, type Vectorizar,
} from "@/lib/ai/recuperacion";
import { candidatosFragmentos } from "@/features/expediente/data/candidatos-fragmentos";
import { estadisticasFragmentos } from "@/features/expediente/data/estadisticas-fragmentos";
import { textosFragmentos } from "@/features/expediente/data/textos-fragmentos";

/** Una versión del expediente con su texto indexado en `fragmentos_documento`. */
export type VersionIndexada = { versionId: string; documento: string; titulo: string; huella: string };

/**
 * Cuántos fragmentos coincidentes se puntúan como máximo. En Risaralda el
 * índice tiene 13.458: el tope solo actúa con un término presente en casi
 * todo, y entonces quedan fuera los que solo coinciden por un grupo de conceptos.
 */
const MAX_COINCIDENCIAS = 5_000;

/**
 * La búsqueda de `buscarEnExpediente` sobre el índice de Postgres, sin cargar
 * el texto de los documentos. Puntúa con el mismo BM25 que el índice en
 * memoria (`puntuar`), con el IDF de todas las versiones pedidas, y lee el
 * texto solo de los mejores. Dos fragmentos iguales cuentan una vez, el
 * primero en el orden de `versiones`.
 */
export async function buscarFragmentos(versiones: readonly VersionIndexada[], consulta: string, max = 8, vectorizar?: Vectorizar | null) {
  const q = consultaBM25(consulta);
  const ids = versiones.map((v) => v.versionId);
  const pares = q.pares.map((par) => par.replace(" ", " <-> "));
  const conceptos = q.conceptos.map((c) => c.concepto);
  const [coincidencias, estadisticas] = await Promise.all([
    candidatosFragmentos({
      versiones: ids,
      terminos: q.palabras,
      lexemas: [...new Set([...q.palabras, ...q.conceptos.flatMap((c) => c.miembros)])],
      conceptos,
      pares,
      frase: q.frase,
      limite: MAX_COINCIDENCIAS,
    }),
    q.palabras.length ? estadisticasFragmentos({ versiones: ids, terminos: q.palabras, conceptos, pares }) : null,
  ]);
  if (!estadisticas) return reordenar([], consulta, max, vectorizar);

  const porVersion = new Map(versiones.map((v, i) => [v.versionId, { ...v, posicion: i }]));
  // El orden del corpus desempata, como en memoria.
  coincidencias.sort((a, b) => porVersion.get(a.versionId)!.posicion - porVersion.get(b.versionId)!.posicion || a.orden - b.orden);
  const puntuables = coincidencias.map((f): FragmentoPuntuable & { orden: number; versionId: string } => {
    const v = porVersion.get(f.versionId)!;
    const frecuencias = new Map(Object.entries(f.frecuencias));
    const temas = new Map<number, number>();
    for (const { concepto, miembros } of q.conceptos) {
      const tf = miembros.reduce((total, m) => total + (frecuencias.get(m) ?? 0), 0);
      if (tf) temas.set(concepto, tf);
    }
    return {
      versionId: f.versionId,
      orden: f.orden,
      tramo: { documento: v.documento, titulo: v.titulo, version: null, pagina: f.pagina, desde: f.desde, fragmento: "", huella: v.huella },
      exacto: f.exacto,
      frecuencias,
      temas,
      contiguos: new Set(q.pares.filter((_, i) => f.pares[i])),
      largo: f.largo,
    };
  });
  const porTramo = new Map(puntuables.map((p) => [p.tramo, p]));
  const estadisticasCorpus = {
    fragmentos: estadisticas.fragmentos,
    promedio: estadisticas.promedio,
    df: new Map(q.palabras.map((p, i) => [p, estadisticas.df[i]])),
    dfConcepto: new Map(conceptos.map((c, i) => [c, estadisticas.dfConcepto[i]])),
    dfPar: new Map(q.pares.map((par, i) => [par, estadisticas.dfPar[i]])),
  };
  // El doble, para que quiten los repetidos y sigan quedando los que pasan al reordenamiento.
  const mejores = puntuar(puntuables, q, estadisticasCorpus, MAX_CANDIDATOS * 2);
  const textos = await textosFragmentos(mejores.map((m) => porTramo.get(m.tramo)!));
  const texto = new Map(textos.map((t) => [`${t.versionId}:${t.orden}`, t.texto]));
  const vistos = new Set<string>();
  const unicos = mejores.flatMap((m) => {
    const p = porTramo.get(m.tramo)!;
    const fragmento = texto.get(`${p.versionId}:${p.orden}`) ?? "";
    const clave = claveFragmento(fragmento);
    if (vistos.has(clave)) return [];
    vistos.add(clave);
    return [{ ...m, tramo: { ...m.tramo, fragmento } }];
  });
  return reordenar(unicos.slice(0, MAX_CANDIDATOS), consulta, max, vectorizar);
}
