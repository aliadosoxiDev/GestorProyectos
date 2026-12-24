import "server-only";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { textosDocumento } from "@/db/schema";

/** El texto guardado de las versiones pedidas: solo las que una herramienta va a leer enteras. */
export async function textosDeVersiones(versionIds: readonly string[]) {
  if (!versionIds.length) return [];
  const filas = await db
    .select({ versionId: textosDocumento.versionId, texto: textosDocumento.texto })
    .from(textosDocumento)
    .where(inArray(textosDocumento.versionId, [...versionIds]));
  return filas.flatMap((f) => (f.texto === null ? [] : [{ versionId: f.versionId, texto: f.texto }]));
}
