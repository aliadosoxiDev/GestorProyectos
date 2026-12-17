import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { textosDocumento, type FichaDocumento } from "@/db/schema";

/** Si el extractor reemplazó el texto mientras corría Hugo, descarta la ficha desactualizada. */
export async function guardarFichaDocumento(versionId: string, texto: string, ficha: FichaDocumento) {
  await db.update(textosDocumento).set({ ficha }).where(and(
    eq(textosDocumento.versionId, versionId),
    eq(textosDocumento.texto, texto),
    isNull(textosDocumento.ficha),
  ));
}
