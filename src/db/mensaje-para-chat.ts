import "server-only";
import { getTableColumns, sql } from "drizzle-orm";
import { mensajesFase, type DatosMensajeFase } from "./schema";

/** Las copias del armado se quedan en Postgres. Solo Deshacer necesita leerlas. */
export const mensajeParaChat = {
  ...getTableColumns(mensajesFase),
  datos: sql<DatosMensajeFase>`case
    when ${mensajesFase.datos}->'edicion' @> '[{"tipo":"armado"}]'::jsonb
    then jsonb_set(${mensajesFase.datos}, '{edicion}', (
      select jsonb_agg(e - 'copias' order by posicion)
      from jsonb_array_elements(${mensajesFase.datos}->'edicion') with ordinality as cambios(e, posicion)
    ))
    else ${mensajesFase.datos} end`,
};
