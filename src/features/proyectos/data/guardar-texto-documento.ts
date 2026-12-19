import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { fragmentosDocumento, textosDocumento, versionesDocumento, type EstadoTexto } from "@/db/schema";

/**
 * Guarda o reemplaza el texto extraído de una versión de un documento y
 * confirma el SHA-256 de su archivo, que el navegador calculó al subirlo.
 * Postgres calcula la huella y el largo del texto. Si el texto cambió, la
 * ficha y los fragmentos de la extracción anterior se descartan.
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
  const mismoTexto = sql`${textosDocumento.texto} is not distinct from excluded.texto`;
  await db.transaction(async (tx) => {
    // El texto viaja una sola vez: el resto de la fila se toma de `excluded`.
    await tx
      .insert(textosDocumento)
      .values({ versionId, ...texto })
      .onConflictDoUpdate({ target: textosDocumento.versionId, set: {
        version: sql`excluded.version`,
        estado: sql`excluded.estado`,
        paginas: sql`excluded.paginas`,
        texto: sql`excluded.texto`,
        sugerenciasMga: sql`case when ${mismoTexto} then ${textosDocumento.sugerenciasMga} else null end`,
        ficha: sql`case when ${mismoTexto} then ${textosDocumento.ficha} else null end`,
        indice: sql`case when ${mismoTexto} then ${textosDocumento.indice} else null end`,
      } });
    // La misma huella que `huellaTexto` en src/lib/ai/recuperacion.ts, sobre el texto ya guardado.
    await tx.update(textosDocumento).set({
      huella: sql`left(encode(sha256(convert_to(${textosDocumento.texto}, 'UTF8')), 'hex'), 16)`,
      caracteres: sql`char_length(${textosDocumento.texto})`,
    }).where(eq(textosDocumento.versionId, versionId));
    // Fragmentos de un texto que ya no es el guardado.
    await tx.delete(fragmentosDocumento).where(and(
      eq(fragmentosDocumento.versionId, versionId),
      sql`exists (select 1 from ${textosDocumento} where ${and(eq(textosDocumento.versionId, versionId), isNull(textosDocumento.indice))})`,
    ));
    await tx.update(versionesDocumento).set({ sha256 }).where(eq(versionesDocumento.id, versionId));
  });
}
