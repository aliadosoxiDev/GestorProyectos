import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Lo que BM25 necesita del corpus de las versiones para el IDF: cuántos
 * fragmentos hay, su largo medio en términos y en cuántos aparece cada
 * término, cada grupo de conceptos y cada par (como `a <-> b`), en el orden
 * pedido. Solo conteos. Los fragmentos con la misma `clave` cuentan una vez,
 * como en el índice en memoria, que descarta los repetidos.
 */
export async function estadisticasFragmentos({ versiones, terminos, conceptos, pares }: {
  versiones: readonly string[];
  terminos: readonly string[];
  conceptos: readonly number[];
  pares: readonly string[];
}) {
  const conteos = (condiciones: ReturnType<typeof sql>[]) =>
    condiciones.length
      ? sql`array[${sql.join(condiciones.map((c) => sql`count(*) filter (where ${c})::int`), sql`, `)}]`
      : sql`array[]::int[]`;
  const [fila] = await db.execute<{ fragmentos: number; promedio: number; df: number[]; df_concepto: number[]; df_par: number[] }>(sql`
    select count(*)::int as fragmentos,
      coalesce(avg(f.largo), 0)::float8 as promedio,
      ${conteos(terminos.map((t) => sql`f.terminos @@ to_tsquery('simple', ${t})`))} as df,
      ${conteos(conceptos.map((c) => sql`f.temas @> array[${c}::smallint]`))} as df_concepto,
      ${conteos(pares.map((p) => sql`f.terminos @@ to_tsquery('simple', ${p})`))} as df_par
    from (
      select distinct on (clave) clave, largo, terminos, temas
      from fragmentos_documento
      where version_id = any(string_to_array(${versiones.join(",")}, ',')::uuid[])
    ) f`);
  return { fragmentos: fila.fragmentos, promedio: fila.promedio, df: fila.df, dfConcepto: fila.df_concepto, dfPar: fila.df_par };
}
