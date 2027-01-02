import "server-only";
import { db } from "@/db";
import { adjuntosChat } from "@/db/schema";

/** Registra un archivo recién subido para un chat. Queda sin mensaje hasta que se envíe. */
export async function crearAdjunto(datos: {
  proyectoId: string;
  nombre: string;
  storagePath: string;
  mimeType: string;
  tamanoBytes: number;
  sha256: string | null;
  /** El documento del expediente que ya es ese mismo archivo, si lo hay. */
  documentoId?: string | null;
  subidoPor: string;
}): Promise<string> {
  const [fila] = await db.insert(adjuntosChat).values(datos).returning({ id: adjuntosChat.id });
  return fila.id;
}
