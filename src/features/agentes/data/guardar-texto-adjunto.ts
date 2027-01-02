import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { adjuntosChat, type EstadoTexto } from "@/db/schema";

/** Guarda lo que se leyó de un archivo del chat, para no extraerlo en cada turno. */
export async function guardarTextoAdjunto(id: string, { estado, paginas, texto }: { estado: EstadoTexto; paginas: number; texto: string | null }) {
  await db.update(adjuntosChat).set({ estado, paginas, texto }).where(eq(adjuntosChat.id, id));
}
