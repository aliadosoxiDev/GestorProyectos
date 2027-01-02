import "server-only";
import { and, eq, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { adjuntosChat, documentos, formulaciones, proyectos, versionesDocumento } from "@/db/schema";

/**
 * Borra el proyecto y, en cascada, sus documentos con todas sus versiones,
 * evaluaciones, formulaciones y chats.
 * No lo borra mientras la IA lo evalúa: la función de Inngest seguiría
 * escribiendo sobre filas que ya no existen. Devuelve las rutas de los
 * archivos (cada versión del expediente, los de los chats y el PDF del documento técnico) para
 * que quien llame los quite de Storage, o null si no se borró.
 */
export async function eliminarProyecto(id: string) {
  return db.transaction(async (tx) => {
    const archivos = await tx
      .select({ storagePath: versionesDocumento.storagePath })
      .from(versionesDocumento)
      .innerJoin(documentos, eq(documentos.id, versionesDocumento.documentoId))
      .where(eq(documentos.proyectoId, id));
    const deChats = await tx.select({ storagePath: adjuntosChat.storagePath }).from(adjuntosChat).where(eq(adjuntosChat.proyectoId, id));
    const pdfs = await tx
      .select({ storagePath: formulaciones.pdfPath })
      .from(formulaciones)
      .where(and(eq(formulaciones.proyectoId, id), isNotNull(formulaciones.pdfPath)));
    const [borrado] = await tx
      .delete(proyectos)
      .where(and(eq(proyectos.id, id), ne(proyectos.estado, "en_evaluacion")))
      .returning({ id: proyectos.id });
    return borrado ? [...archivos, ...deChats, ...pdfs].flatMap((a) => (a.storagePath ? [a.storagePath] : [])) : null;
  });
}
