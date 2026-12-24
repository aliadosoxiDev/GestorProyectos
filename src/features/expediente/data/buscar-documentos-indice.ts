import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Los documentos vigentes con un fragmento que reúne todas las palabras, cada
 * una literal o por su grupo de conceptos. De cada documento sale el mejor
 * fragmento, y los documentos van del más al menos relevante: primero los que
 * traen todas las palabras literales, y entre esos, los que las traen más
 * juntas. Las palabras son términos de `consultaBM25` (`[a-z0-9]`, sin espacios).
 */
export async function buscarDocumentosIndice(proyectoId: string, palabras: readonly { termino: string; concepto: number | null }[]) {
  if (!palabras.length) return [];
  const todas = palabras.map((p) => p.termino).join(" & ");
  const alguna = palabras.map((p) => p.termino).join(" | ");
  const condiciones = palabras.map(({ termino, concepto }) =>
    concepto === null
      ? sql`f.terminos @@ to_tsquery('simple', ${termino})`
      : sql`(f.terminos @@ to_tsquery('simple', ${termino}) or f.temas @> array[${concepto}::smallint])`);
  return db.execute<{ id: string; texto: string; literal: boolean }>(sql`
    select m.id, m.texto, m.literal
    from (
      select distinct on (d.id) d.id, f.texto,
        f.terminos @@ to_tsquery('simple', ${todas}) as literal,
        ts_rank_cd(f.terminos, to_tsquery('simple', ${todas})) as juntas,
        ts_rank_cd(f.terminos, to_tsquery('simple', ${alguna})) as sueltas
      from documentos d
      join fragmentos_documento f on f.version_id = d.version_actual_id
      where d.proyecto_id = ${proyectoId}::uuid
        and d.eliminado_en is null
        and ${sql.join(condiciones, sql` and `)}
      order by d.id, literal desc, juntas desc, sueltas desc, f.orden
    ) m
    order by m.literal desc, m.juntas desc, m.sueltas desc, m.id`);
}
