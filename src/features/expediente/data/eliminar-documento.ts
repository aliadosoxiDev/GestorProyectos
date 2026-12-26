import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { documentos, evaluacionVersiones, versionesDocumento } from "@/db/schema";

type Ejecutor = Pick<typeof db, "transaction">;

/**
 * Quita el documento del expediente. Si ninguna evaluación cita alguna de sus
 * versiones, borra la fila y devuelve las rutas de sus archivos para que quien
 * llame los quite de Storage. Si alguna la cita, solo lo marca como eliminado
 * y conserva los archivos, para que la evaluación pueda mostrar lo que leyó.
 * Null si no existe o ya estaba eliminado. Dentro de otra transacción se pasa
 * como `ejecutor`.
 */
export async function eliminarDocumento(proyectoId: string, id: string, ejecutor: Ejecutor = db): Promise<{ archivos: string[] } | null> {
  return ejecutor.transaction(async (tx) => {
    const [doc] = await tx
      .select({ id: documentos.id })
      .from(documentos)
      .where(and(eq(documentos.id, id), eq(documentos.proyectoId, proyectoId), isNull(documentos.eliminadoEn)))
      .for("update");
    if (!doc) return null;

    const versiones = await tx
      .select({ id: versionesDocumento.id, storagePath: versionesDocumento.storagePath })
      .from(versionesDocumento)
      .where(eq(versionesDocumento.documentoId, id));
    const citadas = versiones.length
      ? await tx
          .select({ versionId: evaluacionVersiones.versionId })
          .from(evaluacionVersiones)
          .where(inArray(evaluacionVersiones.versionId, versiones.map((v) => v.id)))
          .limit(1)
      : [];

    if (citadas.length > 0) {
      await tx.update(documentos).set({ eliminadoEn: new Date() }).where(eq(documentos.id, id));
      return { archivos: [] };
    }
    await tx.delete(documentos).where(eq(documentos.id, id));
    return { archivos: versiones.map((v) => v.storagePath) };
  });
}
