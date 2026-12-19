import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { textosDocumento, type SugerenciaMga } from "@/db/schema/textos-documento";

/** Quita una propuesta del equipo solo si la lista sigue siendo la que leyó. */
export async function descartarSugerencia(versionId: string, anteriores: SugerenciaMga[], indice: number) {
  const [fila] = await db.update(textosDocumento).set({ sugerenciasMga: anteriores.filter((_, i) => i !== indice) })
    .where(and(eq(textosDocumento.versionId, versionId),
      sql`${textosDocumento.sugerenciasMga} = ${JSON.stringify(anteriores)}::jsonb`))
    .returning({ id: textosDocumento.versionId });
  return !!fila;
}
