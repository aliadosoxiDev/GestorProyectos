import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { adjuntosChat } from "@/db/schema";

/** Anota qué documento del expediente salió de un archivo del chat. */
export async function anotarAdjuntoEnExpediente(id: string, documentoId: string) {
  await db.update(adjuntosChat).set({ documentoId }).where(eq(adjuntosChat.id, id));
}
