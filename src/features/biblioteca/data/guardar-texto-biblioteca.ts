import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca, type EstadoTexto } from "@/db/schema";

export type TextoBiblioteca = {
  /** Null cuando el texto ya se guardó y falta que Hugo lo clasifique y ubique. */
  estado: EstadoTexto | null;
  versionExtraccion: number;
  paginas: number;
  texto: string | null;
  tokens: number;
  sha256: string;
  /** Si la extracción falló, reemplaza el aviso temporal de "Hugo está leyendo...". */
  descripcion?: string;
};

/** Guarda lo que extrajo la función de Inngest. Si el archivo se retiró mientras tanto, no hace nada. */
export async function guardarTextoBiblioteca(id: string, datos: TextoBiblioteca) {
  await db.update(documentosBiblioteca).set(datos).where(eq(documentosBiblioteca.id, id));
}
