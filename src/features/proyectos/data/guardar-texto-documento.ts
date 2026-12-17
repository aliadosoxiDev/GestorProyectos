import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { textosDocumento, versionesDocumento, type EstadoTexto } from "@/db/schema";

/**
 * Guarda o reemplaza el texto extraído de una versión de un documento y
 * confirma el SHA-256 de su archivo, que el navegador calculó al subirlo.
 */
export async function guardarTextoDocumento({
  versionId,
  sha256,
  ...texto
}: {
  versionId: string;
  version: number;
  estado: EstadoTexto;
  paginas: number;
  texto: string | null;
  sha256: string;
}) {
  await db.transaction(async (tx) => {
    await tx
      .insert(textosDocumento)
      .values({ versionId, ...texto })
      .onConflictDoUpdate({ target: textosDocumento.versionId, set: {
        ...texto,
        ficha: sql`case when ${textosDocumento.texto} is not distinct from excluded.texto then ${textosDocumento.ficha} else null end`,
      } });
    await tx.update(versionesDocumento).set({ sha256 }).where(eq(versionesDocumento.id, versionId));
  });
}
