import "server-only";
import { consultaBM25 } from "@/lib/ai/recuperacion";
import { extracto } from "@/lib/extracto";
import { buscarContenido } from "@/features/expediente/data/buscar-contenido";
import { buscarDocumentosIndice } from "@/features/expediente/data/buscar-documentos-indice";
import type { CoincidenciaTexto } from "@/features/expediente/types";

/**
 * La búsqueda por contenido del Expediente. Une la frase literal, que también
 * encuentra una palabra a medio escribir y los textos sin indexar, con el
 * índice de Hugo (`fragmentos_documento`), que encuentra las palabras en otro
 * orden, en singular o plural y por conceptos relacionados. Primero salen los
 * que traen la frase, luego los que traen todas las palabras y al final los
 * relacionados.
 */
export async function buscarEnTextos(proyectoId: string, consulta: string): Promise<CoincidenciaTexto[]> {
  const { palabras, conceptos } = consultaBM25(consulta);
  const terminos = palabras.map((termino) => ({
    termino,
    concepto: conceptos.find((c) => c.miembros.includes(termino))?.concepto ?? null,
  }));
  const [literales, indexados] = await Promise.all([
    buscarContenido(proyectoId, consulta),
    buscarDocumentosIndice(proyectoId, terminos),
  ]);

  const conFrase = new Set(literales.map((d) => d.id));
  const orden = new Map(indexados.map((d, i) => [d.id, i]));
  const puesto = (id: string) => orden.get(id) ?? indexados.length;
  const relacionadas = [...palabras, ...conceptos.flatMap((c) => c.miembros)];
  return [
    ...literales
      .sort((a, b) => puesto(a.id) - puesto(b.id))
      .map((d) => ({ id: d.id, relacionado: false, extracto: extracto(d.texto, [consulta]) })),
    ...indexados
      .filter((d) => !conFrase.has(d.id))
      .map((d) => ({ id: d.id, relacionado: !d.literal, extracto: extracto(d.texto, d.literal ? palabras : relacionadas) })),
  ];
}
