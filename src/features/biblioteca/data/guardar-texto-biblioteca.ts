import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca, type EstadoTexto } from "@/db/schema";

export type TextoBiblioteca = {
  estado: EstadoTexto;
  versionExtraccion: number;
  paginas: number;
  texto: string | null;
  tokens: number;
  sha256: string;
};

/** Guarda lo que extrajo la función de Inngest. Si el archivo se retiró mientras tanto, no hace nada. */
export async function guardarTextoBiblioteca(id: string, datos: TextoBiblioteca) {
  await db.update(documentosBiblioteca).set(datos).where(eq(documentosBiblioteca.id, id));
}
