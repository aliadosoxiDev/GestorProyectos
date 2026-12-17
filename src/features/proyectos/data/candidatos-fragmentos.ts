import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Para comparar con la frase sin tildes ni mayúsculas como `normal` en
 * `recuperacion.ts`: las vocales con tilde y las marcas combinantes (de un
 * texto en forma descompuesta), que `translate` borra por no tener pareja.
 */
const CON_TILDE = "áéíóúàèìòùâêîôûäëïöüñḉ̧̀̂̈̃";
const SIN_TILDE = "aeiouaeiouaeiouaeiounc";

export type CandidatoFragmento = {
  versionId: string;
  orden: number;
  desde: number;
  pagina: number | null;
  largo: number;
  /** Cuántas veces aparece cada uno de los `lexemas` pedidos en el fragmento. */
  frecuencias: Record<string, number>;
  /** Si el fragmento trae cada par de `pares`, en el mismo orden. */
  pares: boolean[];
  /** Si contiene `frase`. */
  exacto: boolean;
};

/**
 * Los fragmentos de las versiones que tienen alguno de los `terminos` o de
 * los grupos de `conceptos`, con lo que BM25 necesita de cada uno y sin su
 * texto. Si son más de `limite`, quedan los de mejor `ts_rank_cd`: los que
 * solo coinciden por un grupo van al final. Los términos son los de
 * `terminos` en `recuperacion.ts` (`[a-z0-9]`, sin espacios) y cada par va
 * como `a <-> b`.
 */
export async function candidatosFragmentos({ versiones, terminos, lexemas, conceptos, pares, frase, limite }: {
  versiones: readonly string[];
  terminos: readonly string[];
  lexemas: readonly string[];
  conceptos: readonly number[];
  pares: readonly string[];
  frase: string;
  limite: number;
}): Promise<CandidatoFragmento[]> {
  if (!versiones.length || !terminos.length) return [];
  const consulta = terminos.join(" | ");
  const filas = await db.execute<{
    version_id: string; orden: number; desde: number; pagina: number | null; largo: number;
    frecuencias: Record<string, number>; pares: boolean[]; exacto: boolean;
  }>(sql`
    select f.version_id, f.orden, f.desde, f.pagina, f.largo,
      (select coalesce(jsonb_object_agg(u.lexeme, coalesce(array_length(u.positions, 1), 1)), '{}'::jsonb)
        from unnest(f.terminos) u
        where u.lexeme = any(string_to_array(${lexemas.join(" ")}, ' '))) as frecuencias,
      array(select f.terminos @@ to_tsquery('simple', p.par)
        from unnest(string_to_array(${pares.join(",")}, ',')) with ordinality as p(par, i)
        order by p.i) as pares,
      ${frase ? sql`strpos(translate(lower(f.texto), ${CON_TILDE}, ${SIN_TILDE}), ${frase}) > 0` : sql`false`} as exacto
    from fragmentos_documento f
    where f.version_id = any(string_to_array(${versiones.join(",")}, ',')::uuid[])
      and (f.terminos @@ to_tsquery('simple', ${consulta})
        or f.temas && string_to_array(${conceptos.join(",")}, ',')::smallint[])
    order by ts_rank_cd(f.terminos, to_tsquery('simple', ${consulta})) desc
    limit ${limite}`);
  return filas.map((f) => ({
    versionId: f.version_id,
    orden: f.orden,
    desde: f.desde,
    pagina: f.pagina,
    largo: f.largo,
    frecuencias: f.frecuencias,
    pares: f.pares,
    exacto: f.exacto,
  }));
}
