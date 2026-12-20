import "server-only";
import type { PerfilIdea } from "@/db/schema";
import { textosDeVersiones } from "@/features/proyectos/data/textos-de-versiones";
import { normalizarNombre } from "@/features/proyectos/domain/organizar-expediente";
import { cifrasCitadas, cotejarCifras, textoCotejo } from "../domain/cotejo-cifras";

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
): Promise<string | null> {
  const porNombre = new Map(expediente.map((d) => [clave(d.nombre), d.versionId]));
  const citadas = cifrasCitadas(perfil).flatMap((c) => {
    const fuentes = c.fuentes.filter((f) => porNombre.has(clave(f.documento)));
    return fuentes.length ? [{ ...c, fuentes }] : [];
  });
  if (!citadas.length) return null;
  const ids = [...new Set(citadas.flatMap((c) => c.fuentes.map((f) => porNombre.get(clave(f.documento))!)))];
  const textos = new Map((await textosDeVersiones(ids)).map((t) => [t.versionId, t.texto]));
  return textoCotejo(cotejarCifras(citadas, (documento) => textos.get(porNombre.get(clave(documento))!) ?? null));
}
