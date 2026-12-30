import "server-only";
import type { CalculoIdea, ObservacionIdea, PerfilIdea } from "@/db/schema";
import { textosDeVersiones } from "@/features/expediente/data/textos-de-versiones";
import { type AlcanceConfirmado } from "@/features/alcance/domain/confirmado";
import { DOCUMENTO_ALCANCE } from "@/lib/documento-alcance";
import { cifrasCitadas, corregirCitas, cotejarCifras, observacionSinRespaldo, textoCotejo, textoSinCotejar } from "../domain/cotejo-cifras";
import { documentoDeFuente } from "../domain/documento-de-fuente";

type Documento = { nombre: string; versionId: string };

/** El alcance confirmado se coteja como un archivo más, con su texto a la mano. */
const conAlcance = (expediente: readonly Documento[], alcance: AlcanceConfirmado | null): readonly Documento[] =>
  alcance ? [...expediente, { nombre: DOCUMENTO_ALCANCE, versionId: DOCUMENTO_ALCANCE }] : expediente;

/** El texto de cada versión. Solo lee de Postgres las del expediente. */
async function textosPorVersion(ids: readonly string[], alcance: AlcanceConfirmado | null): Promise<Map<string, string | null>> {
  const guardadas = ids.filter((id) => id !== DOCUMENTO_ALCANCE);
  const textos = new Map<string, string | null>(guardadas.length ? (await textosDeVersiones(guardadas)).map((t) => [t.versionId, t.texto]) : []);
  if (alcance) textos.set(DOCUMENTO_ALCANCE, alcance.texto);
  return textos;
}

/** El perfil con el nombre exacto del archivo en las fuentes que salen del expediente. Las demás quedan igual. */
export function conNombresExactos(perfil: PerfilIdea, expediente: readonly Documento[]): PerfilIdea {
  const nombres = expediente.map((d) => d.nombre);
  return { ...perfil, fuentes: perfil.fuentes.map((f) => ({ ...f, documento: documentoDeFuente(f, nombres) ?? f.documento })) };
}

/**
 * Coteja las cifras que el perfil cita a documentos del expediente con su
 * texto extraído. Devuelve el cotejo como lo lee el validador y la observación
 * de las cifras sin respaldo. Solo lee de
 * Postgres los documentos citados. Las cifras citadas a una fuente que no es
 * un archivo del expediente (la biblioteca, o un nombre que no corresponde a
 * ninguno) van aparte: antes se omitían en silencio y parecían cotejadas.
 */
export async function cotejoConExpediente(
  perfil: PerfilIdea,
  archivos: readonly Documento[],
  calculos: readonly CalculoIdea[] = [],
  alcance: AlcanceConfirmado | null = null,
): Promise<{ texto: string | null; observaciones: ObservacionIdea[] }> {
  const expediente = conAlcance(archivos, alcance);
  const porNombre = new Map(expediente.map((d) => [d.nombre, d.versionId]));
  const todas = cifrasCitadas(conNombresExactos(perfil, expediente));
  const citadas = todas.flatMap((c) => {
    const fuentes = c.fuentes.filter((f) => porNombre.has(f.documento));
    return fuentes.length ? [{ ...c, fuentes }] : [];
  });
  const sinCotejar = textoSinCotejar(todas.filter((c) => !c.fuentes.some((f) => porNombre.has(f.documento))), calculos);
  if (!citadas.length) return { texto: sinCotejar, observaciones: [] };
  const ids = [...new Set(citadas.flatMap((c) => c.fuentes.map((f) => porNombre.get(f.documento)!)))];
  const textos = await textosPorVersion(ids, alcance);
  const cotejadas = cotejarCifras(citadas, (documento) => textos.get(porNombre.get(documento)!) ?? null, calculos);
  return {
    texto: [textoCotejo(cotejadas), sinCotejar].filter(Boolean).join("\n\n"),
    observaciones: observacionSinRespaldo(cotejadas),
  };
}

/**
 * Deja cada fuente del expediente con el nombre exacto de su archivo y corrige
 * las citas de cifras que apuntan a un documento que no las trae cuando otro
 * de las fuentes sí las trae. Lee de Postgres solo los documentos de la lista
 * de fuentes que están en el expediente.
 */
export async function corregirCitasConExpediente(original: PerfilIdea, archivos: readonly Documento[], alcance: AlcanceConfirmado | null = null) {
  const expediente = conAlcance(archivos, alcance);
  const perfil = conNombresExactos(original, expediente);
  const porNombre = new Map(expediente.map((d) => [d.nombre, d.versionId]));
  const ids = [
    ...new Set(perfil.fuentes.flatMap((f) => (!f.url && f.documento ? [porNombre.get(f.documento)] : []))),
  ].filter((id): id is string => Boolean(id));
  if (!ids.length) return { perfil, correcciones: [] };
  const textos = await textosPorVersion(ids, alcance);
  return corregirCitas(perfil, (documento) => {
    const id = porNombre.get(documento);
    return id ? (textos.get(id) ?? null) : null;
  });
}
