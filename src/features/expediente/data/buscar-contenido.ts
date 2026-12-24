import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Letras antes de la coincidencia y en total que salen con ella. */
const ANTES = 200;
const LARGO = 600;

/**
 * Coincidencia literal en la versión vigente. De cada documento sale solo el
 * pedazo de texto que rodea la primera coincidencia. Lo caro es recorrer los
 * textos: `materialized` hace que la posición se calcule una sola vez.
 */
export async function buscarContenido(proyectoId: string, consulta: string) {
  const filas = await db.execute<{ id: string; texto: string }>(sql`
    with posiciones as materialized (
      select d.id, t.version_id,
        strpos(translate(lower(t.texto), 'áéíóúü', 'aeiouu'), translate(lower(${consulta}::text), 'áéíóúü', 'aeiouu')) as posicion
      from documentos d
      join textos_documento t on t.version_id = d.version_actual_id
      where d.proyecto_id = ${proyectoId}::uuid and d.eliminado_en is null
    )
    select p.id, substr(t.texto, greatest(1, p.posicion - ${ANTES}::int), ${LARGO}::int) as texto
    from posiciones p
    join textos_documento t on t.version_id = p.version_id
    where p.posicion > 0`);
  return filas.map(({ id, texto }) => ({ id, texto }));
}
