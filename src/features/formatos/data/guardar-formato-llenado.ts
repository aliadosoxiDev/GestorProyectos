import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { formatosLlenados } from "@/db/schema";
import { registrarDocumentoGenerado, type ArchivoGenerado } from "@/features/expediente/data/registrar-documento-generado";
import { enCorrida } from "./formato-sigue";

type FormatoLleno = {
  proyectoId: string;
  formato: string;
  documento: ArchivoGenerado;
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

    const { documentoId, versionId } = await registrarDocumentoGenerado(tx, proyectoId, actual.documentoId, documento);
    await tx
      .update(formatosLlenados)
      .set({ ...datos, estado: "listo", error: null, documentoId, finalizadoEn: new Date() })
      .where(donde);
    return { documentoId, versionId };
  });
}
