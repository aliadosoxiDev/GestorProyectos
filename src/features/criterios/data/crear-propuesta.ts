import "server-only";
import { db } from "@/db";
import { propuestasCriterios, type LineaInversion } from "@/db/schema";

/**
 * Registra que Hugo va a leer un proyecto de ejemplo. Devuelve null si ya hay
 * una en curso para la línea (índice `propuestas_criterios_una_en_curso_uq`).
 */
export async function crearPropuesta(datos: {
  linea: LineaInversion;
  documento: string;
  tituloDocumento: string;
  solicitadoPor: string;
}) {
  const [fila] = await db.insert(propuestasCriterios).values(datos).onConflictDoNothing().returning({ id: propuestasCriterios.id });
  return fila?.id ?? null;
}
