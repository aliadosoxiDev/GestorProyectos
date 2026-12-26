import "server-only";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { documentos, textosDocumento, versionesDocumento } from "@/db/schema";

/** Lo que se espera la extracción de un archivo recién copiado. Después, quien lo necesite lo lee sin su texto guardado. */
const PLAZO_EXTRACCION_MS = 15 * 60_000;

/** Cuántos documentos vigentes acaban de entrar y todavía no tienen su texto extraído. */
export async function textosEnCamino(proyectoId: string, ahora = new Date()): Promise<number> {
  const [{ n }] = await db
    .select({ n: count() })
    .from(documentos)
    .innerJoin(versionesDocumento, eq(versionesDocumento.id, documentos.versionActualId))
    .leftJoin(textosDocumento, eq(textosDocumento.versionId, versionesDocumento.id))
    .where(
      and(
        eq(documentos.proyectoId, proyectoId),
        isNull(documentos.eliminadoEn),
        isNull(textosDocumento.versionId),
        gt(versionesDocumento.createdAt, new Date(ahora.getTime() - PLAZO_EXTRACCION_MS)),
      ),
    );
  return n;
}
