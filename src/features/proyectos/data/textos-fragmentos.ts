import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/** El texto de los fragmentos pedidos por versión y orden, para mostrar los mejores de una búsqueda. */
export async function textosFragmentos(fragmentos: readonly { versionId: string; orden: number }[]) {
  if (!fragmentos.length) return [];
  const filas = await db.execute<{ version_id: string; orden: number; texto: string }>(sql`
    select f.version_id, f.orden, f.texto
    from fragmentos_documento f
    where (f.version_id, f.orden) in (${sql.join(fragmentos.map((f) => sql`(${f.versionId}::uuid, ${f.orden}::int)`), sql`, `)})`);
  return filas.map((f) => ({ versionId: f.version_id, orden: f.orden, texto: f.texto }));
}
