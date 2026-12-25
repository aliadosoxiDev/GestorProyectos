import "server-only";
import { and, eq, isNull, max } from "drizzle-orm";
import { db } from "@/db";
import { documentos, formatosLlenados, versionesDocumento } from "@/db/schema";
import { enCorrida } from "./formato-sigue";

type FormatoLleno = {
  proyectoId: string;
  formato: string;
  documento: { nombre: string; storagePath: string; mimeType: string; tamanoBytes: number };
  pendientes: string[];
  llenados: number;
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
  /** La corrida que lo llenó (ver `marcarFormatoLlenando`): si la detuvieron, no se guarda. */
  corrida?: Date;
};

/**
 * Registra en el expediente el documento que Hugo llenó y lo enlaza al
 * formato. Si el de una corrida anterior sigue en el expediente, el archivo
 * nuevo queda como su versión siguiente y la anterior se conserva, como al
 * reemplazar un documento a mano. Si alguien lo quitó, crea uno nuevo.
 * Devuelve el documento y la versión creada.
 */
export async function guardarFormatoLlenado({ proyectoId, formato, documento, corrida, ...datos }: FormatoLleno) {
  return db.transaction(async (tx) => {
    const donde = and(eq(formatosLlenados.proyectoId, proyectoId), eq(formatosLlenados.formato, formato));
    const [actual] = await tx.select({ documentoId: formatosLlenados.documentoId }).from(formatosLlenados).where(corrida ? enCorrida({ proyectoId, formato, corrida }) : donde).for("update");
    if (!actual) throw new Error(`El formato ${formato} no está preparado para el proyecto ${proyectoId}, o se detuvo`);

    const { nombre, ...archivo } = documento;
    const [vigente] = actual.documentoId
      ? await tx
          .select({ id: documentos.id })
          .from(documentos)
          .where(and(eq(documentos.id, actual.documentoId), isNull(documentos.eliminadoEn)))
          .for("update")
      : [];

    let documentoId: string;
    let numero = 1;
    if (vigente) {
      documentoId = vigente.id;
      const [{ ultimo }] = await tx
        .select({ ultimo: max(versionesDocumento.numero) })
        .from(versionesDocumento)
        .where(eq(versionesDocumento.documentoId, documentoId));
      numero = (ultimo ?? 0) + 1;
      await tx.update(documentos).set({ nombre }).where(eq(documentos.id, documentoId));
    } else {
      const [nuevo] = await tx.insert(documentos).values({ proyectoId, nombre, subidoPor: null }).returning({ id: documentos.id });
      documentoId = nuevo.id;
    }

    const [version] = await tx
      .insert(versionesDocumento)
      .values({ documentoId, numero, ...archivo, creadaPor: null })
      .returning({ id: versionesDocumento.id });
    await tx.update(documentos).set({ versionActualId: version.id }).where(eq(documentos.id, documentoId));

    await tx
      .update(formatosLlenados)
      .set({ ...datos, estado: "listo", error: null, documentoId, finalizadoEn: new Date() })
      .where(donde);
    return { documentoId, versionId: version.id };
  });
}
