import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/** La línea de marca de página que escriben los extractores. Va como parámetro: en la plantilla `sql` las barras se perderían. */
const MARCA_PAGINA = String.raw`^\[Página (\d+)\]$`;

/**
 * Un pedazo del texto guardado de una versión, sin cargar el texto entero:
 * `largo` caracteres desde `desde` (acotado al final), el carácter anterior,
 * el largo total y la página de la última marca `[Página N]` que termina
 * antes de `desde` (o la de la primera marca, si no hay antes), como
 * `paginaEn` en `consulta-referencia.ts`. Null si la versión no tiene texto.
 */
export async function tramoDeTexto(versionId: string, desde: number, largo: number) {
  const [fila] = await db.execute<{ texto: string; previo: string; inicio: number; total: number; pagina: number | null }>(sql`
    with t as (
      select texto, char_length(texto) as total, least(greatest(${desde}::int, 0), char_length(texto)) as inicio
      from textos_documento
      where version_id = ${versionId} and texto is not null
    )
    select substr(t.texto, t.inicio + 1, ${largo}::int) as texto,
      case when t.inicio > 0 then substr(t.texto, t.inicio, 1) else '' end as previo,
      t.inicio, t.total,
      coalesce(
        (select m[1] from regexp_matches(left(t.texto, t.inicio + 1), ${MARCA_PAGINA}, 'gn') with ordinality as r(m, i) order by r.i desc limit 1),
        (regexp_match(t.texto, ${MARCA_PAGINA}, 'n'))[1]
      )::int as pagina
    from t`);
  return fila ?? null;
}
