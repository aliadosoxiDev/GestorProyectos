import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentos, formatosLlenados } from "@/db/schema";

type FormatoLleno = {
  proyectoId: string;
  formato: string;
  documento: { nombre: string; storagePath: string; mimeType: string; tamanoBytes: number };
  pendientes: string[];
  llenados: number;
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
};

/**
 * Registra en el expediente el documento que Hugo llenó y lo enlaza al
 * formato. Si había uno de una corrida anterior, borra su fila y devuelve su
 * ruta para que quien llame quite el archivo de Storage.
 */
export async function guardarFormatoLlenado({ proyectoId, formato, documento, ...datos }: FormatoLleno) {
  return db.transaction(async (tx) => {
    const donde = and(eq(formatosLlenados.proyectoId, proyectoId), eq(formatosLlenados.formato, formato));
    const [actual] = await tx.select({ documentoId: formatosLlenados.documentoId }).from(formatosLlenados).where(donde);
    if (!actual) throw new Error(`El formato ${formato} no está preparado para el proyecto ${proyectoId}`);

    const [nuevo] = await tx
      .insert(documentos)
      .values({ proyectoId, ...documento, subidoPor: null })
      .returning({ id: documentos.id });

    await tx
      .update(formatosLlenados)
      .set({ ...datos, estado: "listo", error: null, documentoId: nuevo.id, finalizadoEn: new Date() })
      .where(donde);

    let anterior: string | null = null;
    if (actual.documentoId) {
      const [borrado] = await tx
        .delete(documentos)
        .where(eq(documentos.id, actual.documentoId))
        .returning({ storagePath: documentos.storagePath });
      anterior = borrado?.storagePath ?? null;
    }
    return { documentoId: nuevo.id, anterior };
  });
}
