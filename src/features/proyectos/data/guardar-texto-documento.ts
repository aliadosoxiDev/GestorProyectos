import "server-only";
import { db } from "@/db";
import { textosDocumento, type EstadoTexto } from "@/db/schema";

/** Guarda o reemplaza el texto extraído de un documento. */
export async function guardarTextoDocumento(valores: {
  documentoId: string;
  version: number;
  estado: EstadoTexto;
  paginas: number;
  texto: string | null;
  sha256: string;
}) {
  const { version, estado, paginas, texto, sha256 } = valores;
  await db
    .insert(textosDocumento)
    .values(valores)
    .onConflictDoUpdate({ target: textosDocumento.documentoId, set: { version, estado, paginas, texto, sha256 } });
}
