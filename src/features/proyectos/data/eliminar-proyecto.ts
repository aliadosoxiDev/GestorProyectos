import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { documentos, proyectos } from "@/db/schema";

/**
 * Borra el proyecto y, en cascada, sus documentos, evaluaciones y chats.
 * No lo borra mientras la IA lo evalúa: la función de Inngest seguiría
 * escribiendo sobre filas que ya no existen. Devuelve las rutas de los
 * archivos para que quien llame los quite de Storage, o null si no se borró.
 */
export async function eliminarProyecto(id: string) {
  return db.transaction(async (tx) => {
    const archivos = await tx
      .select({ storagePath: documentos.storagePath })
      .from(documentos)
      .where(eq(documentos.proyectoId, id));
    const [borrado] = await tx
      .delete(proyectos)
      .where(and(eq(proyectos.id, id), ne(proyectos.estado, "en_evaluacion")))
      .returning({ id: proyectos.id });
    return borrado ? archivos.map((a) => a.storagePath) : null;
  });
}
