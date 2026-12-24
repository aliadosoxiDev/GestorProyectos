import "server-only";
import { db } from "@/db";
import { memoriaProyecto } from "@/db/schema";

/** Deja constancia de que un turno no entró a la memoria. No cambia la revisión, para no estorbar una edición abierta. */
export async function marcarFalloMemoria(proyectoId: string) {
  const falloEn = new Date();
  await db.insert(memoriaProyecto).values({ proyectoId, falloEn })
    .onConflictDoUpdate({ target: memoriaProyecto.proyectoId, set: { falloEn } });
}
