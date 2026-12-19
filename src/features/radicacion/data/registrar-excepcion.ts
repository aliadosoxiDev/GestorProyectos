import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { excepcionesRadicacion, requisitos } from "@/db/schema";

/**
 * Registra una excepción interna a un requisito que la admite. Si ya había
 * una vigente para el mismo requisito, la retira: queda una sola, con el
 * motivo nuevo. Devuelve false si el requisito no existe o no es exceptuable.
 */
export async function registrarExcepcion({
  proyectoId,
  requisitoId,
  motivo,
  usuarioId,
}: {
  proyectoId: string;
  requisitoId: string;
  motivo: string;
  usuarioId: string;
}): Promise<boolean> {
  return db.transaction(async (tx) => {
    const requisito = await tx.query.requisitos.findFirst({
      where: and(eq(requisitos.id, requisitoId), eq(requisitos.exceptuable, true)),
      columns: { codigo: true },
    });
    if (!requisito) return false;
    const ahora = new Date();
    await tx
      .update(excepcionesRadicacion)
      .set({ retiradaEn: ahora, retiradaPor: usuarioId })
      .where(
        and(
          eq(excepcionesRadicacion.proyectoId, proyectoId),
          eq(excepcionesRadicacion.requisitoId, requisitoId),
          isNull(excepcionesRadicacion.retiradaEn),
        ),
      );
    await tx.insert(excepcionesRadicacion).values({ proyectoId, requisitoId, codigo: requisito.codigo, motivo, registradaPor: usuarioId, registradaEn: ahora });
    return true;
  });
}
