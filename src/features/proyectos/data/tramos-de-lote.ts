import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export type TramoDeLote = {
  /** Posición del segmento en el lote pedido. */
  indice: number;
  versionId: string;
  nombre: string;
  mimeType: string;
  /** La huella del texto entero, para verificarlo contra el plan sin cargarlo. */
  huella: string | null;
  /** Largo del texto entero en caracteres de Postgres (puntos de código). */
  largo: number;
  /** Los caracteres `[inicio, fin)` del texto. */
  texto: string;
};

/**
 * Solo el pedazo de texto de cada segmento de un lote, sin traer el texto
 * entero de la versión: un libro de 10 MB partido en lotes se leía completo
 * en cada uno. Solo devuelve las versiones vigentes del proyecto con texto.
 * Las posiciones son de Postgres (puntos de código): coinciden con las de
 * JavaScript solo si `largo` es igual al largo del texto en JavaScript.
 */
export async function tramosDeLote(
  proyectoId: string,
  segmentos: readonly { versionId: string; inicio: number; fin: number }[],
): Promise<TramoDeLote[]> {
  if (!segmentos.length) return [];
  const pedidos = JSON.stringify(segmentos.map((s, indice) => ({ indice, version_id: s.versionId, inicio: s.inicio, fin: s.fin })));
  return db.execute<TramoDeLote>(sql`
    select s.indice, t.version_id as "versionId", d.nombre, v.mime_type as "mimeType", t.huella,
      char_length(t.texto) as largo,
      substr(t.texto, greatest(s.inicio, 0) + 1, greatest(s.fin - s.inicio, 0)) as texto
    from jsonb_to_recordset(${pedidos}::jsonb) as s(indice int, version_id uuid, inicio int, fin int)
    join textos_documento t on t.version_id = s.version_id
    join documentos d on d.version_actual_id = t.version_id
    join versiones_documento v on v.id = t.version_id
    where d.proyecto_id = ${proyectoId} and d.eliminado_en is null and t.texto is not null
    order by s.indice`);
}
