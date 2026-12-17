import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { requisitos } from "@/db/schema";
import { moverEnLista, type Direccion } from "../domain/orden";

/**
 * Sube o baja un requisito un puesto entre los de su mismo grupo (activos del
 * mismo documento, o inactivos) y renumera la lista de 1 en adelante, así un empate de `orden`
 * no deja el movimiento sin efecto. Devuelve false si el requisito no existe.
 */
export async function moverRequisito(id: string, direccion: Direccion) {
  return db.transaction(async (tx) => {
    const requisito = await tx.query.requisitos.findFirst({
      columns: { modalidad: true, opcion: true, fase: true },
      where: eq(requisitos.id, id),
    });
    if (!requisito) return false;

    const lista = await tx
      .select({ id: requisitos.id, activo: requisitos.activo, documento: requisitos.documento, orden: requisitos.orden })
      .from(requisitos)
      .where(
        and(
          eq(requisitos.modalidad, requisito.modalidad),
          eq(requisitos.opcion, requisito.opcion),
          eq(requisitos.fase, requisito.fase),
        ),
      )
      .orderBy(asc(requisitos.orden), asc(requisitos.codigo))
      // Bloquea la lista: dos movimientos a la vez no se pisan la numeración.
      .for("update");

    const nueva = moverEnLista(lista, id, direccion);
    for (const [i, fila] of nueva.entries()) {
      if (fila.orden !== i + 1) await tx.update(requisitos).set({ orden: i + 1 }).where(eq(requisitos.id, fila.id));
    }
    return true;
  });
}
