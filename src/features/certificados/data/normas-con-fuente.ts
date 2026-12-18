import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Para cada patrón (de `patronDeCita`), si la norma aparece en el texto de
 * algún documento de la biblioteca o de las versiones del expediente que se
 * pasan. Devuelve un booleano por patrón, en el mismo orden.
 */
export async function normasConFuente({ patrones, versionIds }: { patrones: readonly string[]; versionIds: readonly string[] }): Promise<boolean[]> {
  if (!patrones.length) return [];
  const versiones = versionIds.length ? sql`array[${sql.join(versionIds.map((v) => sql`${v}::uuid`), sql`, `)}]` : sql`array[]::uuid[]`;
  const filas = await db.execute<{ i: number; hay: boolean }>(sql`
    select p.i::int as i,
      exists(select 1 from documentos_biblioteca b where b.texto ~* p.patron)
      or exists(select 1 from textos_documento t where t.version_id = any(${versiones}) and t.texto ~* p.patron) as hay
    from unnest(array[${sql.join(patrones.map((p) => sql`${p}`), sql`, `)}]::text[]) with ordinality as p(patron, i)
    order by p.i`);
  const hay = new Map([...filas].map((f) => [Number(f.i), Boolean(f.hay)]));
  return patrones.map((_, i) => hay.get(i + 1) ?? false);
}
