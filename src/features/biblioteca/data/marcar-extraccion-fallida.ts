import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/**
 * Cuando no se pudo extraer el texto (se agotaron los reintentos o no salió el
 * evento), marca el archivo como dañado para que deje de verse "leyendo" y la
 * pantalla pida subirlo otra vez. Solo toca los que siguen sin estado: no pisa
 * un texto que sí se alcanzó a guardar.
 */
export async function marcarExtraccionFallida(id: string, descripcion?: string) {
  await db
    .update(documentosBiblioteca)
    .set(descripcion ? { estado: "danado", descripcion } : { estado: "danado" })
    .where(and(eq(documentosBiblioteca.id, id), isNull(documentosBiblioteca.estado)));
}
