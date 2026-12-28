import "server-only";
import { sql, type AnyColumn } from "drizzle-orm";

/** Agrega una petición del equipo al final de las que ya había, en su propia línea. */
export const sumarIndicacion = (columna: AnyColumn, cambio: string) => sql<string>`concat_ws(E'\\n', nullif(${columna}, ''), ${cambio}::text)`;
