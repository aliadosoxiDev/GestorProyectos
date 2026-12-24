import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { textosDocumento } from "@/db/schema";

/** El texto guardado de una versión y su huella, para fragmentarlo. Null si no hay texto. */
export async function textoParaIndexar(versionId: string) {
  const [fila] = await db
    .select({ texto: textosDocumento.texto, huella: textosDocumento.huella })
    .from(textosDocumento)
    .where(eq(textosDocumento.versionId, versionId));
  return fila?.texto && fila.huella ? { texto: fila.texto, huella: fila.huella } : null;
}
