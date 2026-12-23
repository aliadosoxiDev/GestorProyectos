import "server-only";
import type { CalculoIdea, PerfilIdea } from "@/db/schema";
import { textosDeVersiones } from "@/features/proyectos/data/textos-de-versiones";
import { normalizarNombre } from "@/features/proyectos/domain/organizar-expediente";
import { cifrasCitadas, corregirCitas, cotejarCifras, textoCotejo } from "../domain/cotejo-cifras";

const clave = (nombre: string) => normalizarNombre(nombre.replace(/\.[a-z0-9]{1,5}$/i, ""));

/**
 * Coteja las cifras que el perfil cita a documentos del expediente con su
 * texto extraído, y lo devuelve como lo lee el validador. Solo lee de
 * Postgres los documentos citados. Las citas a la biblioteca o a un nombre que
 * no está en el expediente no se cotejan: el validador ya revisa los nombres.
 */
export async function cotejoConExpediente(
  perfil: PerfilIdea,
  expediente: readonly { nombre: string; versionId: string }[],
  calculos: readonly CalculoIdea[] = [],
): Promise<string | null> {
  const porNombre = new Map(expediente.map((d) => [clave(d.nombre), d.versionId]));
  const citadas = cifrasCitadas(perfil).flatMap((c) => {
    const fuentes = c.fuentes.filter((f) => porNombre.has(clave(f.documento)));
    return fuentes.length ? [{ ...c, fuentes }] : [];
  });
  if (!citadas.length) return null;
  const ids = [...new Set(citadas.flatMap((c) => c.fuentes.map((f) => porNombre.get(clave(f.documento))!)))];
  const textos = new Map((await textosDeVersiones(ids)).map((t) => [t.versionId, t.texto]));
  return textoCotejo(cotejarCifras(citadas, (documento) => textos.get(porNombre.get(clave(documento))!) ?? null, calculos));
}

/**
 * Corrige las citas de cifras que apuntan a un documento que no las trae
 * cuando otro documento de las fuentes sí las trae. Lee de Postgres solo los
 * documentos de la lista de fuentes que están en el expediente.
 */
export async function corregirCitasConExpediente(
  perfil: PerfilIdea,
  expediente: readonly { nombre: string; versionId: string }[],
) {
  const porNombre = new Map(expediente.map((d) => [clave(d.nombre), d.versionId]));
  const ids = [
    ...new Set(perfil.fuentes.flatMap((f) => (!f.url && f.documento ? [porNombre.get(clave(f.documento))] : []))),
  ].filter((id): id is string => Boolean(id));
  if (!ids.length) return { perfil, correcciones: [] };
  const textos = new Map((await textosDeVersiones(ids)).map((t) => [t.versionId, t.texto]));
  return corregirCitas(perfil, (documento) => {
    const id = porNombre.get(clave(documento));
    return id ? (textos.get(id) ?? null) : null;
  });
}
