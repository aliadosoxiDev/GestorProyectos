import "server-only";
import type { CalculoIdea, PerfilIdea } from "@/db/schema";
import { textosDeVersiones } from "@/features/proyectos/data/textos-de-versiones";
import { cifrasCitadas, corregirCitas, cotejarCifras, textoCotejo, textoSinCotejar } from "../domain/cotejo-cifras";
import { documentoDeFuente } from "../domain/documento-de-fuente";

type Documento = { nombre: string; versionId: string };

/** El perfil con el nombre exacto del archivo en las fuentes que salen del expediente. Las demás quedan igual. */
export function conNombresExactos(perfil: PerfilIdea, expediente: readonly Documento[]): PerfilIdea {
  const nombres = expediente.map((d) => d.nombre);
  return { ...perfil, fuentes: perfil.fuentes.map((f) => ({ ...f, documento: documentoDeFuente(f, nombres) ?? f.documento })) };
}

/**
 * Coteja las cifras que el perfil cita a documentos del expediente con su
 * texto extraído, y lo devuelve como lo lee el validador. Solo lee de
 * Postgres los documentos citados. Las cifras citadas a una fuente que no es
 * un archivo del expediente (la biblioteca, o un nombre que no corresponde a
 * ninguno) van aparte: antes se omitían en silencio y parecían cotejadas.
 */
export async function cotejoConExpediente(
  perfil: PerfilIdea,
  expediente: readonly Documento[],
  calculos: readonly CalculoIdea[] = [],
): Promise<string | null> {
  const porNombre = new Map(expediente.map((d) => [d.nombre, d.versionId]));
  const todas = cifrasCitadas(conNombresExactos(perfil, expediente));
  const citadas = todas.flatMap((c) => {
    const fuentes = c.fuentes.filter((f) => porNombre.has(f.documento));
    return fuentes.length ? [{ ...c, fuentes }] : [];
  });
  const sinCotejar = textoSinCotejar(todas.filter((c) => !c.fuentes.some((f) => porNombre.has(f.documento))), calculos);
  if (!citadas.length) return sinCotejar;
  const ids = [...new Set(citadas.flatMap((c) => c.fuentes.map((f) => porNombre.get(f.documento)!)))];
  const textos = new Map((await textosDeVersiones(ids)).map((t) => [t.versionId, t.texto]));
  const cotejo = textoCotejo(cotejarCifras(citadas, (documento) => textos.get(porNombre.get(documento)!) ?? null, calculos));
  return [cotejo, sinCotejar].filter(Boolean).join("\n\n");
}

/**
 * Deja cada fuente del expediente con el nombre exacto de su archivo y corrige
 * las citas de cifras que apuntan a un documento que no las trae cuando otro
 * de las fuentes sí las trae. Lee de Postgres solo los documentos de la lista
 * de fuentes que están en el expediente.
 */
export async function corregirCitasConExpediente(original: PerfilIdea, expediente: readonly Documento[]) {
  const perfil = conNombresExactos(original, expediente);
  const porNombre = new Map(expediente.map((d) => [d.nombre, d.versionId]));
  const ids = [
    ...new Set(perfil.fuentes.flatMap((f) => (!f.url && f.documento ? [porNombre.get(f.documento)] : []))),
  ].filter((id): id is string => Boolean(id));
  if (!ids.length) return { perfil, correcciones: [] };
  const textos = new Map((await textosDeVersiones(ids)).map((t) => [t.versionId, t.texto]));
  return corregirCitas(perfil, (documento) => {
    const id = porNombre.get(documento);
    return id ? (textos.get(id) ?? null) : null;
  });
}
